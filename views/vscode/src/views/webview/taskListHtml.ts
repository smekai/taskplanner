import * as vscode from 'vscode';
import taskListPage from 'page:taskList';
import welcomePage from 'page:welcome';
import { Task } from '../../../../../src/core/model/task.js';
import { TaskState } from '../../../../../src/core/model/state.js';
import { TaskListSortBy } from '../../../../../src/core/filter/taskFilter.js';
import {
  GROUP_BY_VALUES,
  GroupBy,
  GroupViewData,
  TaskFilter,
  TaskViewItem,
} from '../../../../../src/core/model/messages.js';
import { getWebviewHtml } from './webviewHelper.js';
import { SPARKLE_ICON, sortByMenuItems } from './sharedUi.js';
import { TaskListPageData } from './messages.js';
import { escapeAttr, escapeHtml } from './htmlEscape.js';

export interface TaskListPage {
  webview: vscode.Webview;
  groups: GroupViewData[];
  groupBy: GroupBy;
  states: TaskState[];
  configTags: string[];
  tasksByState: Map<string, Task[]>;
  filter: TaskFilter;
  sortBy: TaskListSortBy;
  toggledGroups: ReadonlySet<string>;
  parseWarningBanner: string;
}

const GROUP_BY_LABELS: Record<GroupBy, string> = {
  status: 'Status',
  assignee: 'Assignee',
  epic: 'Epic',
  date: 'Date',
  none: 'No grouping',
};

export function welcomeHtml(webview: vscode.Webview): string {
  const body = `
      <div class="welcome">
        <p>No TaskPlanner project found in this workspace.</p>
        <button class="welcome-btn" data-command="taskplanner.init">Initialize Project</button>
        <button class="welcome-btn" data-command="taskplanner.setup">Setup</button>
      </div>
    `;

  return getWebviewHtml(webview, { title: 'Tasks', page: welcomePage, body });
}

export function taskListHtml(page: TaskListPage): string {
  const {
    webview,
    groups,
    groupBy,
    states,
    configTags,
    tasksByState,
    filter,
    sortBy,
    parseWarningBanner,
  } = page;
  const availableTags = collectAvailableTags(configTags, tasksByState);
  const statusFilterItems = [
    { value: '', label: 'All statuses' },
    ...states.map((s) => ({ value: s.name, label: s.name })),
  ]
    .map((o) => {
      const isActive = o.value === '' ? !filter.status : filter.status === o.value;
      return `<div class="popup-item${isActive ? ' active' : ''}" data-action="setStatus" data-value="${escapeAttr(o.value)}">${escapeHtml(o.label)}</div>`;
    })
    .join('\n');

  const tagFilterItems = [
    { value: '', label: 'All tags' },
    ...availableTags.map((tag) => ({ value: tag, label: tag })),
  ]
    .map((o) => {
      const isActive = o.value === '' ? !filter.tag : filter.tag === o.value;
      return `<div class="popup-item${isActive ? ' active' : ''}" data-action="setTag" data-value="${escapeAttr(o.value)}">${escapeHtml(o.label)}</div>`;
    })
    .join('\n');

  const groupByItems = GROUP_BY_VALUES.map(
    (value) =>
      `<div class="popup-item${groupBy === value ? ' active' : ''}" data-action="setGroupBy" data-value="${value}">${GROUP_BY_LABELS[value]}</div>`,
  ).join('\n');

  const filterBar = `
      <div class="filter-bar">
        <div class="filter-search-row">
          <input type="text" id="queryFilter" placeholder="Search..."
            value="${escapeAttr(filter.query ?? '')}" />
        </div>
        <div class="filter-controls">
          <div class="icon-btn-wrap">
            <button class="icon-btn${groupBy !== 'status' ? ' icon-btn-active' : ''}" id="groupByBtn" title="Group by: ${escapeAttr(groupBy)}">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M1 3h14v1H1zm0 4h10v1H1zm0 4h14v1H1zm0-2h10v1H1z"/></svg>
            </button>
            <div class="popup-menu" id="groupByMenu">
              <div class="popup-label">Group by</div>
              ${groupByItems}
            </div>
          </div>
          <div class="icon-btn-wrap">
            <button class="icon-btn${sortBy !== 'priority' ? ' icon-btn-active' : ''}" id="sortByBtn" title="Sort by: ${escapeAttr(sortBy)}">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M3 1l3 4H4v6h2l-3 4-3-4h2V5H0l3-4zm6 1h7v2H9V2zm0 4h5v2H9V6zm0 4h3v2H9v-2z"/></svg>
            </button>
            <div class="popup-menu" id="sortByMenu">
              <div class="popup-label">Sort by</div>
              ${sortByMenuItems(sortBy)}
            </div>
          </div>
          <div class="icon-btn-wrap">
            <button class="icon-btn${filter.tag ? ' icon-btn-active' : ''}" id="tagBtn" title="Tag: ${escapeAttr(filter.tag ?? 'All tags')}">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2 2h5.5l1 1H14v8.5l-1 1H2V2zm1 1v7h7.8l.7-.7V4.5l-.7-.7H7.5L6.5 3H3zm2.5 2.5a1 1 0 100 2 1 1 0 000-2z"/></svg>
            </button>
            <div class="popup-menu" id="tagMenu">
              <div class="popup-label">Tag</div>
              ${tagFilterItems}
            </div>
          </div>
          <div class="icon-btn-wrap">
            <button class="icon-btn${filter.status ? ' icon-btn-active' : ''}" id="statusBtn" title="Status: ${escapeAttr(filter.status ?? 'All statuses')}">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2 2h12v1l-5 6v5l-2-1V9L2 3V2z"/></svg>
            </button>
            <div class="popup-menu" id="statusMenu">
              <div class="popup-label">Status</div>
              ${statusFilterItems}
            </div>
          </div>
        </div>
      </div>
    `;

  const sections = groups.map((g) => groupSection(g, page)).join('\n');

  const body = `
      ${filterBar}
      ${parseWarningBanner}
      <div id="taskSections">${sections}</div>
    `;

  const data: TaskListPageData = {
    view: { slot: 'list' },
    groupBy,
    sortBy,
    status: filter.status ?? '',
    tag: filter.tag ?? '',
  };
  return getWebviewHtml(webview, { title: 'Tasks', page: taskListPage, body, data });
}

