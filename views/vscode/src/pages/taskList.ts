import type { TaskListSortBy } from '../../../../src/core/filter/taskFilter.js';
import type { GroupBy } from '../../../../src/core/model/messages.js';
import type { TaskListMessage, TaskListPageData } from '../views/webview/messages.js';
import { byId, debounced, onAction } from './dom.js';
import { pageData, post } from './host.js';
import { startSharedParts } from './shared.js';
import { isClickAfterDrag, startTaskListDrag } from './taskListDrag.js';
import { keepViewState } from './viewState.js';
import './taskList.css';

const FILTER_DELAY_MS = 200;

const { view, ...shown } = pageData<TaskListPageData>();
const search = byId<HTMLInputElement>('queryFilter');

const sendFilter = debounced(() => {
  post<TaskListMessage>({
    type: 'applyFilter',
    filter: {
      ...(shown.status ? { status: shown.status } : {}),
      ...(shown.tag ? { tag: shown.tag } : {}),
      ...(search.value ? { query: search.value } : {}),
      groupBy: shown.groupBy,
    },
    sortBy: shown.sortBy,
  });
}, FILTER_DELAY_MS);

function choose(choice: Partial<typeof shown>): void {
  Object.assign(shown, choice);
  sendFilter();
}

function viewTask({ taskId = '' }: DOMStringMap): void {
  if (!isClickAfterDrag()) post<TaskListMessage>({ type: 'viewTask', taskId });
}

startSharedParts();
search.addEventListener('input', sendFilter);
onAction({
  viewTask,
  showAll: ({ groupLabel = '' }) => post<TaskListMessage>({ type: 'showAll', groupLabel }),
  toggleGroup: ({ groupLabel = '' }) => post<TaskListMessage>({ type: 'toggleGroup', groupLabel }),
  setGroupBy: ({ value }) => choose({ groupBy: value as GroupBy }),
  setSortBy: ({ value }) => choose({ sortBy: value as TaskListSortBy }),
  setStatus: ({ value = '' }) => choose({ status: value }),
  setTag: ({ value = '' }) => choose({ tag: value }),
});
if (shown.groupBy === 'status') startTaskListDrag();
keepViewState(view);
