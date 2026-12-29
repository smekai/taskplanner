import type { Task } from '../model/task.js';
import type { TaskState } from '../model/state.js';
import { STATE_NAMES, isCompletedStateName, placementRefusal } from '../model/state.js';
import type { TaskPlannerConfig } from '../model/config.js';
import type { ParseIssue } from '../model/parseResult.js';
import type { ConfigManager } from '../config/configManager.js';
import type { ArchiveResult } from './archive.js';
import { archiveTasks, archiveWorkLog } from './boardArchive.js';
import type { FoundTask, StateTasks } from './boardContents.js';
import { BoardContents } from './boardContents.js';
import { withBoardLock } from './boardLock.js';
import type { FileStore } from './fileStore.js';
import { BoardChangedError, PartlyWrittenError } from './fileStore.js';
import { highestUsedIdNumber, usedTaskIds } from './usedTaskIds.js';
import { IdGenerator } from '../id/idGenerator.js';
import { detectDuplicates, resolveConflict } from '../validation/duplicateDetector.js';
import { sameTask } from '../parser/taskSerializer.js';
import type { RunEntry } from '../parser/runLog.js';
import { hasMarkdownRuns, markdownRuns, withoutMarkdownRuns } from '../parser/runLog.js';
import { currentTimestamp } from '../util/time.js';

export type TaskStoreListener = () => void;

const CHANGE_ATTEMPTS = 3;

type TaskUpdates = { [K in keyof Omit<Task, 'id'>]?: Omit<Task, 'id'>[K] | undefined };

interface LocatedTask {
  task: Task;
  state: TaskState;
}

export function isDeferredStateName(stateName: string): boolean {
  return isCompletedStateName(stateName);
}

function retryWhenChanged<T>(attempt: () => T, attemptsLeft = CHANGE_ATTEMPTS): T {
  try {
    return attempt();
  } catch (error) {
    if (!(error instanceof BoardChangedError) || attemptsLeft === 1) throw error;
  }
  return retryWhenChanged(attempt, attemptsLeft - 1);
}

const FIELD_READERS: Record<string, (task: Task) => unknown> = {
  title: (task) => task.title,
  description: (task) => task.description,
  priority: (task) => task.priority,
  tags: (task) => task.tags,
  epic: (task) => task.epic,
  assignee: (task) => task.assignee,
  updatedAt: (task) => task.updatedAt,
  waitingUntil: (task) => task.waitingUntil,
  repeats: (task) => task.repeats,
  lastRun: (task) => task.lastRun,
  plan: (task) => task.plan,
  runs: (task) => task.runs,
  attributes: (task) => task.attributes,
};

function updatedOptional<T>(
  present: boolean,
  next: T | undefined,
  current: T | undefined,
): T | undefined {
  return present ? next : current;
}

function taskWithUpdates(task: Task, updates: TaskUpdates, taskId: string, now: Date): Task {
  const epic = updatedOptional('epic' in updates, updates.epic, task.epic);
  const assignee = updatedOptional('assignee' in updates, updates.assignee, task.assignee);
  const waitingUntil = updatedOptional(
    'waitingUntil' in updates,
    updates.waitingUntil,
    task.waitingUntil,
  );
  const repeats = updatedOptional('repeats' in updates, updates.repeats, task.repeats);
  const lastRun = updatedOptional('lastRun' in updates, updates.lastRun, task.lastRun);
  const plan = updatedOptional('plan' in updates, updates.plan, task.plan);
  const runs = updatedOptional('runs' in updates, updates.runs, task.runs);
  const attributes = updatedOptional('attributes' in updates, updates.attributes, task.attributes);
  return {
    id: taskId,
    title: updates.title ?? task.title,
    description: updates.description ?? task.description,
    priority: updates.priority ?? task.priority,
    tags: updates.tags ?? task.tags,
    updatedAt: currentTimestamp(now),
    ...presentFields({ epic, assignee, waitingUntil, repeats, lastRun, plan, runs, attributes }),
  };
}

function presentFields(fields: Record<string, unknown>): Partial<Task> {
  const present: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) present[key] = value;
  }
  return present;
}

export class TaskStore {
  private readonly board: BoardContents;
  private readonly listeners: TaskStoreListener[] = [];
  private readonly idGenerator: IdGenerator;

