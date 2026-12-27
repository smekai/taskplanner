import { Task } from '../model/task.js';
import { COMPLETED_STATE_NAMES, STATE_NAMES, TaskState, placementRefusal } from '../model/state.js';
import { TaskPlannerConfig } from '../model/config.js';
import { BoardSegment, ParseIssue, ParseResult } from '../model/parseResult.js';
import { ConfigManager } from '../config/configManager.js';
import { withBoardLock } from './boardLock.js';
import { BoardChangedError, FileStore, PartlyWrittenError } from './fileStore.js';
import { IdGenerator } from '../id/idGenerator.js';
import { detectDuplicates, resolveConflict } from '../validation/duplicateDetector.js';
import { countTaskHeadings, maxTaskIdNumber, parseTasks, taskIdsIn } from '../parser/taskParser.js';
import { sameTask, serializeTask } from '../parser/taskSerializer.js';
import {
  RUN_LOG_FILE,
  RunEntry,
  RunLog,
  hasMarkdownRuns,
  markdownRuns,
  withLoggedRuns,
  withoutMarkdownRuns,
} from '../parser/runLog.js';
import { currentTimestamp } from '../util/time.js';
import {
  ArchiveResult,
  WORK_LOG_ARCHIVE,
  archiveFileName,
  archiveHeading,
  isDateArchivable,
  joinWorkLog,
  planArchive,
  splitWorkLog,
} from './archive.js';

export type TaskStoreListener = () => void;

const DEFERRED_STATE_NAMES = new Set(COMPLETED_STATE_NAMES);
const CHANGE_ATTEMPTS = 3;

interface StateTasks {
  state: TaskState;
  tasks: Task[];
}

interface TaskFile {
  fileName: string;
  read: () => string;
}

function textForIds({ fileName, read }: TaskFile): string {
  try {
    return read();
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code === 'EISDIR') return '';
    throw new Error(
      `${fileName} could not be read (${message}), and an ID it uses must not be given out again. Nothing was changed; try again.`,
    );
  }
}

function assertCanBeIn(stateName: string, task: { repeats?: string }): void {
  const refusal = placementRefusal(task, stateName);
  if (refusal) throw new Error(refusal);
}

export function isDeferredStateName(stateName: string): boolean {
  return DEFERRED_STATE_NAMES.has(stateName);
}

export class TaskStore {
  private tasksByState: Map<string, Task[]> = new Map();
  private runLog: RunLog = new Map();
  private segmentsByState: Map<string, BoardSegment[]> = new Map();
  private parseWarningsByFile: Map<string, ParseIssue[]> = new Map();
  private parseErrorsByFile: Map<string, ParseIssue[]> = new Map();
  private deferredUnloadedStates: Set<string> = new Set();
  private deferredSectionCounts: Map<string, number> = new Map();
  private listeners: TaskStoreListener[] = [];
  private fileStore: FileStore;
  private idGenerator: IdGenerator;

  constructor(
    private configManager: ConfigManager,
    fileStore: FileStore,
  ) {
    this.fileStore = fileStore;
    this.idGenerator = new IdGenerator(configManager);
  }

  get config(): TaskPlannerConfig {
    return this.configManager.get();
  }

  reload(): void {
    this.reloadBoard();
  }

  private resetReloadState(): void {
    this.tasksByState = new Map();
    this.segmentsByState = new Map();
    this.parseWarningsByFile = new Map();
    this.parseErrorsByFile = new Map();
    this.deferredUnloadedStates.clear();
    this.deferredSectionCounts.clear();
    this.reloadRunLog();
  }

  private reloadRunLog(): void {
    const { log, warnings } = this.fileStore.runLog.read();
    this.runLog = log;
    this.recordIssues(RUN_LOG_FILE, { errors: [], warnings });
  }

  private applyDeferredState(state: TaskState, raw: string): void {
    this.deferredSectionCounts.set(state.name, countTaskHeadings(raw));
    this.deferredUnloadedStates.add(state.name);
    this.tasksByState.set(state.name, []);
  }

  private applyParsedState(state: TaskState, parsed: ParseResult): void {
    this.tasksByState.set(state.name, parsed.tasks);
    this.segmentsByState.set(state.name, parsed.segments);
    this.deferredUnloadedStates.delete(state.name);
    this.recordIssues(state.fileName, parsed);
  }

