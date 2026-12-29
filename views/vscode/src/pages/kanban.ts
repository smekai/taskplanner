import type { TaskListSortBy } from '../../../../src/core/filter/taskFilter.js';
import type { KanbanMessage } from '../views/webview/messages.js';
import { startCardDrag } from './cardDrag.js';
import { collapsedAtFirst, parseCollapsed, withToggled } from './collapsedColumns.js';
import { all, byId, closest, debounced, onAction } from './dom.js';
import { post } from './host.js';
import { startSharedParts } from './shared.js';
import { keepViewState } from './viewState.js';
import './kanban.css';

const NARROW_BREAKPOINT = 900;
const SEARCH_DELAY_MS = 200;
const COLLAPSE_STORAGE_KEY = 'taskplanner.kanban.collapsedColumns.v1';
const COMPACT_HEADER = '.kanban-board.compact .column-header[data-column-key]';

const board = document.querySelector('.kanban-board');
const columns = all('.kanban-column[data-column-key]');
let collapsed = storedColumns();

function storedColumns(): Set<string> {
  try {
    return parseCollapsed(sessionStorage.getItem(COLLAPSE_STORAGE_KEY));
  } catch {
    return new Set();
  }
}

function setCollapsed(next: Set<string>): void {
  collapsed = next;
  try {
    sessionStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify([...collapsed]));
  } catch {
    return;
  }
}

function showCollapsed(column: HTMLElement): void {
  const isCollapsed = collapsed.has(column.dataset['columnKey'] ?? '');
  column.classList.toggle('collapsed', isCollapsed);
  const indicator = column.querySelector('.column-collapse-indicator');
  indicator?.setAttribute('aria-expanded', String(!isCollapsed));
  indicator?.querySelector('.column-collapse-chevron')?.classList.toggle('collapsed', isCollapsed);
}

function layOut(): void {
  const isCompact = window.innerWidth <= NARROW_BREAKPOINT;
  board?.classList.toggle('compact', isCompact);
  if (!isCompact) {
    columns.forEach((column) => column.classList.remove('collapsed'));
    return;
  }
  if (collapsed.size === 0) {
    setCollapsed(collapsedAtFirst(columns.map((column) => column.dataset['columnKey'] ?? '')));
  }
  columns.forEach(showCollapsed);
}

function toggleColumn(event: MouseEvent): void {
  const key = closest(event.target, COMPACT_HEADER)?.dataset['columnKey'];
  if (!key || closest(event.target, '[data-action="addTask"]')) return;
  setCollapsed(withToggled(collapsed, key));
  columns.forEach(showCollapsed);
}

function pressHeaderWithKeyboard(event: KeyboardEvent): void {
  const focused = document.activeElement;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  if (!(focused instanceof HTMLElement) || !focused.matches(COMPACT_HEADER)) return;
  event.preventDefault();
  focused.click();
}

startSharedParts();
layOut();
window.addEventListener('resize', layOut);
document.addEventListener('click', toggleColumn);
document.addEventListener('keydown', pressHeaderWithKeyboard);

const search = byId<HTMLInputElement>('queryFilter');
search.addEventListener(
  'input',
  debounced(() => post<KanbanMessage>({ type: 'search', query: search.value }), SEARCH_DELAY_MS),
);

startCardDrag({
  cardSelector: '.kanban-card',
  onDrop: ({ taskId, zone }) =>
    post<KanbanMessage>({ type: 'moveTask', taskId, targetState: zone.dataset['stateName'] ?? '' }),
});

onAction({
  open: ({ taskId = '' }) => post<KanbanMessage>({ type: 'openTask', taskId }),
  showAll: ({ stateName = '' }) => post<KanbanMessage>({ type: 'showAll', stateName }),
  showCompleted: () => post<KanbanMessage>({ type: 'showCompleted' }),
  addTask: ({ stateName = '' }) => post<KanbanMessage>({ type: 'addTask', stateName }),
  setSortBy: ({ value }) =>
    post<KanbanMessage>({ type: 'sortBy', sortBy: value as TaskListSortBy }),
});

keepViewState({ slot: 'kanban' });