  constructor(
    private readonly configManager: ConfigManager,
    private readonly fileStore: FileStore,
  ) {
    this.board = new BoardContents(fileStore);
    this.idGenerator = new IdGenerator(configManager);
  }

  get config(): TaskPlannerConfig {
    return this.configManager.get();
  }

  reload(): void {
    this.board.readAll(this.config.states);
    this.notifyListeners();
  }

  async reloadAsync(): Promise<void> {
    await this.board.readAllAsync(this.config.states);
    this.notifyListeners();
  }

  private loadedStates(): TaskState[] {
    return this.config.states.filter(({ name }) => this.board.isLoaded(name));
  }

  private unloadedStates(): TaskState[] {
    return this.config.states.filter(({ name }) => !this.board.isLoaded(name));
  }

  private loadForChange(state: TaskState): void {
    if (!this.board.isLoaded(state.name)) this.board.read(state);
  }

  private change<T>(apply: () => T): T {
    return withBoardLock(this.configManager.getTasksDir(), () =>
      retryWhenChanged(() => {
        this.refresh();
        return apply();
      }),
    );
  }

  private refresh(): void {
    this.refreshConfig();
    this.board.forgetStatesNotIn(this.config.states);
    for (const state of this.loadedStates()) this.board.read(state);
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
    if (!state) return;
    this.board.read(state);
    this.notifyListeners();
  }

  ensureStateLoaded(stateName: string): void {
    if (!this.board.isLoaded(stateName)) this.reloadState(stateName);
  }

  ensureAllDeferredStatesLoaded(): void {
    for (const { name } of this.unloadedStates()) this.reloadState(name);
  }

  getStateDisplayCounts(): Map<string, number> {
    return new Map(this.config.states.map(({ name }) => [name, this.board.tasksIn(name).length]));
  }

  isStateDeferredUnloaded(stateName: string): boolean {
    return isDeferredStateName(stateName) && !this.board.isLoaded(stateName);
  }

  getWarnings(): { fileName: string; warnings: ParseIssue[] }[] {
    return this.board.issues('warnings').filter((entry) => 'warnings' in entry);
  }

  getErrors(): { fileName: string; errors: ParseIssue[] }[] {
    return this.board.issues('errors').filter((entry) => 'errors' in entry);
  }

  getTasksByState(stateName: string): Task[] {
    return this.board.tasksIn(stateName).map((task) => this.board.withRuns(task));
  }

  getAllTasks(): Map<string, Task[]> {
    return new Map(
      [...this.board.byState().keys()].map((name) => [name, this.getTasksByState(name)]),
    );
  }

  getMaxTaskIdNumber(): number {
    return highestUsedIdNumber(this.fileStore, this.config.states, this.config.idPrefix);
  }

  knownTaskIds(): Set<string> {
    return usedTaskIds(this.fileStore, this.config.states);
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
    this.loadForChange(doneState);
    const { keep, archived, files } = archiveTasks(
      this.fileStore,
      this.board.tasksIn(doneState.name),
      afterDays,
      now,
    );
    if (files.length > 0) this.commit({ state: doneState, tasks: keep });
    const logFiles = archiveWorkLog(this.fileStore, afterDays, now);
    return { archived, files: [...files, ...logFiles].sort() };
  }

  findTask(taskId: string): FoundTask | null {
    return this.withRuns(this.findMarkdownTask(({ id }) => id === taskId));
  }

  findTaskByAttribute(key: string, value: string): FoundTask | null {
    this.ensureAllDeferredStatesLoaded();
    return this.withRuns(this.findMarkdownTask(({ attributes }) => attributes?.[key] === value));
  }

  private findMarkdownTask(matches: (task: Task) => boolean): FoundTask | null {
    const found = this.board.find(matches);
    if (found || this.unloadedStates().length === 0) return found;
    this.ensureAllDeferredStatesLoaded();
    return this.board.find(matches);
  }

  private withRuns(found: FoundTask | null): FoundTask | null {
    return found && { ...found, task: this.board.withRuns(found.task) };
  }

  private commit(...writes: StateTasks[]): void {
    this.configManager.reconcileNextId(this.highestLoadedId() + 1);
    this.write(writes);
  }