  private recordIssues(
    fileName: string,
    pr: { errors: ParseIssue[]; warnings: ParseIssue[] },
  ): void {
    this.parseWarningsByFile.delete(fileName);
    this.parseErrorsByFile.delete(fileName);
    if (pr.warnings.length > 0) this.parseWarningsByFile.set(fileName, pr.warnings);
    if (pr.errors.length > 0) this.parseErrorsByFile.set(fileName, pr.errors);
  }

  private reloadBoard(): void {
    this.resetReloadState();
    for (const state of this.config.states) {
      if (isDeferredStateName(state.name)) {
        this.applyDeferredState(state, this.fileStore.readRawContent(state));
      } else {
        this.applyParsedState(state, this.fileStore.readState(state));
      }
    }
    this.notifyListeners();
  }

  async reloadAsync(): Promise<void> {
    this.resetReloadState();
    for (const state of this.config.states) {
      if (isDeferredStateName(state.name)) {
        this.applyDeferredState(state, await this.fileStore.readRawContentAsync(state));
      } else {
        this.applyParsedState(state, await this.fileStore.readStateAsync(state));
      }
    }
    this.notifyListeners();
  }

  private parseStateIntoStore(stateName: string): void {
    const state = this.findState(stateName);
    if (!state) {
      return;
    }
    this.reloadRunLog();
    this.applyParsedState(state, this.fileStore.readState(state));
  }

  private isLoaded(stateName: string): boolean {
    return this.tasksByState.has(stateName) && !this.deferredUnloadedStates.has(stateName);
  }

  private loadedStates(): TaskState[] {
    return this.config.states.filter(({ name }) => this.isLoaded(name));
  }

  private loadForChange(stateName: string): void {
    if (!this.isLoaded(stateName)) this.parseStateIntoStore(stateName);
  }

  private change<T>(apply: () => T): T {
    return withBoardLock(this.configManager.getTasksDir(), () => {
      let attemptsLeft = CHANGE_ATTEMPTS;
      for (;;) {
        this.refresh();
        attemptsLeft -= 1;
        try {
          return apply();
        } catch (error) {
          if (!(error instanceof BoardChangedError) || attemptsLeft === 0) throw error;
        }
      }
    });
  }

  private refresh(): void {
    this.refreshConfig();
    const known = new Set(this.config.states.map(({ name }) => name));
    for (const stateName of [...this.tasksByState.keys()]) {
      if (known.has(stateName)) continue;
      this.tasksByState.delete(stateName);
      this.deferredUnloadedStates.delete(stateName);
    }
    for (const { name } of this.loadedStates()) this.parseStateIntoStore(name);
  }

  // WHY: a file mtime cannot tell a same-tick write apart, so the config is re-read rather than guarded by one.
  private refreshConfig(): void {
    const { idPrefix, nextId } = this.config;
    this.configManager.load({ persistMigration: false });
    if (this.configManager.isConfigUnreadable()) {
      const reasons = this.configManager.getDiagnostics().map(({ message }) => message);
      throw new Error(`Nothing was changed: ${reasons.join(' ')} Fix config.json and try again.`);
    }
    if (idPrefix === this.config.idPrefix && nextId > this.config.nextId) {
      this.configManager.update({ nextId });
    }
  }

  reloadState(stateName: string): void {
    const state = this.findState(stateName);
    if (!state) {
      return;
    }
    this.parseStateIntoStore(stateName);
    this.notifyListeners();
  }

  ensureStateLoaded(stateName: string): void {
    if (this.isLoaded(stateName)) {
      return;
    }
    this.parseStateIntoStore(stateName);
    this.notifyListeners();
  }

  ensureAllDeferredStatesLoaded(): void {
    const pending = [...this.deferredUnloadedStates];
    if (pending.length === 0) {
      return;
    }
    for (const name of pending) {
      this.parseStateIntoStore(name);
    }
    this.notifyListeners();
  }

