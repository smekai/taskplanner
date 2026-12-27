import { Task } from '../model/task.js';
import { TaskState } from '../model/state.js';
import { STATE_NAMES, isDueWork } from '../model/state.js';
import {
  TaskFilter,
  TaskViewData,
  TaskViewItem,
  StateViewData,
  GroupViewData,
  GroupBy,
} from '../model/messages.js';

const DEFAULT_LIMIT = 50;

function applyLimit<T>(
  items: T[],
  totalCount: number,
  limit: number | null,
): { sliced: T[]; hasMore: boolean } {
  if (limit === null) {
    return { sliced: items, hasMore: false };
  }
  return { sliced: items.slice(0, limit), hasMore: totalCount > limit };
}

function taskToViewItem(task: Task, stateName: string, now: Date): TaskViewItem {
  return {
    id: task.id,
    title: task.title,
    priority: task.priority,
    tags: [...task.tags],
    epic: task.epic,
    assignee: task.assignee,
    updatedAt: task.updatedAt,
    repeats: task.repeats,
    lastRun: task.lastRun,
    due: isDueWork(task, stateName, now),
    description: task.description,
  };
}

export function matchesQuery(task: Task, query: string): boolean {
  const q = query.toLowerCase();
  return (
    task.id.toLowerCase().includes(q) ||
    task.title.toLowerCase().includes(q) ||
    (task.assignee?.toLowerCase().includes(q) ?? false) ||
    (task.updatedAt?.toLowerCase().includes(q) ?? false) ||
    task.tags.some((tag) => tag.toLowerCase().includes(q))
  );
}

function matchesTag(task: Task, tag: string): boolean {
  return task.tags.includes(tag);
}

const PRIORITY_ORDER: Record<string, number> = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 };

function compareById(a: Task, b: Task): number {
  return a.id.localeCompare(b.id);
}

export type TaskListSortBy = 'priority' | 'name' | 'id' | 'file';

export function sortTasks(tasks: Task[], sortBy: TaskListSortBy): Task[] {
  if (sortBy === 'file') {
    return [...tasks];
  }
  const sorted = [...tasks];
  sorted.sort((a, b) => {
    switch (sortBy) {
      case 'priority': {
        const diff = (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9);
        return diff !== 0 ? diff : compareById(a, b);
      }
      case 'name': {
        const diff = a.title.localeCompare(b.title);
        return diff !== 0 ? diff : compareById(a, b);
      }
      case 'id':
        return compareById(a, b);
      default:
        return 0;
    }
  });
  return sorted;
}

export interface TaskViewOptions {
  filter?: TaskFilter;
  limit?: number | null;
  sortBy?: TaskListSortBy;
  stateDisplayCounts?: ReadonlyMap<string, number>;
  now?: Date;
}

export function filterAndPaginate(
  tasksByState: Map<string, Task[]>,
  states: TaskState[],
  options: TaskViewOptions = {},
): TaskViewData {
  const {
    filter,
    limit = DEFAULT_LIMIT,
    sortBy = 'priority',
    stateDisplayCounts,
    now = new Date(),
  } = options;
  const result: StateViewData[] = [];

  for (const state of states) {
    if (filter?.status && filter.status !== state.name) {
      continue;
    }

    let tasks = tasksByState.get(state.name) ?? [];

    if (filter?.query) {
      tasks = tasks.filter((t) => matchesQuery(t, filter.query!));
    }

    if (filter?.tag) {
      tasks = tasks.filter((t) => matchesTag(t, filter.tag!));
    }

    tasks = sortTasks(tasks, sortBy);

    const hasContentFilter = Boolean(filter?.query?.trim()) || Boolean(filter?.tag);
    const totalCount = hasContentFilter
      ? tasks.length
      : (stateDisplayCounts?.get(state.name) ?? tasks.length);
    const { sliced, hasMore } = applyLimit(tasks, totalCount, limit);

    result.push({
      name: state.name,
      tasks: sliced.map((task) => taskToViewItem(task, state.name, now)),
      totalCount,
      hasMore,
    });
  }

  return { states: result, filter };
}

