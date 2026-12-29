export interface TaskViewItem {
  id: string;
  title: string;
  priority: string;
  tags: string[];
  assignee?: string;
  updatedAt?: string;
  repeats?: string;
  due?: boolean;
  description: string;
}

export interface StateViewData {
  name: string;
  tasks: TaskViewItem[];
  totalCount: number;
  hasMore: boolean;
}

export interface TaskViewData {
  states: StateViewData[];
}

export interface BoardLayout {
  isNarrow: boolean;
  collapsed: ReadonlySet<string>;
  showsEveryTask: boolean;
}

const PRIORITIES = ['p0', 'p1', 'p2', 'p3', 'p4'];
const LOWEST_PRIORITY = 'p4';
const MAX_CARD_TAGS = 4;
const CLOSE_BUTTON = '<button class="drawer-close" aria-label="Close">&times;</button>';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function errorBanner(message: string, role = ''): string {
  return `<div class="error-banner"${role ? ` role="${role}"` : ''}>${escapeHtml(message)}</div>`;
}

function scheduleBadge({ repeats, due }: TaskViewItem): string {
  if (!repeats) return '';
  const title = escapeHtml(`Repeats ${repeats} (UTC)`);
  return due
    ? `<span class="schedule due" title="${title}">due</span>`
    : `<span class="schedule" title="${title}">🔁 ${escapeHtml(repeats)}</span>`;
}

function card(task: TaskViewItem, stateName: string): string {
  return `
    <div class="card" draggable="true"
         data-task-id="${escapeHtml(task.id)}"
         data-state="${escapeHtml(stateName)}">
      <div class="card-title">${escapeHtml(task.title)}</div>
      <div class="card-meta">
        ${`<span class="card-id">${escapeHtml(task.id)}</span>`}
        ${`<span class="priority ${PRIORITIES.find((name) => name === task.priority.toLowerCase()) ?? LOWEST_PRIORITY}">${escapeHtml(task.priority)}</span>`}
        ${scheduleBadge(task)}
        ${task.assignee ? `<span class="assignee">@${escapeHtml(task.assignee)}</span>` : ''}
        ${task.tags
          .slice(0, MAX_CARD_TAGS)
          .map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`)
          .join('')}
      </div>
    </div>`;
}

function columnBody({ name, tasks, totalCount }: StateViewData, layout: BoardLayout): string {
  const cards = tasks.map((task) => card(task, name)).join('');
  const hiddenCount = layout.showsEveryTask ? 0 : totalCount - tasks.length;
  const more =
    hiddenCount > 0
      ? `<button class="more-pill show-more-btn" type="button" data-state="${escapeHtml(name)}">Show ${hiddenCount} more</button>`
      : '';
  return `${cards || '<div class="empty">No tasks</div>'}${more}`;
}

function wideHeader({ name, totalCount }: StateViewData): string {
  return `
      <div class="column-header">
        <span class="column-title">${escapeHtml(name)}</span>
        <div class="column-header-right">
          <span class="column-count">${totalCount}</span>
        </div>
      </div>`;
}

function compactHeader({ name, totalCount }: StateViewData, isCollapsed: boolean): string {
  return `
      <div class="column-header compact-toggle" data-toggle-state="${escapeHtml(name)}" role="button" tabindex="0" aria-expanded="${!isCollapsed}">
        <span class="column-toggle-chevron${isCollapsed ? ' collapsed' : ''}">▾</span><span class="column-toggle-label">${escapeHtml(name)} <span class="column-toggle-count">(${totalCount})</span></span>
      </div>`;
}

function column(state: StateViewData, layout: BoardLayout): string {
  const isCollapsed = layout.isNarrow && layout.collapsed.has(state.name);
  const compactClass = layout.isNarrow ? ' compact' : '';
  return `
    <div class="column${compactClass}${isCollapsed ? ' collapsed' : ''}" data-state="${escapeHtml(state.name)}">
      ${layout.isNarrow ? compactHeader(state, isCollapsed) : wideHeader(state)}
      ${isCollapsed ? '' : columnBody(state, layout)}
    </div>`;
}

export function boardHtml({ states }: TaskViewData, layout: BoardLayout): string {
  return `<div class="board">${states.map((state) => column(state, layout)).join('')}</div>`;
}

export function loadingDrawer(): string {
  return `${CLOSE_BUTTON}<div class="status-banner">Loading…</div>`;
}

export function failedDrawer(message: string): string {
  return `${CLOSE_BUTTON}${errorBanner(message)}`;
}

function drawerMeta(taskId: string, task: TaskViewItem | undefined): string {
  const badges = [`<span class="card-id">${escapeHtml(taskId)}</span>`];
  if (task?.priority) {
    const known =
      PRIORITIES.find((name) => name === task.priority.toLowerCase()) ?? LOWEST_PRIORITY;
    badges.push(`<span class="priority ${known}">${escapeHtml(task.priority)}</span>`);
  }
  if (task?.assignee) badges.push(`<span class="assignee">@${escapeHtml(task.assignee)}</span>`);
  for (const tag of task?.tags ?? []) badges.push(`<span class="tag">${escapeHtml(tag)}</span>`);
  return badges.join('');
}

export function taskDrawer(taskId: string, task: TaskViewItem | undefined, text: string): string {
  return `
      ${CLOSE_BUTTON}
      <h2 class="drawer-title">${escapeHtml(task?.title ?? taskId)}</h2>
      <div class="drawer-meta">
        ${drawerMeta(taskId, task)}
      </div>
      <div class="drawer-section-title">Details</div>
      <div class="drawer-body">${escapeHtml(text || '(no details)')}</div>`;
}
