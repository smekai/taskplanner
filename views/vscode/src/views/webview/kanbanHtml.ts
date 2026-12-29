import * as vscode from 'vscode';
import kanbanPage from 'page:kanban';
import { TaskListSortBy } from '../../../../../src/core/filter/taskFilter.js';
import {
  TaskViewData,
  StateViewData,
  TaskViewItem,
} from '../../../../../src/core/model/messages.js';
import {
  COMPLETED_STATE_NAMES,
  STATE_NAMES,
  takesNewTasks,
} from '../../../../../src/core/model/state.js';
import { getWebviewHtml } from './webviewHelper.js';
import { SPARKLE_ICON, sortByMenuItems } from './sharedUi.js';
import { escapeAttr, escapeHtml } from './htmlEscape.js';

export interface KanbanPage {
  webview: vscode.Webview;
  data: TaskViewData;
  searchQuery: string;
  sortBy: TaskListSortBy;
  showAllForState: ReadonlySet<string>;
  parseWarningBanner: string;
}

export function kanbanHtml({
  webview,
  data,
  searchQuery,
  sortBy,
  showAllForState,
  parseWarningBanner,
}: KanbanPage): string {
  const stateMap = new Map(data.states.map((s) => [s.name, s]));
  const nextState = stateMap.get(STATE_NAMES.next);
  const backlogState = stateMap.get(STATE_NAMES.backlog);
  const inProgressState = stateMap.get(STATE_NAMES.inProgress);
  const doneState = stateMap.get(STATE_NAMES.done);
  const rejectedState = stateMap.get(STATE_NAMES.rejected);

  const knownNames = new Set<string>([
    STATE_NAMES.next,
    STATE_NAMES.backlog,
    STATE_NAMES.inProgress,
    ...COMPLETED_STATE_NAMES,
  ]);
  const customStates = data.states.filter((s) => !knownNames.has(s.name));

  let columns = '';
  if (backlogState) {
    columns += standardColumn(backlogState, 'backlog');
  }
  if (nextState || inProgressState) {
    columns += activeColumn(nextState, inProgressState);
  }
  for (const cs of customStates) {
    const key = `state-${cs.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    columns += standardColumn(cs, key);
  }
  if (doneState || rejectedState) {
    columns += completedColumn(showAllForState, doneState, rejectedState);
  }

  const body = `
      <h1>Kanban Board</h1>
      ${parseWarningBanner}
      <div class="kanban-toolbar">
        <input type="text" id="queryFilter" placeholder="Search..." value="${escapeAttr(searchQuery)}" />
        <div class="icon-btn-wrap">
          <button class="icon-btn${sortBy !== 'priority' ? ' icon-btn-active' : ''}" id="sortByBtn" title="Sort by: ${sortBy}">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M3 1l3 4H4v6h2l-3 4-3-4h2V5H0l3-4zm6 1h7v2H9V2zm0 4h5v2H9V6zm0 4h3v2H9v-2z"/></svg>
          </button>
          <div class="popup-menu" id="sortByMenu">
            <div class="popup-label">Sort by</div>
            ${sortByMenuItems(sortBy)}
          </div>
        </div>
      </div>
      <div class="kanban-board" data-keep-scroll>${columns}</div>
    `;

  return getWebviewHtml(webview, { title: 'Tasks: Kanban Board', page: kanbanPage, body });
}

function standardColumn(state: StateViewData, columnKey: string, title = state.name): string {
  const cards = state.tasks.map((t) => card(t)).join('\n');
  const showMore = state.hasMore
    ? `<div class="show-more" data-action="showAll" data-state-name="${escapeAttr(state.name)}">Showing ${state.tasks.length} of ${state.totalCount} — Show all</div>`
    : '';
  const empty = state.tasks.length === 0 ? '<div class="empty-state">No tasks</div>' : '';
  const addButton = takesNewTasks(state.name)
    ? `<button class="add-btn" data-action="addTask" data-state-name="${escapeAttr(state.name)}" title="Add task to ${escapeAttr(state.name)}">+</button>`
    : '';

  return `
      <div class="kanban-column" data-state-name="${escapeAttr(state.name)}" data-column-key="${columnKey}">
        <div class="column-header" data-column-key="${columnKey}" role="button" tabindex="0">
          <span class="column-title">${escapeHtml(title)}</span>
          <div class="column-header-right">
            <span class="count-badge">${state.totalCount}</span>
            ${addButton}
            <span class="column-collapse-indicator" aria-expanded="true"><span class="column-collapse-chevron">▾</span><span class="column-collapse-label">${escapeHtml(title)} <span class="column-collapse-count">(${state.totalCount})</span></span></span>
          </div>
        </div>
        <div class="kanban-column-body">
          ${cards}
          ${empty}
          ${showMore}
        </div>
      </div>
    `;
}

function activeColumn(nextState?: StateViewData, inProgressState?: StateViewData): string {
  const nextCount = nextState?.totalCount ?? 0;
  const inProgressCount = inProgressState?.totalCount ?? 0;
  const totalActive = nextCount + inProgressCount;

  let inProgressHtml = '';
  if (inProgressState) {
    const cards = inProgressState.tasks.map((t) => card(t)).join('\n');
    const empty =
      inProgressState.tasks.length === 0 ? '<div class="empty-state">No tasks</div>' : '';
    const showMore = inProgressState.hasMore
      ? `<div class="show-more" data-action="showAll" data-state-name="In Progress">Showing ${inProgressState.tasks.length} of ${inProgressCount} — Show all</div>`
      : '';
    inProgressHtml = `
        <div class="sub-zone" data-state-name="In Progress">
          <div class="sub-zone-header">
            <span class="sub-zone-title">In Progress</span>
            <span class="count-badge">${inProgressCount}</span>
          </div>
          ${cards}${empty}${showMore}
        </div>`;
  }

  let nextHtml = '';
  if (nextState) {
    const cards = nextState.tasks.map((t) => card(t)).join('\n');
    const empty = nextState.tasks.length === 0 ? '<div class="empty-state">No tasks</div>' : '';
    const showMore = nextState.hasMore
      ? `<div class="show-more" data-action="showAll" data-state-name="Next">Showing ${nextState.tasks.length} of ${nextCount} — Show all</div>`
      : '';
    nextHtml = `
        <div class="sub-zone" data-state-name="Next">
          <div class="sub-zone-header">
            <span class="sub-zone-title">Next</span>
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="count-badge">${nextCount}</span>
              <button class="add-btn" data-action="addTask" data-state-name="Next" title="Add task to Next">+</button>
            </div>
          </div>
          ${cards}${empty}${showMore}
        </div>`;
  }

  return `
      <div class="kanban-column" data-column-key="active">
        <div class="column-header" data-column-key="active" role="button" tabindex="0">
          <span class="column-title">Active</span>
          <div class="column-header-right">
            <span class="count-badge">${totalActive}</span>
            <span class="column-collapse-indicator" aria-expanded="true"><span class="column-collapse-chevron">▾</span><span class="column-collapse-label">Active <span class="column-collapse-count">(${totalActive})</span></span></span>
          </div>
        </div>
        <div class="kanban-column-body">
          ${inProgressHtml}
          ${nextHtml}
        </div>
      </div>
    `;
}

function completedColumn(
  showAllForState: ReadonlySet<string>,
  doneState?: StateViewData,
  rejectedState?: StateViewData,
): string {
  const doneCount = doneState?.totalCount ?? 0;
  const rejectedCount = rejectedState?.totalCount ?? 0;
  const totalCompleted = doneCount + rejectedCount;
  const isExpanded = COMPLETED_STATE_NAMES.some((name) => showAllForState.has(name));

  let innerContent: string;

  if (isExpanded) {
    let doneHtml = '';
    if (doneState) {
      const cards = doneState.tasks.map((t) => card(t)).join('\n');
      const empty = doneState.tasks.length === 0 ? '<div class="empty-state">No tasks</div>' : '';
      doneHtml = `
          <div class="sub-zone" data-state-name="Done">
            <div class="sub-zone-header">
              <span class="sub-zone-title">Done</span>
              <span class="count-badge">${doneCount}</span>
            </div>
            ${cards}${empty}
          </div>`;
    }

    let rejectedHtml = '';
    if (rejectedState) {
      const cards = rejectedState.tasks.map((t) => card(t)).join('\n');
      const empty =
        rejectedState.tasks.length === 0 ? '<div class="empty-state">No tasks</div>' : '';
      rejectedHtml = `
          <div class="sub-zone" data-state-name="Rejected">
            <div class="sub-zone-header">
              <span class="sub-zone-title">Rejected</span>
              <span class="count-badge">${rejectedCount}</span>
            </div>
            ${cards}${empty}
          </div>`;
    }

    innerContent = `${doneHtml}${rejectedHtml}`;
  } else {
    const showButton =
      totalCompleted > 0
        ? `<button class="show-collapsed-btn" data-action="showCompleted">Show ${totalCompleted} completed tasks</button>`
        : '';

    innerContent = `
        <div class="sub-zone" data-state-name="Done">
          <div class="sub-zone-header">
            <span class="sub-zone-title">Done</span>
            <span class="count-badge">${doneCount}</span>
          </div>
        </div>
        <div class="sub-zone" data-state-name="Rejected">
          <div class="sub-zone-header">
            <span class="sub-zone-title">Rejected</span>
            <span class="count-badge">${rejectedCount}</span>
          </div>
        </div>
        ${showButton}`;
  }

  return `
      <div class="kanban-column" data-column-key="completed">
        <div class="column-header" data-column-key="completed" role="button" tabindex="0">
          <span class="column-title">Completed</span>
          <div class="column-header-right">
            <span class="count-badge">${totalCompleted}</span>
            <span class="column-collapse-indicator" aria-expanded="true"><span class="column-collapse-chevron">▾</span><span class="column-collapse-label">Completed <span class="column-collapse-count">(${totalCompleted})</span></span></span>
          </div>
        </div>
        <div class="kanban-column-body">
          ${innerContent}
        </div>
      </div>
    `;
}

function card(task: TaskViewItem): string {
  const tags = task.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');

  const metaParts: string[] = [];
  if (task.repeats) {
    metaParts.push(
      `<span style="font-size:0.8em;color:var(--muted-fg);" title="Repeats (UTC)">&#128257; ${escapeHtml(task.repeats)}${task.due ? ' · <strong>due</strong>' : ''}</span>`,
    );
  }
  if (task.assignee) {
    metaParts.push(
      `<span style="font-size:0.8em;color:var(--muted-fg);">&#128100; ${escapeHtml(task.assignee)}</span>`,
    );
  }
  if (task.updatedAt) {
    metaParts.push(
      `<span style="font-size:0.8em;color:var(--muted-fg);">&#128339; ${escapeHtml(task.updatedAt)}</span>`,
    );
  }
  const metaHtml =
    metaParts.length > 0
      ? `<div style="display:flex;gap:6px;margin-top:3px;flex-wrap:wrap;">${metaParts.join('')}</div>`
      : '';

  return `
      <div class="kanban-card" draggable="true" data-task-id="${task.id}">
        <div class="card-top">
          <div class="priority-bar priority-${task.priority}"></div>
          <div style="flex:1; min-width:0;">
            <div class="task-header">
              <span class="task-id">${task.id}</span>
              <span class="task-title" data-action="open" data-task-id="${task.id}" style="cursor:pointer;">${escapeHtml(task.title)}</span>
            </div>
            ${tags ? `<div class="task-tags">${tags}</div>` : ''}
            ${metaHtml}
          </div>
          <button class="card-ai-btn" data-action="implementWithAi" data-task-id="${task.id}" title="Implement with AI">${SPARKLE_ICON}</button>
        </div>
      </div>
    `;
}
