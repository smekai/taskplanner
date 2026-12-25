import { Task } from '../model/task.js';
import { COMPLETED_STATE_NAMES, STATE_NAMES, TaskState } from '../model/state.js';
import { TaskPlannerConfig } from '../model/config.js';
import { ParseIssue } from '../model/parseResult.js';
import { ConfigManager } from '../config/configManager.js';
import { FileStore } from './fileStore.js';
import { IdGenerator } from '../id/idGenerator.js';
import { DuplicateResolution } from '../validation/duplicateDetector.js';
import { countTaskHeadings, maxTaskIdNumber, parseTasks, taskIdsIn } from '../parser/taskParser.js';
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
const MOVE_RUNS_ATTEMPTS = 3;

function addAll(target: Set<string>, values: Iterable<string>): void {
  for (const value of values) {
    target.add(value);
  }
}

export function isDeferredStateName(stateName: string): boolean {
  return DEFERRED_STATE_NAMES.has(stateName);
}

export class TaskStore {
  private tasksByState: Map<string, Task[]> = new Map();
  private runLog: RunLog = new Map();
  private observedNextIds = new Map<string, number>();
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

  private applyParsedState(
    state: TaskState,
    pr: { tasks: Task[]; errors: ParseIssue[]; warnings: ParseIssue[] },
  ): void {
    this.observeTaskIds(pr.tasks);
    this.tasksByState.set(state.name, pr.tasks);
    this.recordIssues(state.fileName, pr);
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
    const pr = this.fileStore.readState(state);
    this.reloadRunLog();
    this.observeTaskIds(pr.tasks);
    this.tasksByState.set(stateName, pr.tasks);
    this.deferredUnloadedStates.delete(stateName);
    this.deferredSectionCounts.set(stateName, pr.tasks.length);
    this.recordIssues(state.fileName, pr);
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
    if (!this.deferredUnloadedStates.has(stateName)) {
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
    const prefix = this.config.idPrefix;
    let max = 0;
    for (const [stateName, tasks] of this.tasksByState) {
      if (this.deferredUnloadedStates.has(stateName)) {
        const state = this.findState(stateName);
        if (state) {
          const raw = this.fileStore.readRawContent(state);
          const n = maxTaskIdNumber(raw, prefix);
          if (n > max) {
            max = n;
          }
        }
        continue;
      }
      for (const task of tasks) {
        const parsed = this.idGenerator.parseId(task.id);
        if (parsed && parsed.prefix === prefix && parsed.number > max) {
          max = parsed.number;
        }
      }
    }

    for (const fileName of this.fileStore.listArchiveFiles()) {
      const n = maxTaskIdNumber(this.fileStore.readArchiveRaw(fileName), prefix);
      if (n > max) max = n;
    }

    return max;
  }

  archiveCompleted(now = new Date()): ArchiveResult {
    const afterDays = this.config.archiveDoneAfterDays ?? 0;
    const doneState = this.config.states.find((state) => state.name === STATE_NAMES.done);
    if (afterDays <= 0 || !doneState) return { archived: 0, files: [] };

    this.ensureStateLoaded(doneState.name);
    const { keep, byFile } = planArchive(this.markdownTasks(doneState.name), afterDays, now);

    let archived = 0;
    for (const [fileName, moving] of byFile) {
      const alreadyArchived = taskIdsIn(this.fileStore.readArchiveRaw(fileName));
      const fresh = moving.filter((task) => !alreadyArchived.has(task.id));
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
      const archivedIds = new Set(prior.entries.map((entry) => entry.id));
      const fresh = moving.filter((entry) => !archivedIds.has(entry.id));
      if (fresh.length === 0) continue;

      const heading = `# ${archiveHeading(fileName)}`;
      this.fileStore.writeArchiveRaw(
        fileName,
        joinWorkLog(prior.header || heading, [...prior.entries, ...fresh]),
      );
    }

    this.fileStore.writeWorkLog(joinWorkLog(header, keep));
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
    const ids = new Set<string>();
    for (const [stateName, tasks] of this.tasksByState) {
      if (this.deferredUnloadedStates.has(stateName)) {
        const state = this.findState(stateName);
        if (state) {
          addAll(ids, taskIdsIn(this.fileStore.readRawContent(state)));
        }
        continue;
      }
      for (const task of tasks) {
        ids.add(task.id);
      }
    }
    for (const fileName of this.fileStore.listArchiveFiles()) {
      addAll(ids, taskIdsIn(this.fileStore.readArchiveRaw(fileName)));
    }
    return ids;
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
    const pending = [...this.deferredUnloadedStates];
    if (pending.length === 0) {
      return null;
    }
    for (const stateName of pending) {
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

  private observeTaskIds(tasks: Task[]): void {
    for (const task of tasks) {
      const parsed = this.idGenerator.parseId(task.id);
      if (parsed) {
        const previous = this.observedNextIds.get(parsed.prefix) ?? 1;
        this.observedNextIds.set(parsed.prefix, Math.max(previous, parsed.number + 1));
      }
    }
  }

  // WHY: a file mtime cannot tell a same-tick write apart, so the counter is re-read rather than guarded by one.
  private syncCounter(): void {
    const previous = this.config;
    this.configManager.load({ persistMigration: false });
    const floor = Math.max(
      previous.idPrefix === this.config.idPrefix ? previous.nextId : 1,
      this.observedNextIds.get(this.config.idPrefix) ?? 1,
    );
    this.configManager.reconcileNextId(floor);
  }

  private commit(...writes: { state: TaskState; tasks: Task[] }[]): void {
    this.syncCounter();
    const prepared = writes.map(({ state, tasks }) => this.fileStore.prepareState(state, tasks));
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
    const state = this.findState(stateName);
    if (!state) {
      throw new Error(`Unknown state: ${stateName}`);
    }
    this.ensureStateLoaded(stateName);

    this.syncCounter();
    const newTask: Task = {
      ...task,
      id: this.idGenerator.next(),
      updatedAt: currentTimestamp(),
    };

    const tasks = this.markdownTasks(stateName);
    if (this.config.insertPosition === 'top') {
      tasks.unshift(newTask);
    } else {
      tasks.push(newTask);
    }

    this.commit({ state, tasks });
    return newTask;
  }

  moveTask(taskId: string, targetStateName: string, targetIndex?: number): Task | null {
    const found = this.locate(taskId);
    if (!found) return null;
    this.ensureStateLoaded(targetStateName);

    const targetState = this.findState(targetStateName);
    if (!targetState) return null;

    if (targetIndex !== undefined && found.stateName === targetStateName) {
      return this.reorderTaskToIndex(taskId, targetIndex)
        ? withLoggedRuns(found.task, this.runLog)
        : null;
    }

    const sourceTasks = this.markdownTasks(found.stateName).filter((t) => t.id !== taskId);
    const moved: Task = { ...found.task, updatedAt: currentTimestamp() };
    const targetTasks = [...this.markdownTasks(targetStateName)].filter((t) => t.id !== taskId);
    if (targetIndex !== undefined) {
      targetTasks.splice(Math.max(0, Math.min(targetIndex, targetTasks.length)), 0, moved);
    } else if (this.config.insertPosition === 'top') {
      targetTasks.unshift(moved);
    } else {
      targetTasks.push(moved);
    }

    if (found.stateName === targetStateName) {
      this.commit({ state: targetState, tasks: targetTasks });
    } else {
      // WHY: destination first, so a failed second write leaves a duplicate the detector reports rather than no copy at all.
      this.commit(
        { state: targetState, tasks: targetTasks },
        { state: found.state, tasks: sourceTasks },
      );
    }
    if (targetStateName === STATE_NAMES.done) this.archiveCompleted();
    return withLoggedRuns(moved, this.runLog);
  }

  deleteTask(taskId: string): boolean {
    const found = this.locate(taskId);
    if (!found) return false;

    const tasks = this.markdownTasks(found.stateName).filter((t) => t.id !== taskId);
    this.commit({ state: found.state, tasks });
    return true;
  }

  updateTask(taskId: string, updates: Partial<Omit<Task, 'id'>>, now = new Date()): Task | null {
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
    const loaded = this.config.states.filter(({ name }) => !this.isStateDeferredUnloaded(name));
    for (const state of loaded) {
      let attempts = MOVE_RUNS_ATTEMPTS;
      while (attempts > 0 && !this.tryMoveRunsToLog(state)) attempts -= 1;
    }
  }

  private tryMoveRunsToLog(state: TaskState): boolean {
    const original = this.fileStore.readRawContent(state);
    const { tasks } = parseTasks(original);
    if (!tasks.some(hasMarkdownRuns)) return true;
    this.fileStore.runLog.addMissing(tasks.flatMap(markdownRuns));
    const isMoved = this.fileStore.replaceIfUnchanged(
      state,
      original,
      tasks.map(withoutMarkdownRuns),
    );
    this.parseStateIntoStore(state.name);
    return isMoved;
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
    const at = this.positionOf(taskId);
    if (!at) return false;

    const to = Math.max(0, Math.min(newIndex, at.tasks.length - 1));
    return this.applyReorder(at.state, at.tasks, at.index, to);
  }

  reorderTask(taskId: string, direction: 'up' | 'down'): boolean {
    const at = this.positionOf(taskId);
    if (!at) return false;

    const to = direction === 'up' ? at.index - 1 : at.index + 1;
    if (to < 0 || to >= at.tasks.length) return false;
    return this.applyReorder(at.state, at.tasks, at.index, to);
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

  fixDuplicates(resolutions: DuplicateResolution[]): number {
    const neededStates = new Set<string>();
    for (const resolution of resolutions) {
      neededStates.add(resolution.keep.stateName);
      for (const dup of resolution.remove) {
        neededStates.add(dup.stateName);
      }
    }
    let loadedDeferred = false;
    for (const name of neededStates) {
      if (this.deferredUnloadedStates.has(name)) {
        this.parseStateIntoStore(name);
        loadedDeferred = true;
      }
    }

    let removedCount = 0;
    const pruned: { state: TaskState; tasks: Task[] }[] = [];
    const removalsByState = new Map<string, Set<number>>();

    for (const resolution of resolutions) {
      for (const duplicate of resolution.remove) {
        const indexes = removalsByState.get(duplicate.stateName) ?? new Set<number>();
        indexes.add(duplicate.index);
        removalsByState.set(duplicate.stateName, indexes);
      }
    }

    for (const [stateName, indexes] of removalsByState) {
      const state = this.findState(stateName);
      if (!state) {
        continue;
      }

      const tasks = [...this.markdownTasks(stateName)];
      const sortedIndexes = [...indexes].sort((a, b) => b - a);
      for (const index of sortedIndexes) {
        if (index >= 0 && index < tasks.length) {
          tasks.splice(index, 1);
          removedCount++;
        }
      }

      pruned.push({ state, tasks });
    }

    if (pruned.length > 0) {
      this.commit(...pruned);
    } else if (loadedDeferred) {
      this.notifyListeners();
    }

    return removedCount;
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