  private highestLoadedId(): number {
    let highest = 0;
    for (const tasks of this.board.byState().values()) {
      for (const { id } of tasks) highest = Math.max(highest, this.numberOf(id));
    }
    return highest;
  }

  private numberOf(id: string): number {
    const parsed = this.idGenerator.parseId(id);
    return parsed?.prefix === this.config.idPrefix ? parsed.number : 0;
  }

  private write(writes: StateTasks[]): void {
    const prepared = writes.map(({ state, tasks }) =>
      this.fileStore.prepareState(state, tasks, this.board.segmentsOf(state.name)),
    );
    this.fileStore.commitWrites(prepared);
    this.board.replaceTasks(writes);
    this.notifyListeners();
  }

  private locate(taskId: string): LocatedTask | null {
    const found = this.findMarkdownTask(({ id }) => id === taskId);
    const state = found && this.findState(found.stateName);
    return state ? { task: found.task, state } : null;
  }

  private tasksWithout({ task, state }: LocatedTask): Task[] {
    return this.board.tasksIn(state.name).filter(({ id }) => id !== task.id);
  }

  createTask(task: Omit<Task, 'id'>, stateName: string): Task {
    return this.change(() => {
      const state = this.findState(stateName);
      if (!state) throw new Error(`Unknown state: ${stateName}`);
      const createdRefusal = placementRefusal(task, stateName);
      if (createdRefusal) throw new Error(createdRefusal);
      this.loadForChange(state);
      this.configManager.reconcileNextId(this.getMaxTaskIdNumber() + 1);
      const newTask: Task = {
        ...task,
        id: this.idGenerator.next(),
        updatedAt: currentTimestamp(),
      };
      this.commit({ state, tasks: this.withInserted(newTask, this.board.tasksIn(stateName)) });
      return newTask;
    });
  }

  private withInserted(task: Task, tasks: Task[], index?: number): Task[] {
    if (index !== undefined) {
      const at = Math.max(0, index);
      return [...tasks.slice(0, at), task, ...tasks.slice(at)];
    }
    return this.config.insertPosition === 'top' ? [task, ...tasks] : [...tasks, task];
  }

  moveTask(taskId: string, targetStateName: string, targetIndex?: number): Task | null {
    const moved = this.change(() => this.applyMove(taskId, targetStateName, targetIndex));
    if (moved && targetStateName === STATE_NAMES.done) this.archiveCompleted();
    return moved;
  }

  private applyMove(taskId: string, targetStateName: string, targetIndex?: number): Task | null {
    const from = this.locate(taskId);
    const target = this.findState(targetStateName);
    if (!from || !target) return null;
    return from.state.name === target.name
      ? this.moveWithinState(from, targetIndex)
      : this.moveBetweenStates(from, target, targetIndex);
  }

  private moveWithinState(from: LocatedTask, targetIndex?: number): Task | null {
    if (targetIndex !== undefined) {
      const isPlaced = this.reorderTaskToIndex(from.task.id, targetIndex);
      return isPlaced ? this.board.withRuns(from.task) : null;
    }
    const moved: Task = { ...from.task, updatedAt: currentTimestamp() };
    this.commit({ state: from.state, tasks: this.withInserted(moved, this.tasksWithout(from)) });
    return this.board.withRuns(moved);
  }

  private moveBetweenStates(from: LocatedTask, target: TaskState, targetIndex?: number): Task {
    const moveRefusal = placementRefusal(from.task, target.name);
    if (moveRefusal) throw new Error(moveRefusal);
    this.loadForChange(target);
    const moved: Task = { ...from.task, updatedAt: currentTimestamp() };
    const others = this.tasksWithout({ task: moved, state: target });
    // WHY: destination first, so a failed second write leaves a duplicate the detector reports rather than no copy at all.
    try {
      this.commit(
        { state: target, tasks: this.withInserted(moved, others, targetIndex) },
        { state: from.state, tasks: this.tasksWithout(from) },
      );
    } catch (error) {
      if (!(error instanceof PartlyWrittenError)) throw error;
      this.finishMove(from, target);
    }
    return this.board.withRuns(moved);
  }