  getStateDisplayCounts(): Map<string, number> {
    const m = new Map<string, number>();
    for (const s of this.config.states) {
      const tasks = this.tasksByState.get(s.name) ?? [];
      if (this.deferredUnloadedStates.has(s.name)) {
        m.set(s.name, this.deferredSectionCounts.get(s.name) ?? 0);
      } else {
        m.set(s.name, tasks.length);
      }
    }
    return m;
  }

  isStateDeferredUnloaded(stateName: string): boolean {
    return this.deferredUnloadedStates.has(stateName);
  }

  getWarnings(): { fileName: string; warnings: ParseIssue[] }[] {
    return [...this.parseWarningsByFile.entries()]
      .filter(([, w]) => w.length > 0)
      .map(([fileName, warnings]) => ({ fileName, warnings }));
  }

  getErrors(): { fileName: string; errors: ParseIssue[] }[] {
    return [...this.parseErrorsByFile.entries()]
      .filter(([, e]) => e.length > 0)
      .map(([fileName, errors]) => ({ fileName, errors }));
  }

  getTasksByState(stateName: string): Task[] {
    return this.markdownTasks(stateName).map((task) => withLoggedRuns(task, this.runLog));
  }

  getAllTasks(): Map<string, Task[]> {
    return new Map(
      [...this.tasksByState.keys()].map((stateName) => [
        stateName,
        this.getTasksByState(stateName),
      ]),
    );
  }

  private markdownTasks(stateName: string): Task[] {
    return this.tasksByState.get(stateName) ?? [];
  }

  getMaxTaskIdNumber(): number {
    const numbers = this.taskFiles().map((file) =>
      maxTaskIdNumber(textForIds(file), this.config.idPrefix),
    );
    return Math.max(0, ...numbers);
  }

  private taskFiles(): TaskFile[] {
    return [
      ...this.config.states.map((state) => ({
        fileName: state.fileName,
        read: () => this.fileStore.readRawContent(state),
      })),
      ...this.fileStore.listArchiveFiles().map((fileName) => ({
        fileName,
        read: () => this.fileStore.readArchiveRaw(fileName),
      })),
    ];
  }

  archiveCompleted(now = new Date()): ArchiveResult {
    const nothing: ArchiveResult = { archived: 0, files: [] };
    if (!this.config.archiveDoneAfterDays) return nothing;
    return this.change(() => {
      const doneState = this.findState(STATE_NAMES.done);
      const afterDays = this.config.archiveDoneAfterDays ?? 0;
      return doneState && afterDays > 0 ? this.applyArchive(doneState, afterDays, now) : nothing;
    });
  }

  private applyArchive(doneState: TaskState, afterDays: number, now: Date): ArchiveResult {
    this.loadForChange(doneState.name);
    const { keep, byFile } = planArchive(this.markdownTasks(doneState.name), afterDays, now);

    let archived = 0;
    for (const [fileName, moving] of byFile) {
      const archivedTasks = parseTasks(this.fileStore.readArchiveRaw(fileName)).tasks;
      const alreadyArchived = new Set(archivedTasks.map(serializeTask));
      const fresh = moving.filter((task) => !alreadyArchived.has(serializeTask(task)));
      if (fresh.length > 0) {
        this.fileStore.appendArchive(fileName, archiveHeading(fileName), fresh);
      }
      archived += fresh.length;
    }

    if (byFile.size > 0) {
      this.commit({ state: doneState, tasks: keep });
    }

    const log = this.archiveWorkLog(afterDays, now);
    return { archived, files: [...byFile.keys(), ...log].sort() };
  }

  private archiveWorkLog(afterDays: number, now: Date): string[] {
    const content = this.fileStore.readWorkLog();
    if (!content.trim()) return [];

    const { header, entries } = splitWorkLog(content);
    const keep: typeof entries = [];
    const byFile = new Map<string, typeof entries>();

    for (const entry of entries) {
      if (!isDateArchivable(entry.date, afterDays, now)) {
        keep.push(entry);
        continue;
      }
      const fileName = archiveFileName(WORK_LOG_ARCHIVE, entry.date);
      byFile.set(fileName, [...(byFile.get(fileName) ?? []), entry]);
    }

    if (byFile.size === 0) return [];

    for (const [fileName, moving] of byFile) {
      const existing = this.fileStore.readArchiveRaw(fileName);
      const prior = existing ? splitWorkLog(existing) : { header: '', entries: [] };
      const alreadyArchived = new Set(prior.entries.map((entry) => entry.text));
      const fresh = moving.filter((entry) => !alreadyArchived.has(entry.text));
      if (fresh.length === 0) continue;

      const heading = `# ${archiveHeading(fileName)}`;
      this.fileStore.writeArchiveRaw(
        fileName,
        joinWorkLog(prior.header || heading, [...prior.entries, ...fresh]),
      );
    }

    this.fileStore.replaceWorkLog(content, joinWorkLog(header, keep));
    return [...byFile.keys()];
  }

