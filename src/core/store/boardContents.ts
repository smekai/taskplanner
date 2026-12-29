import type { ParseIssue, BoardSegment, ParseResult } from '../model/parseResult.js';
import type { TaskState } from '../model/state.js';
import type { Task } from '../model/task.js';
import type { RunLog } from '../parser/runLog.js';
import { RUN_LOG_FILE, withLoggedRuns } from '../parser/runLog.js';
import type { FileStore } from './fileStore.js';

export interface FoundTask {
  task: Task;
  stateName: string;
}

export interface StateTasks {
  state: TaskState;
  tasks: Task[];
}

type FileIssues = Pick<ParseResult, 'errors' | 'warnings'>;

export class BoardContents {
  private tasksByState = new Map<string, Task[]>();
  private segmentsByState = new Map<string, BoardSegment[]>();
  private issuesByFile = new Map<string, FileIssues>();
  private runLog: RunLog = new Map();

  constructor(private readonly fileStore: FileStore) {}

  readAll(states: readonly TaskState[]): void {
    this.clear();
    for (const state of states) this.keep(state, this.fileStore.readState(state));
  }

  async readAllAsync(states: readonly TaskState[]): Promise<void> {
    this.clear();
    for (const state of states) this.keep(state, await this.fileStore.readStateAsync(state));
  }

  read(state: TaskState): void {
    this.readRunLog();
    this.keep(state, this.fileStore.readState(state));
  }

  readRunLog(): void {
    const { log, warnings } = this.fileStore.runLog.read();
    this.runLog = log;
    this.recordIssues(RUN_LOG_FILE, { errors: [], warnings });
  }

  forgetStatesNotIn(states: readonly TaskState[]): void {
    const known = new Set(states.map(({ name }) => name));
    for (const name of [...this.tasksByState.keys()]) {
      if (!known.has(name)) this.tasksByState.delete(name);
    }
  }

  isLoaded(stateName: string): boolean {
    return this.tasksByState.has(stateName);
  }

  tasksIn(stateName: string): Task[] {
    return this.tasksByState.get(stateName) ?? [];
  }

  segmentsOf(stateName: string): BoardSegment[] | undefined {
    return this.segmentsByState.get(stateName);
  }

  byState(): Map<string, Task[]> {
    return this.tasksByState;
  }

  find(matches: (task: Task) => boolean): FoundTask | null {
    for (const [stateName, tasks] of this.tasksByState) {
      const task = tasks.find(matches);
      if (task) return { task, stateName };
    }
    return null;
  }

  replaceTasks(replacements: readonly StateTasks[]): void {
    for (const { state, tasks } of replacements) this.tasksByState.set(state.name, tasks);
  }

  withRuns(task: Task): Task {
    return withLoggedRuns(task, this.runLog);
  }

  issues<K extends keyof FileIssues>(
    kind: K,
  ): Array<
    { fileName: string; errors: ParseIssue[] } | { fileName: string; warnings: ParseIssue[] }
  > {
    return [...this.issuesByFile]
      .filter(([, issues]) => issues[kind].length > 0)
      .map(([fileName, issues]) =>
        kind === 'errors'
          ? { fileName, errors: issues[kind] }
          : { fileName, warnings: issues[kind] },
      );
  }

  private clear(): void {
    this.tasksByState = new Map();
    this.segmentsByState = new Map();
    this.issuesByFile = new Map();
    this.readRunLog();
  }

  private keep(state: TaskState, parsed: ParseResult): void {
    this.tasksByState.set(state.name, parsed.tasks);
    this.segmentsByState.set(state.name, parsed.segments);
    this.recordIssues(state.fileName, parsed);
  }

  private recordIssues(fileName: string, { errors, warnings }: FileIssues): void {
    this.issuesByFile.delete(fileName);
    this.issuesByFile.set(fileName, { errors, warnings });
  }
}
