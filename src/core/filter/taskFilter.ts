import type { Task } from '../model/task.js';
import type { TaskState } from '../model/state.js';
import { STATE_NAMES, isDueWork } from '../model/state.js';
import type {
  TaskFilter,
  TaskViewData,
  TaskViewItem,
  GroupViewData,
  GroupBy,
} from '../model/messages.js';

const DEFAULT_LIMIT = 50;

function taskToViewItem(task: Task, stateName: string, now: Date): TaskViewItem {
  return {
    id: task.id,
    title: task.title,
    priority: task.priority,
    tags: [...task.tags],
    ...(task.epic === undefined ? {} : { epic: task.epic }),
    ...(task.assignee === undefined ? {} : { assignee: task.assignee }),
    ...(task.updatedAt === undefined ? {} : { updatedAt: task.updatedAt }),
    ...(task.repeats === undefined ? {} : { repeats: task.repeats }),
    ...(task.lastRun === undefined ? {} : { lastRun: task.lastRun }),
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

const PRIORITY_ORDER: Record<string, number> = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 };

function compareById(a: Task, b: Task): number {
  return a.id.localeCompare(b.id);
}

export type TaskListSortBy = 'priority' | 'name' | 'id' | 'file';

const COMPARE_BY: Record<TaskListSortBy, (a: Task, b: Task) => number> = {
  priority: (a, b) =>
    (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9) || compareById(a, b),
  name: (a, b) => a.title.localeCompare(b.title) || compareById(a, b),
  id: compareById,
  file: () => 0,
};

export function sortTasks(tasks: Task[], sortBy: TaskListSortBy): Task[] {
  return [...tasks].sort(COMPARE_BY[sortBy]);
}

export interface TaskViewOptions {
  filter?: TaskFilter;
  limit?: number | null;
  shownWhole?: ReadonlySet<string>;
  sortBy?: TaskListSortBy;
  now?: Date;
}

interface StateEntry {
  task: Task;
  stateName: string;
}

interface TaskPage {
  tasks: TaskViewItem[];
  totalCount: number;
  hasMore: boolean;
}

function pageOf(name: string, entries: StateEntry[], options: TaskViewOptions): TaskPage {
  const { shownWhole, sortBy = 'priority', now = new Date() } = options;
  const limit = shownWhole?.has(name) ? null : options.limit;
  const compare = COMPARE_BY[sortBy];
  const sorted = [...entries].sort((a, b) => compare(a.task, b.task));
  const shown = limit === null ? sorted : sorted.slice(0, limit ?? DEFAULT_LIMIT);
  return {
    tasks: shown.map(({ task, stateName }) => taskToViewItem(task, stateName, now)),
    totalCount: sorted.length,
    hasMore: shown.length < sorted.length,
  };
}

function entriesIn(
  tasksByState: Map<string, Task[]>,
  { name }: TaskState,
  { query, tag }: TaskFilter = {},
): StateEntry[] {
  return (tasksByState.get(name) ?? [])
    .filter((task) => !query || matchesQuery(task, query))
    .filter((task) => !tag || task.tags.includes(tag))
    .map((task) => ({ task, stateName: name }));
}

export function filterAndPaginate(
  tasksByState: Map<string, Task[]>,
  states: TaskState[],
  options: TaskViewOptions = {},
): TaskViewData {
  const { filter } = options;
  return {
    states: states
      .filter((state) => !filter?.status || filter.status === state.name)
      .map((state) => ({
        name: state.name,
        ...pageOf(state.name, entriesIn(tasksByState, state, filter), options),
      })),
    ...(filter === undefined ? {} : { filter }),
  };
}

const COLLAPSED_STATES = new Set<string>([
  STATE_NAMES.backlog,
  STATE_NAMES.done,
  STATE_NAMES.rejected,
]);

const GROUP_KEY: Record<Exclude<GroupBy, 'status'>, (task: Task) => string> = {
  assignee: (task) => task.assignee || 'Unassigned',
  epic: (task) => task.epic || 'No epic',
  date: (task) => task.updatedAt?.slice(0, 10) || 'No date',
  none: () => 'All Tasks',
};

function byLabel(a: [string, unknown], b: [string, unknown]): number {
  if (a[0] === b[0]) return 0;
  return a[0] < b[0] ? -1 : 1;
}

function groupEntries(
  entries: StateEntry[],
  keyOf: (task: Task) => string,
): [string, StateEntry[]][] {
  const groups = new Map<string, StateEntry[]>();
  for (const entry of entries) {
    const key = keyOf(entry.task);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return [...groups].sort(byLabel);
}

export function groupTasks(
  tasksByState: Map<string, Task[]>,
  states: TaskState[],
  groupBy: GroupBy,
  options: TaskViewOptions = {},
): GroupViewData[] {
  const { filter } = options;
  if (groupBy === 'status') {
    return filterAndPaginate(tasksByState, states, options).states.map(({ name, ...page }) => ({
      label: name,
      ...page,
      collapsed: COLLAPSED_STATES.has(name),
    }));
  }
  const entries = states
    .filter((state) => !filter?.status || filter.status === state.name)
    .flatMap((state) => entriesIn(tasksByState, state, filter));
  return groupEntries(entries, GROUP_KEY[groupBy]).map(([label, group]) => ({
    label,
    ...pageOf(label, group, options),
  }));
}