  private findInMemory(taskId: string): { task: Task; stateName: string } | null {
    for (const [stateName, tasks] of this.tasksByState) {
      const task = tasks.find((t) => t.id === taskId);
      if (task) {
        return { task, stateName };
      }
    }
    return null;
  }

  findTaskByAttribute(key: string, value: string): { task: Task; stateName: string } | null {
    this.ensureAllDeferredStatesLoaded();
    for (const [stateName, tasks] of this.tasksByState) {
      const task = tasks.find((candidate) => candidate.attributes?.[key] === value);
      if (task) {
        return { task: withLoggedRuns(task, this.runLog), stateName };
      }
    }
    return null;
  }

  knownTaskIds(): Set<string> {
    return new Set(this.taskFiles().flatMap(({ read }) => [...taskIdsIn(read())]));
  }

  findTask(taskId: string): { task: Task; stateName: string } | null {
    const found = this.findMarkdownTask(taskId);
    return found && { ...found, task: withLoggedRuns(found.task, this.runLog) };
  }

  private findMarkdownTask(taskId: string): { task: Task; stateName: string } | null {
    let hit = this.findInMemory(taskId);
    if (hit) {
      return hit;
    }
    const pending = this.config.states.filter(({ name }) => !this.isLoaded(name));
    if (pending.length === 0) {
      return null;
    }
    for (const { name: stateName } of pending) {
      this.parseStateIntoStore(stateName);
      hit = this.findInMemory(taskId);
      if (hit) {
        this.notifyListeners();
        return hit;
      }
    }
    this.notifyListeners();
    return null;
  }

  private commit(...writes: StateTasks[]): void {
    this.configManager.reconcileNextId(this.highestLoadedId() + 1);
    this.write(writes);
  }

  private highestLoadedId(): number {
    const numbers = [...this.tasksByState.values()].flat().map(({ id }) => {
      const parsed = this.idGenerator.parseId(id);
      return parsed?.prefix === this.config.idPrefix ? parsed.number : 0;
    });
    return Math.max(0, ...numbers);
  }

  private write(writes: StateTasks[]): void {
    const prepared = writes.map(({ state, tasks }) =>
      this.fileStore.prepareState(state, tasks, this.segmentsByState.get(state.name)),
    );
    this.fileStore.commitWrites(prepared);
    for (const { state, tasks } of writes) {
      this.tasksByState.set(state.name, tasks);
    }
    this.notifyListeners();
  }

  private locate(taskId: string): { task: Task; stateName: string; state: TaskState } | null {
    const found = this.findMarkdownTask(taskId);
    if (!found) return null;
    const state = this.findState(found.stateName);
    return state ? { ...found, state } : null;
  }

  private positionOf(taskId: string): { state: TaskState; tasks: Task[]; index: number } | null {
    const found = this.locate(taskId);
    if (!found) return null;
    const tasks = [...this.markdownTasks(found.stateName)];
    const index = tasks.findIndex((t) => t.id === taskId);
    return index === -1 ? null : { state: found.state, tasks, index };
  }

  private applyReorder(state: TaskState, tasks: Task[], from: number, to: number): boolean {
    if (from === to) return true;
    const [item] = tasks.splice(from, 1);
    if (!item) return false;
    tasks.splice(to, 0, item);
    this.commit({ state, tasks });
    return true;
  }