const COLLAPSED_STATES = new Set<string>([
  STATE_NAMES.backlog,
  STATE_NAMES.done,
  STATE_NAMES.rejected,
]);

interface StateEntry {
  task: Task;
  stateName: string;
}

function entriesFor(
  tasksByState: Map<string, Task[]>,
  states: TaskState[],
  filter: TaskFilter | undefined,
): StateEntry[] {
  const query = filter?.query;
  const tag = filter?.tag;
  return states
    .filter((state) => !filter?.status || filter.status === state.name)
    .flatMap((state) =>
      (tasksByState.get(state.name) ?? []).map((task) => ({ task, stateName: state.name })),
    )
    .filter(({ task }) => !query || matchesQuery(task, query))
    .filter(({ task }) => !tag || matchesTag(task, tag));
}

function groupKey(entry: StateEntry, groupBy: GroupBy): string {
  switch (groupBy) {
    case 'status':
      return entry.stateName;
    case 'assignee':
      return entry.task.assignee || 'Unassigned';
    case 'epic':
      return entry.task.epic || 'No epic';
    case 'date':
      return entry.task.updatedAt?.slice(0, 10) || 'No date';
    case 'none':
      return 'All Tasks';
    default: {
      const unhandled: never = groupBy;
      return unhandled;
    }
  }
}

interface GroupOptions {
  filter?: TaskFilter;
  limit: number | null;
  sortBy: TaskListSortBy;
  stateDisplayCounts?: ReadonlyMap<string, number>;
  now: Date;
}

function groupsByStatus(
  groups: Map<string, StateEntry[]>,
  states: TaskState[],
  options: GroupOptions,
): GroupViewData[] {
  const { filter, limit, sortBy, stateDisplayCounts, now } = options;
  const hasContentFilter = Boolean(filter?.query?.trim()) || Boolean(filter?.tag);
  return states
    .filter((state) => !filter?.status || filter.status === state.name)
    .map((state) => {
      const sorted = sortTasks(
        (groups.get(state.name) ?? []).map((entry) => entry.task),
        sortBy,
      );
      const totalCount = hasContentFilter
        ? sorted.length
        : (stateDisplayCounts?.get(state.name) ?? sorted.length);
      const { sliced, hasMore } = applyLimit(sorted, totalCount, limit);
      return {
        label: state.name,
        tasks: sliced.map((task) => taskToViewItem(task, state.name, now)),
        totalCount,
        hasMore,
        collapsed: COLLAPSED_STATES.has(state.name),
      };
    });
}

function groupsByKey(
  groups: Map<string, StateEntry[]>,
  limit: number | null,
  sortBy: TaskListSortBy,
  now: Date,
): GroupViewData[] {
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, entries]) => {
      const stateOf = new Map(entries.map((entry) => [entry.task, entry.stateName]));
      const sorted = sortTasks(
        entries.map((entry) => entry.task),
        sortBy,
      );
      const { sliced, hasMore } = applyLimit(sorted, sorted.length, limit);
      return {
        label: key,
        tasks: sliced.map((task) => taskToViewItem(task, stateOf.get(task) ?? '', now)),
        totalCount: sorted.length,
        hasMore,
      };
    });
}

export function groupTasks(
  tasksByState: Map<string, Task[]>,
  states: TaskState[],
  groupBy: GroupBy,
  options: TaskViewOptions = {},
): GroupViewData[] {
  const {
    filter,
    limit = DEFAULT_LIMIT,
    sortBy = 'priority',
    stateDisplayCounts,
    now = new Date(),
  } = options;
  const groups = new Map<string, StateEntry[]>();
  for (const entry of entriesFor(tasksByState, states, filter)) {
    const key = groupKey(entry, groupBy);
    const bucket = groups.get(key);
    if (bucket) bucket.push(entry);
    else groups.set(key, [entry]);
  }
  return groupBy === 'status'
    ? groupsByStatus(groups, states, { filter, limit, sortBy, stateDisplayCounts, now })
    : groupsByKey(groups, limit, sortBy, now);
}
