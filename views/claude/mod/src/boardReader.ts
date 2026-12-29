import { normalizeStates } from '../../../../src/core/config/configStates.js';
import { filterAndPaginate, sortTasks } from '../../../../src/core/filter/taskFilter.js';
import type { TaskState } from '../../../../src/core/model/state.js';
import { DEFAULT_STATES, isDueWork } from '../../../../src/core/model/state.js';
import type { Task } from '../../../../src/core/model/task.js';
import { RUN_LOG_FILE, parseRunLog, withLoggedRuns } from '../../../../src/core/parser/runLog.js';
import { parseTasks } from '../../../../src/core/parser/taskParser.js';
import { isWaiting } from '../../../../src/core/util/time.js';
import type { BoardSnapshot, TaskDetail } from './boardModel.js';
import {
  BACKLOG_STATE,
  IN_PROGRESS_STATE,
  NEXT_STATE,
  isCompletedState,
  taskBody,
  taskMarkdown,
} from './boardModel.js';

export const BOARD_TASK_LIMIT = 50;
const FOCUS_ORDER = [IN_PROGRESS_STATE, NEXT_STATE, BACKLOG_STATE];

export interface IndexedTask {
  task: Task;
  state: string;
}

export interface BoardRead {
  snapshot: BoardSnapshot;
  tasks: Map<string, IndexedTask[]>;
  focusCandidates: IndexedTask[];
  issueCount: number;
}

export function readConfigStates(configText: string): TaskState[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(configText.charCodeAt(0) === 0xfeff ? configText.slice(1) : configText);
  } catch {
    throw new Error('.tasks/config.json is not valid JSON.');
  }
  const states =
    !parsed || typeof parsed !== 'object' || !('states' in parsed) ? undefined : parsed.states;
  return states === undefined ? [...DEFAULT_STATES] : normalizeStates(states, () => undefined);
}

export interface BuildOptions {
  expandedStates: ReadonlySet<string>;
  now: Date;
}

export function buildBoard(
  states: readonly TaskState[],
  fileTexts: ReadonlyMap<string, string>,
  options: BuildOptions,
  workspaceRoot: string | null,
): BoardRead {
  const tasksByState = new Map<string, Task[]>();
  const tasks = new Map<string, IndexedTask[]>();
  const { log } = parseRunLog(fileTexts.get(RUN_LOG_FILE) ?? '');
  let issueCount = 0;
  for (const state of states) {
    const text = fileTexts.get(state.fileName) ?? '';
    const parsed = parseTasks(text);
    const stateTasks = parsed.tasks.map((task) => withLoggedRuns(task, log));
    issueCount += parsed.errors.length;
    tasksByState.set(state.name, stateTasks);
    for (const task of stateTasks) {
      const entry = { task, state: state.name };
      const copies = tasks.get(entry.task.id);
      if (copies) copies.push(entry);
      else tasks.set(entry.task.id, [entry]);
    }
  }
  const viewStates = states.flatMap(
    (state) =>
      filterAndPaginate(tasksByState, [state], {
        limit: options.expandedStates.has(state.name) ? null : BOARD_TASK_LIMIT,
        sortBy: isCompletedState(state.name) ? 'file' : 'priority',
        now: options.now,
      }).states,
  );
  const focusCandidates = FOCUS_ORDER.flatMap((name) =>
    sortTasks(tasksByState.get(name) ?? [], 'priority').map((task) => ({ task, state: name })),
  );
  const dueCounts = Object.fromEntries(
    states.map((state) => [
      state.name,
      (tasksByState.get(state.name) ?? []).filter((task) =>
        isDueWork(task, state.name, options.now),
      ).length,
    ]),
  );
  return {
    snapshot: { states: viewStates, workspaceRoot, dueCounts },
    tasks,
    focusCandidates,
    issueCount,
  };
}

export function findTask(
  index: ReadonlyMap<string, readonly IndexedTask[]>,
  id: string,
  state?: string,
): IndexedTask | null {
  const copies = index.get(id) ?? [];
  if (state === undefined) return copies[0] ?? null;
  return copies.find((copy) => copy.state === state) ?? null;
}

export function focusTask(
  candidates: readonly IndexedTask[],
  now = new Date(),
): IndexedTask | null {
  return (
    candidates.find(
      ({ task, state }) => state === IN_PROGRESS_STATE || !isWaiting(task.waitingUntil, now),
    ) ?? null
  );
}

export function taskDetailOf({ task, state }: IndexedTask): TaskDetail {
  const record = { ...task, state };
  return {
    id: task.id,
    title: task.title,
    state,
    priority: task.priority,
    tags: [...task.tags],
    ...(task.repeats === undefined ? {} : { repeats: task.repeats }),
    text: taskMarkdown(record),
    body: taskBody(record),
  };
}