  createTask(task: Omit<Task, 'id'>, stateName: string): Task {
    return this.change(() => {
      const state = this.findState(stateName);
      if (!state) {
        throw new Error(`Unknown state: ${stateName}`);
      }
      assertCanBeIn(stateName, task);
      this.loadForChange(stateName);
      this.configManager.reconcileNextId(this.getMaxTaskIdNumber() + 1);
      const newTask: Task = {
        ...task,
        id: this.idGenerator.next(),
        updatedAt: currentTimestamp(),
      };
      this.commit({ state, tasks: this.withInserted(newTask, this.markdownTasks(stateName)) });
      return newTask;
    });
  }

  private withInserted(task: Task, tasks: Task[]): Task[] {
    return this.config.insertPosition === 'top' ? [task, ...tasks] : [...tasks, task];
  }

  moveTask(taskId: string, targetStateName: string, targetIndex?: number): Task | null {
    const moved = this.change(() => this.applyMove(taskId, targetStateName, targetIndex));
    if (moved && targetStateName === STATE_NAMES.done) this.archiveCompleted();
    return moved;
  }

  private applyMove(taskId: string, targetStateName: string, targetIndex?: number): Task | null {
    const found = this.locate(taskId);
    if (!found) return null;

    const targetState = this.findState(targetStateName);
    if (!targetState) return null;
    if (found.stateName !== targetStateName) assertCanBeIn(targetStateName, found.task);
    this.loadForChange(targetStateName);

    if (targetIndex !== undefined && found.stateName === targetStateName) {
      return this.reorderTaskToIndex(taskId, targetIndex)
        ? withLoggedRuns(found.task, this.runLog)
        : null;
    }

    const sourceTasks = this.markdownTasks(found.stateName).filter((t) => t.id !== taskId);
    const moved: Task = { ...found.task, updatedAt: currentTimestamp() };
    const others = this.markdownTasks(targetStateName).filter((t) => t.id !== taskId);
    const targetTasks =
      targetIndex === undefined
        ? this.withInserted(moved, others)
        : [
            ...others.slice(0, Math.max(0, targetIndex)),
            moved,
            ...others.slice(Math.max(0, targetIndex)),
          ];

    if (found.stateName === targetStateName) {
      this.commit({ state: targetState, tasks: targetTasks });
    } else {
      // WHY: destination first, so a failed second write leaves a duplicate the detector reports rather than no copy at all.
      try {
        this.commit(
          { state: targetState, tasks: targetTasks },
          { state: found.state, tasks: sourceTasks },
        );
      } catch (error) {
        if (!(error instanceof PartlyWrittenError)) throw error;
        this.removeMovedSource(found.task, found.state, targetState);
      }
    }
    return withLoggedRuns(moved, this.runLog);
  }

  private removeMovedSource(moved: Task, source: TaskState, target: TaskState): void {
    for (let attemptsLeft = CHANGE_ATTEMPTS; attemptsLeft > 0; attemptsLeft--) {
      for (const { name } of [source, target]) this.parseStateIntoStore(name);
      const tasks = this.markdownTasks(source.name);
      const leftCopy = tasks.find(({ id }) => id === moved.id);
      if (leftCopy && !sameTask(leftCopy, moved)) break;
      try {
        this.write([{ state: source, tasks: tasks.filter((task) => task !== leftCopy) }]);
        return;
      } catch (error) {
        if (!(error instanceof BoardChangedError)) throw error;
      }
    }
    throw new Error(
      `${moved.id} is now in both ${source.fileName} and ${target.fileName}: the first file was edited during the move. Delete the copy you don't need.`,
    );
  }

  deleteTask(taskId: string): boolean {
    return this.change(() => {
      const found = this.locate(taskId);
      if (!found) return false;

      const tasks = this.markdownTasks(found.stateName).filter((t) => t.id !== taskId);
      this.commit({ state: found.state, tasks });
      return true;
    });
  }

  updateTask(taskId: string, updates: Partial<Omit<Task, 'id'>>, now = new Date()): Task | null {
    return this.change(() => this.applyUpdate(taskId, updates, now));
  }

  private applyUpdate(taskId: string, updates: Partial<Omit<Task, 'id'>>, now: Date): Task | null {
    const found = this.locate(taskId);
    if (!found) return null;
    if (!TaskStore.hasChanges(found.task, updates)) {
      return withLoggedRuns(found.task, this.runLog);
    }

    const updatedTask: Task = {
      ...found.task,
      ...updates,
      id: taskId,
      updatedAt: currentTimestamp(now),
    };
    const tasks = this.markdownTasks(found.stateName).map((t) =>
      t.id === taskId ? updatedTask : t,
    );
    this.commit({ state: found.state, tasks });
    return withLoggedRuns(updatedTask, this.runLog);
  }