  private finishMove(from: LocatedTask, target: TaskState): void {
    try {
      if (retryWhenChanged(() => this.removeMovedSource(from, target))) return;
    } catch (error) {
      if (!(error instanceof BoardChangedError)) throw error;
    }
    throw new Error(
      `${from.task.id} is now in both ${from.state.fileName} and ${target.fileName}: the first file was edited during the move. Delete the copy you don't need.`,
    );
  }

  private removeMovedSource(
    { task: moved, state: source }: LocatedTask,
    target: TaskState,
  ): boolean {
    this.board.read(source);
    this.board.read(target);
    const tasks = this.board.tasksIn(source.name);
    const leftCopy = tasks.find(({ id }) => id === moved.id);
    if (leftCopy && !sameTask(leftCopy, moved)) return false;
    this.write([{ state: source, tasks: tasks.filter((task) => task !== leftCopy) }]);
    return true;
  }

  deleteTask(taskId: string): boolean {
    return this.change(() => {
      const found = this.locate(taskId);
      if (!found) return false;
      this.commit({ state: found.state, tasks: this.tasksWithout(found) });
      return true;
    });
  }

  updateTask(taskId: string, updates: TaskUpdates, now = new Date()): Task | null {
    return this.change(() => this.applyUpdate(taskId, updates, now));
  }

  private applyUpdate(taskId: string, updates: TaskUpdates, now: Date): Task | null {
    const found = this.locate(taskId);
    if (!found) return null;
    const { task, state } = found;
    if (
      !Object.entries(updates).some(([field, value]) => {
        const current = FIELD_READERS[field]?.(task);
        if (!Array.isArray(current) || !Array.isArray(value)) return current !== value;
        return (
          current.length !== value.length || current.some((item, index) => item !== value[index])
        );
      })
    )
      return this.board.withRuns(task);

    const updated = taskWithUpdates(task, updates, taskId, now);
    const tasks = this.board.tasksIn(state.name).map((t) => (t.id === taskId ? updated : t));
    this.commit({ state, tasks });
    return this.board.withRuns(updated);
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
    this.board.readRunLog();
    this.notifyListeners();
    return this.findTask(taskId)?.task ?? null;
  }

  private moveMarkdownRunsToLog(): void {
    if (
      this.loadedStates().filter(({ name }) => this.board.tasksIn(name).some(hasMarkdownRuns))
        .length === 0
    )
      return;

    try {
      this.change(() => {
        const moves = this.loadedStates()
          .filter(({ name }) => this.board.tasksIn(name).some(hasMarkdownRuns))
          .map((state) => ({
            state,
            tasks: this.board.tasksIn(state.name),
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

  reorderTaskToIndex(taskId: string, newIndex: number): boolean {
    return this.reorder(taskId, (_, lastIndex) => Math.max(0, Math.min(newIndex, lastIndex)));
  }

  reorderTask(taskId: string, direction: 'up' | 'down'): boolean {
    return this.reorder(taskId, (index) => (direction === 'up' ? index - 1 : index + 1));
  }

  private reorder(taskId: string, target: (index: number, lastIndex: number) => number): boolean {
    return this.change(() => {
      const found = this.locate(taskId);
      if (!found) return false;
      const tasks = [...this.board.tasksIn(found.state.name)];
      const from = tasks.findIndex(({ id }) => id === taskId);
      const to = target(from, tasks.length - 1);
      if (to < 0 || to >= tasks.length) return false;
      if (from === to) return true;
      tasks.splice(to, 0, ...tasks.splice(from, 1));
      this.commit({ state: found.state, tasks });
      return true;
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
      for (const state of this.config.states) this.loadForChange(state);
      const extraCopies = detectDuplicates(this.board.byState())
        .filter(({ taskId }) => taskIds.includes(taskId))
        .flatMap((conflict) => resolveConflict(conflict, this.config.states).remove);
      const extra = new Set(extraCopies.map(({ task }) => task));
      const pruned = this.config.states
        .filter(({ name }) => this.board.tasksIn(name).some((task) => extra.has(task)))
        .map((state) => ({
          state,
          tasks: this.board.tasksIn(state.name).filter((task) => !extra.has(task)),
        }));
      if (pruned.length > 0) this.commit(...pruned);
      return extraCopies.length;
    });
  }

  private findState(stateName: string): TaskState | undefined {
    return this.config.states.find((s) => s.name === stateName);
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) listener();
  }
}
