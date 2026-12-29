import * as vscode from 'vscode';
import taskListPage from 'page:taskList';
import { TaskListSortBy } from '../../../../../src/core/filter/taskFilter.js';
import {
  GROUP_BY_VALUES,
  GroupBy,
  GroupViewData,
  TaskFilter,
  TaskViewItem,
} from '../../../../../src/core/model/messages.js';
import { TaskState } from '../../../../../src/core/model/state.js';
import { Task } from '../../../../../src/core/model/task.js';
import { escapeAttr, escapeHtml } from './htmlEscape.js';
import { TaskListPageData } from './messages.js';
import { popupMenu, sortMenu } from './popupMenu.js';
import { NO_TASKS, SPARKLE_ICON, metaItems, tagList } from './taskCard.js';
import { getWebviewHtml } from './webviewHelper.js';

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

const GROUP_ICON = 'M1 3h14v1H1zm0 4h10v1H1zm0 4h14v1H1zm0-2h10v1H1z';
const TAG_ICON =
  'M2 2h5.5l1 1H14v8.5l-1 1H2V2zm1 1v7h7.8l.7-.7V4.5l-.7-.7H7.5L6.5 3H3zm2.5 2.5a1 1 0 100 2 1 1 0 000-2z';
const STATUS_ICON = 'M2 2h12v1l-5 6v5l-2-1V9L2 3V2z';

export function taskListHtml(page: TaskListPage): string {
  const { webview, groups, groupBy, filter, sortBy } = page;
  const body = `
      ${filterBar(page)}
      ${page.parseWarningBanner}
      <div id="taskSections">${groups.map((group) => groupSection(group, page)).join('\n')}</div>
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

function filterBar(page: TaskListPage): string {
  return `
      <div class="filter-bar">
        <div class="filter-search-row">
          <input type="text" id="queryFilter" placeholder="Search..."
            value="${escapeAttr(page.filter.query ?? '')}" />
        </div>
        <div class="filter-controls">
          ${groupMenu(page.groupBy)}
          ${sortMenu(page.sortBy)}
          ${tagMenu(page)}
          ${statusMenu(page)}
        </div>
      </div>
    `;
}

function groupMenu(groupBy: GroupBy): string {
  return popupMenu({
    id: 'groupBy',
    label: 'Group by',
    tooltip: groupBy,
    iconPath: GROUP_ICON,
    action: 'setGroupBy',
    items: GROUP_BY_VALUES.map((value) => ({ value, label: GROUP_BY_LABELS[value] })),
    selected: groupBy,
    isHighlighted: groupBy !== 'status',
  });
}

function tagMenu({ filter: { tag = '' }, configTags, tasksByState }: TaskListPage): string {
  return popupMenu({
    id: 'tag',
    label: 'Tag',
    tooltip: tag || 'All tags',
    iconPath: TAG_ICON,
    action: 'setTag',
    items: withAll('All tags', availableTags(configTags, tasksByState)),
    selected: tag,
    isHighlighted: tag !== '',
  });
}

function statusMenu({ filter: { status = '' }, states }: TaskListPage): string {
  return popupMenu({
    id: 'status',
    label: 'Status',
    tooltip: status || 'All statuses',
    iconPath: STATUS_ICON,
    action: 'setStatus',
    items: withAll(
      'All statuses',
      states.map(({ name }) => name),
    ),
    selected: status,
    isHighlighted: status !== '',
  });
}

function withAll(allLabel: string, values: string[]) {
  return [{ value: '', label: allLabel }, ...values.map((value) => ({ value, label: value }))];
}

function availableTags(configTags: string[], tasksByState: Map<string, Task[]>): string[] {
  const used = [...tasksByState.values()].flat().flatMap(({ tags }) => tags);
  return [...new Set([...configTags, ...used])].sort((a, b) => a.localeCompare(b));
}

function groupSection(
  group: GroupViewData,
  { groupBy, filter, toggledGroups }: TaskListPage,
): string {
  const { label, tasks, totalCount } = group;
  const isHidden = !filter.query && Boolean(group.collapsed) !== toggledGroups.has(label);
  const isDropZone = groupBy === 'status';
  const stateAttr = isDropZone ? ` data-state-name="${escapeAttr(label)}"` : '';
  const cards = tasks.map((task) => taskCard(task, isDropZone)).join('\n');
  return `
      <div class="group-section">
        <div class="group-header${isDropZone ? ' group-header-dnd' : ''}" data-action="toggleGroup" data-group-label="${escapeAttr(label)}"${stateAttr}${isDropZone ? ` data-collapsed="${isHidden}"` : ''}>
          <span class="group-chevron${isHidden ? ' collapsed' : ''}">&#9660;</span>
          <h2>${escapeHtml(label)} <span class="count-badge">(${totalCount})</span></h2>
        </div>
        <div class="group-tasks${isHidden ? ' hidden' : ''}"${stateAttr}>
          ${cards || (filter.query ? '' : NO_TASKS)}
          ${showMore(group)}
        </div>
      </div>
    `;
}

function showMore({ label, tasks, totalCount, hasMore }: GroupViewData): string {
  if (!hasMore) return '';
  return `<div class="show-more" data-action="showAll" data-group-label="${escapeAttr(label)}">Showing ${tasks.length} of ${totalCount} — Show all</div>`;
}

function taskCard(task: TaskViewItem, isDraggable: boolean): string {
  const meta = metaItems(task)
    .map(
      ({ html, title }) =>
        `<span class="task-meta-item"${title ? ` title="${title}"` : ''}>${html}</span>`,
    )
    .join('');
  return `
      <div class="task-card" data-action="viewTask" data-task-id="${task.id}"${isDraggable ? ' draggable="true"' : ''}>
        <div class="priority-bar priority-${task.priority}"></div>
        <div class="task-content">
          <div class="task-header">
            <span class="task-id">${task.id}</span>
            <span class="task-title">${escapeHtml(task.title)}</span>
          </div>
          ${tagList(task)}
          ${meta ? `<div class="task-meta">${meta}</div>` : ''}
        </div>
        <button type="button" class="card-ai-btn" draggable="false" data-action="implementWithAi" data-task-id="${task.id}" title="Implement with AI">${SPARKLE_ICON}</button>
      </div>
    `;
}
