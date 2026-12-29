import type * as vscode from 'vscode';
import kanbanPage from 'page:kanban';
import type { TaskListSortBy } from '../../../../../src/core/filter/taskFilter.js';
import type {
  StateViewData,
  TaskViewData,
  TaskViewItem,
} from '../../../../../src/core/model/messages.js';
import {
  COMPLETED_STATE_NAMES,
  STATE_NAMES,
  takesNewTasks,
} from '../../../../../src/core/model/state.js';
import { escapeAttr, escapeHtml } from './htmlEscape.js';
import { sortMenu } from './popupMenu.js';
import { NO_TASKS, SPARKLE_ICON, metaItems, tagList } from './taskCard.js';
import { getWebviewHtml } from './webviewHelper.js';

export interface KanbanPage {
  webview: vscode.Webview;
  data: TaskViewData;
  searchQuery: string;
  sortBy: TaskListSortBy;
  showAllForState: ReadonlySet<string>;
  parseWarningBanner: string;
}

const ACTIVE_STATE_NAMES: readonly string[] = [STATE_NAMES.inProgress, STATE_NAMES.next];
const TOOLS_STYLE = 'display:flex; align-items:center; gap:6px;';
const META_STYLE = 'font-size:0.8em;color:var(--muted-fg);';

export function kanbanHtml(page: KanbanPage): string {
  const body = `
      <h1>Kanban Board</h1>
      ${page.parseWarningBanner}
      <div class="kanban-toolbar">
        <input type="text" id="queryFilter" placeholder="Search..." value="${escapeAttr(page.searchQuery)}" />
        ${sortMenu(page.sortBy)}
      </div>
      <div class="kanban-board" data-keep-scroll>${columns(page)}</div>
    `;
  return getWebviewHtml(page.webview, { title: 'Tasks: Kanban Board', page: kanbanPage, body });
}

function columns({ data: { states }, showAllForState }: KanbanPage): string {
  const named = (names: readonly string[]) =>
    names.flatMap((name) => states.filter((state) => state.name === name));
  const active = named(ACTIVE_STATE_NAMES);
  const completed = named(COMPLETED_STATE_NAMES);
  const grouped = new Set<string>([
    STATE_NAMES.backlog,
    ...ACTIVE_STATE_NAMES,
    ...COMPLETED_STATE_NAMES,
  ]);
  const custom = states.filter(({ name }) => !grouped.has(name));
  return [
    ...named([STATE_NAMES.backlog]).map((state) =>
      column({
        key: 'backlog',
        title: state.name,
        count: state.totalCount,
        content: cardsOf(state),
        stateName: state.name,
      }),
    ),
    ...(active.length > 0 ? [activeColumn(active)] : []),
    ...custom.map((state) =>
      column({
        key: `state-${state.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        title: state.name,
        count: state.totalCount,
        content: cardsOf(state),
        stateName: state.name,
      }),
    ),
    ...(completed.length > 0 ? [completedColumn(completed, showAllForState)] : []),
  ].join('');
}

interface Column {
  key: string;
  title: string;
  count: number;
  content: string;
  stateName?: string;
}

function column({ key, title, count, content, stateName }: Column): string {
  const isDropZone = stateName !== undefined;
  return `
      <div class="kanban-column"${isDropZone ? stateAttr(stateName) : ''} data-column-key="${key}">
        <div class="column-header" data-column-key="${key}" role="button" tabindex="0">
          <span class="column-title">${escapeHtml(title)}</span>
          <div class="column-header-right">
            ${countBadge(count)}
            ${
              isDropZone && takesNewTasks(stateName)
                ? `<button class="add-btn" data-action="addTask"${stateAttr(stateName)} title="Add task to ${escapeAttr(stateName)}">+</button>`
                : ''
            }
            <span class="column-collapse-indicator" aria-expanded="true"><span class="column-collapse-chevron">▾</span><span class="column-collapse-label">${escapeHtml(title)} <span class="column-collapse-count">(${count})</span></span></span>
          </div>
        </div>
        <div class="kanban-column-body">
          ${content}
        </div>
      </div>
    `;
}

function activeColumn(states: StateViewData[]): string {
  const zones = states.map((state) =>
    subZone(
      state,
      cardsOf(state),
      state.name === STATE_NAMES.next && takesNewTasks(state.name)
        ? `<button class="add-btn" data-action="addTask"${stateAttr(state.name)} title="Add task to ${escapeAttr(state.name)}">+</button>`
        : '',
    ),
  );
  return column({
    key: 'active',
    title: 'Active',
    count: states.reduce((sum, { totalCount }) => sum + totalCount, 0),
    content: zones.join(''),
  });
}

function completedColumn(states: StateViewData[], showAllForState: ReadonlySet<string>): string {
  const count = states.reduce((sum, { totalCount }) => sum + totalCount, 0);
  const isExpanded = COMPLETED_STATE_NAMES.some((name) => showAllForState.has(name));
  const showButton =
    count > 0 && !isExpanded
      ? `<button class="show-collapsed-btn" data-action="showCompleted">Show ${count} completed tasks</button>`
      : '';
  const zones = states.map((state) => subZone(state, isExpanded ? cardsOf(state) : ''));
  return column({
    key: 'completed',
    title: 'Completed',
    count,
    content: `${zones.join('')}${showButton}`,
  });
}

function subZone({ name, totalCount }: StateViewData, cards: string, button = ''): string {
  return `
        <div class="sub-zone"${stateAttr(name)}>
          <div class="sub-zone-header">
            <span class="sub-zone-title">${name}</span>
            ${button ? `<div style="${TOOLS_STYLE}">${countBadge(totalCount)}${button}</div>` : countBadge(totalCount)}
          </div>
          ${cards}
        </div>`;
}

function cardsOf({ name, tasks, totalCount, hasMore }: StateViewData): string {
  const showMore = hasMore
    ? `<div class="show-more" data-action="showAll"${stateAttr(name)}>Showing ${tasks.length} of ${totalCount} — Show all</div>`
    : '';
  return `${tasks.map(card).join('\n') || NO_TASKS}${showMore}`;
}

function stateAttr(stateName: string): string {
  return ` data-state-name="${escapeAttr(stateName)}"`;
}

function countBadge(count: number): string {
  return `<span class="count-badge">${count}</span>`;
}

function card(task: TaskViewItem): string {
  const meta = metaItems(task)
    .map(
      ({ html, title }) =>
        `<span style="${META_STYLE}"${title ? ` title="${title}"` : ''}>${html}</span>`,
    )
    .join('');
  return `
      <div class="kanban-card" draggable="true" data-task-id="${task.id}">
        <div class="card-top">
          <div class="priority-bar priority-${task.priority}"></div>
          <div style="flex:1; min-width:0;">
            <div class="task-header">
              <span class="task-id">${task.id}</span>
              <span class="task-title" data-action="open" data-task-id="${task.id}" style="cursor:pointer;">${escapeHtml(task.title)}</span>
            </div>
            ${tagList(task)}
            ${meta ? `<div style="display:flex;gap:6px;margin-top:3px;flex-wrap:wrap;">${meta}</div>` : ''}
          </div>
          <button class="card-ai-btn" data-action="implementWithAi" data-task-id="${task.id}" title="Implement with AI">${SPARKLE_ICON}</button>
        </div>
      </div>
    `;
}