  recordRun(taskId: string, result: string, now = new Date()): Task | null {
    const found = this.locate(taskId);
    if (!found) return null;
    if (!found.task.repeats) {
      throw new Error(`${taskId} has no **Repeats:** schedule; only recurring tasks record runs.`);
    }

    const summary = result.replace(/\s+/g, ' ').trim();
    const at = currentTimestamp(now);
    const run: RunEntry = summary ? { task: taskId, at, result: summary } : { task: taskId, at };
    this.moveMarkdownRunsToLog();
    this.fileStore.runLog.record(run);
    this.reloadRunLog();
    this.notifyListeners();
    return this.findTask(taskId)?.task ?? null;
  }

  private moveMarkdownRunsToLog(): void {
    const statesWithRuns = () =>
      this.loadedStates().filter(({ name }) => this.markdownTasks(name).some(hasMarkdownRuns));
    if (statesWithRuns().length === 0) return;

    try {
      this.change(() => {
        const moves = statesWithRuns().map((state) => ({
          state,
          tasks: this.markdownTasks(state.name),
        }));
        this.fileStore.runLog.addMissing(moves.flatMap(({ tasks }) => tasks.flatMap(markdownRuns)));
        this.write(
          moves.map(({ state, tasks }) => ({ state, tasks: tasks.map(withoutMarkdownRuns) })),
        );
      });
    } catch (error) {
      if (!(error instanceof BoardChangedError)) throw error;
    }
  }

  private static hasChanges(task: Task, updates: Partial<Omit<Task, 'id'>>): boolean {
    for (const key of Object.keys(updates) as (keyof typeof updates)[]) {
      const oldVal = task[key];
      const newVal = updates[key];
      if (Array.isArray(oldVal) && Array.isArray(newVal)) {
        if (oldVal.length !== newVal.length || oldVal.some((v, i) => v !== newVal[i])) {
          return true;
        }
      } else if (oldVal !== newVal) {
        return true;
      }
    }
    return false;
  }

  reorderTaskToIndex(taskId: string, newIndex: number): boolean {
    return this.change(() => {
      const at = this.positionOf(taskId);
      if (!at) return false;

      const to = Math.max(0, Math.min(newIndex, at.tasks.length - 1));
      return this.applyReorder(at.state, at.tasks, at.index, to);
    });
  }

  reorderTask(taskId: string, direction: 'up' | 'down'): boolean {
    return this.change(() => {
      const at = this.positionOf(taskId);
      if (!at) return false;

      const to = direction === 'up' ? at.index - 1 : at.index + 1;
      if (to < 0 || to >= at.tasks.length) return false;
      return this.applyReorder(at.state, at.tasks, at.index, to);
    });
  }

  onDidChange(listener: TaskStoreListener): { dispose: () => void } {
    this.listeners.push(listener);
    return {
      dispose: () => {
        const index = this.listeners.indexOf(listener);
        if (index >= 0) {
          this.listeners.splice(index, 1);
        }
      },
    };
  }

  fixDuplicates(taskIds: readonly string[]): number {
    return this.change(() => {
      for (const { name } of this.config.states) this.loadForChange(name);
      const extraCopies = detectDuplicates(this.tasksByState)
        .filter(({ taskId }) => taskIds.includes(taskId))
        .flatMap((conflict) => resolveConflict(conflict, this.config.states).remove);
      const pruned = this.config.states.flatMap((state) => {
        const extra = extraCopies.filter(({ stateName }) => stateName === state.name);
        if (extra.length === 0) return [];
        const removed = new Set(extra.map(({ task }) => task));
        return [{ state, tasks: this.markdownTasks(state.name).filter((t) => !removed.has(t)) }];
      });
      if (pruned.length > 0) this.commit(...pruned);
      return extraCopies.length;
    });
  }

  private findState(stateName: string): TaskState | undefined {
    return this.config.states.find((s) => s.name === stateName);
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
