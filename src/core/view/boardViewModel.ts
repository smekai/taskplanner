import type { TaskStore } from '../store/taskStore.js';
import type { ConfigManager } from '../config/configManager.js';
import type { StateViewData, TaskFilter, TaskViewData } from '../model/messages.js';
import { isCompletedStateName } from '../model/state.js';
import { filterAndPaginate, TaskListSortBy } from '../filter/taskFilter.js';

export interface BuildBoardViewModelOptions {
  searchQuery?: string;
  sortBy?: TaskListSortBy;
  limit?: number | null;
  countCompletedOnly?: boolean;
  shownWhole?: ReadonlySet<string>;
}

function withoutCompletedTasks(state: StateViewData): StateViewData {
  return isCompletedStateName(state.name) ? { ...state, tasks: [] } : state;
}

export function buildBoardViewModel(
  taskStore: TaskStore,
  configManager: ConfigManager,
  opts: BuildBoardViewModelOptions = {},
): TaskViewData {
  const states = configManager.get().states;
  const query = opts.searchQuery?.trim();
  const filter: TaskFilter | undefined = query ? { query } : undefined;
  const data = filterAndPaginate(taskStore.getAllTasks(), states, {
    filter,
    limit: opts.limit,
    shownWhole: opts.shownWhole,
    sortBy: opts.sortBy,
  });
  return opts.countCompletedOnly && !query
    ? { ...data, states: data.states.map(withoutCompletedTasks) }
    : data;
}