function groupSection(
  group: GroupViewData,
  { groupBy, filter, toggledGroups }: TaskListPage,
): string {
  const userToggled = toggledGroups.has(group.label);
  const isHidden = !!group.collapsed !== userToggled && !filter.query;
  const chevronClass = isHidden ? 'group-chevron collapsed' : 'group-chevron';
  const tasksClass = isHidden ? 'group-tasks hidden' : 'group-tasks';
  const dndByStatus = groupBy === 'status';
  const stateAttr = dndByStatus ? ` data-state-name="${escapeAttr(group.label)}"` : '';

  const cards = group.tasks.map((t) => taskCard(t, dndByStatus)).join('\n');
  const showMore = group.hasMore
    ? `<div class="show-more" data-action="showAll" data-group-label="${escapeAttr(group.label)}">Showing ${group.tasks.length} of ${group.totalCount} — Show all</div>`
    : '';

  const empty =
    group.tasks.length === 0 && !filter.query ? '<div class="empty-state">No tasks</div>' : '';

  const headerDndClass = dndByStatus ? ' group-header-dnd' : '';
  const headerStateAttr = dndByStatus ? ` data-state-name="${escapeAttr(group.label)}"` : '';
  const headerCollapsedAttr = dndByStatus ? ` data-collapsed="${isHidden ? 'true' : 'false'}"` : '';

  return `
      <div class="group-section">
        <div class="group-header${headerDndClass}" data-action="toggleGroup" data-group-label="${escapeAttr(group.label)}"${headerStateAttr}${headerCollapsedAttr}>
          <span class="${chevronClass}">&#9660;</span>
          <h2>${escapeHtml(group.label)} <span class="count-badge">(${group.totalCount})</span></h2>
        </div>
        <div class="${tasksClass}"${stateAttr}>
          ${cards}
          ${empty}
          ${showMore}
        </div>
      </div>
    `;
}

function taskCard(task: TaskViewItem, draggable: boolean): string {
  const tags = task.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');

  const metaParts: string[] = [];
  if (task.repeats) {
    metaParts.push(
      `<span class="task-meta-item" title="Repeats (UTC)">&#128257; ${escapeHtml(task.repeats)}${task.due ? ' · <strong>due</strong>' : ''}</span>`,
    );
  }
  if (task.assignee) {
    metaParts.push(`<span class="task-meta-item">&#128100; ${escapeHtml(task.assignee)}</span>`);
  }
  if (task.updatedAt) {
    metaParts.push(`<span class="task-meta-item">&#128339; ${escapeHtml(task.updatedAt)}</span>`);
  }
  const metaHtml = metaParts.length > 0 ? `<div class="task-meta">${metaParts.join('')}</div>` : '';

  const dragAttr = draggable ? ' draggable="true"' : '';
  return `
      <div class="task-card" data-action="viewTask" data-task-id="${task.id}"${dragAttr}>
        <div class="priority-bar priority-${task.priority}"></div>
        <div class="task-content">
          <div class="task-header">
            <span class="task-id">${task.id}</span>
            <span class="task-title">${escapeHtml(task.title)}</span>
          </div>
          ${tags ? `<div class="task-tags">${tags}</div>` : ''}
          ${metaHtml}
        </div>
        <button type="button" class="card-ai-btn" draggable="false" data-action="implementWithAi" data-task-id="${task.id}" title="Implement with AI">${SPARKLE_ICON}</button>
      </div>
    `;
}

function collectAvailableTags(configTags: string[], tasksByState: Map<string, Task[]>): string[] {
  const tags = new Set<string>(configTags);
  for (const tasks of tasksByState.values()) {
    for (const task of tasks) {
      for (const tag of task.tags) {
        tags.add(tag);
      }
    }
  }
  return [...tags].sort((a, b) => a.localeCompare(b));
}
