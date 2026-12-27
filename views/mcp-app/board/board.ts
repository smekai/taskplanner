import { App } from '@modelcontextprotocol/ext-apps';
import {
  BoardView,
  DEFAULT_VIEW,
  DUE_REFRESH_MS,
  hasSchedules,
  latestResponseGate,
  refreshArgs,
  showMore,
  showsEveryTask,
  viewFromToolInput,
} from './viewOptions.js';

interface TaskViewItem {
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

interface StateViewData {
  name: string;
  tasks: TaskViewItem[];
  totalCount: number;
  hasMore: boolean;
}

interface TaskViewData {
  states: StateViewData[];
}

interface ToolTextResult {
  content?: { type: string; text?: string }[];
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
}

const app = new App({ name: 'TaskPlanner Board', version: '1.0.0' });

const root = document.getElementById('root')!;
const drawer = document.getElementById('drawer') as HTMLDivElement;
const NARROW_LAYOUT_BREAKPOINT = 900;
const DEFAULT_EXPANDED_NARROW_STATES = new Set(['Next', 'In Progress']);

let currentData: TaskViewData | null = null;
let workspaceRoot: string | undefined;
let view: BoardView = DEFAULT_VIEW;
const boardResponses = latestResponseGate();
let isNarrowLayout = false;
let compactStateInitialized = false;
let collapsedStates = new Set<string>();

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractText(result: ToolTextResult | undefined): string {
  if (!result?.content) return '';
  const block = result.content.find((c) => c.type === 'text');
  return block?.text ?? '';
}

function captureWorkspaceRoot(value: unknown): void {
  if (typeof value === 'string' && value.trim()) {
    workspaceRoot = value;
  }
}

function withWorkspaceRoot(args: Record<string, unknown>): Record<string, unknown> {
  return workspaceRoot ? { ...args, workspace_root: workspaceRoot } : args;
}

function renderError(msg: string): void {
  root.dataset.state = 'error';
  root.innerHTML = `<div class="error-banner">${escapeHtml(msg)}</div>`;
}

function priorityClass(p: string): string {
  const v = (p || '').toLowerCase();
  return ['p0', 'p1', 'p2', 'p3', 'p4'].includes(v) ? v : 'p4';
}

function scheduleBadge(repeats: string, due: boolean): string {
  const title = `Repeats ${repeats} (UTC)`;
  return due
    ? `<span class="schedule due" title="${escapeHtml(title)}">due</span>`
    : `<span class="schedule" title="${escapeHtml(title)}">🔁 ${escapeHtml(repeats)}</span>`;
}

function renderCard(task: TaskViewItem, stateName: string): string {
  const tags = task.tags
    .slice(0, 4)
    .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
    .join('');
  const assignee = task.assignee
    ? `<span class="assignee">@${escapeHtml(task.assignee)}</span>`
    : '';
  const schedule = task.repeats ? scheduleBadge(task.repeats, task.due === true) : '';
  return `
    <div class="card" draggable="true"
         data-task-id="${escapeHtml(task.id)}"
         data-state="${escapeHtml(stateName)}">
      <div class="card-title">${escapeHtml(task.title)}</div>
      <div class="card-meta">
        <span class="card-id">${escapeHtml(task.id)}</span>
        <span class="priority ${priorityClass(task.priority)}">${escapeHtml(task.priority)}</span>
        ${schedule}
        ${assignee}
        ${tags}
      </div>
    </div>`;
}

function renderColumn(state: StateViewData): string {
  const isCollapsed = isNarrowLayout && collapsedStates.has(state.name);
  const cards =
    state.tasks.length === 0
      ? '<div class="empty">No tasks</div>'
      : state.tasks.map((t) => renderCard(t, state.name)).join('');
  const hiddenCount = Math.max(0, state.totalCount - state.tasks.length);
  const more =
    hiddenCount > 0 && !showsEveryTask(view)
      ? `<button class="more-pill show-more-btn" type="button" data-state="${escapeHtml(state.name)}">Show ${hiddenCount} more</button>`
      : '';
  const body = isCollapsed ? '' : `${cards}${more}`;
  const compactClass = isNarrowLayout ? ' compact' : '';
  const collapsedClass = isCollapsed ? ' collapsed' : '';
  const headerClass = isNarrowLayout ? 'column-header compact-toggle' : 'column-header';
  const headerAttrs = isNarrowLayout
    ? ` data-toggle-state="${escapeHtml(state.name)}" role="button" tabindex="0" aria-expanded="${String(!isCollapsed)}"`
    : '';
  const headerInner = isNarrowLayout
    ? `<span class="column-toggle-chevron${isCollapsed ? ' collapsed' : ''}">▾</span><span class="column-toggle-label">${escapeHtml(state.name)} <span class="column-toggle-count">(${state.totalCount})</span></span>`
    : `<span class="column-title">${escapeHtml(state.name)}</span>
        <div class="column-header-right">
          <span class="column-count">${state.totalCount}</span>
        </div>`;
  return `
    <div class="column${compactClass}${collapsedClass}" data-state="${escapeHtml(state.name)}">
      <div class="${headerClass}"${headerAttrs}>
        ${headerInner}
      </div>
      ${body}
    </div>`;
}

function renderBoard(data: TaskViewData): void {
  ensureLayoutState(data);
  currentData = data;
  root.dataset.state = 'ready';
  root.dataset.layout = isNarrowLayout ? 'compact' : 'wide';
  const columns = data.states.map(renderColumn).join('');
  const scrollLeft = root.querySelector('.board')?.scrollLeft ?? 0;
  root.innerHTML = `<div class="board">${columns}</div>`;
  const board = root.querySelector('.board');
  if (board) board.scrollLeft = scrollLeft;
  wireColumnToggles();
  wireDragAndDrop();
  wireCardClicks();
  wireShowMore();
}

function updateLayoutMode(): boolean {
  const nextIsNarrow = window.innerWidth <= NARROW_LAYOUT_BREAKPOINT;
  if (nextIsNarrow === isNarrowLayout) return false;
  isNarrowLayout = nextIsNarrow;
  if (!isNarrowLayout) {
    collapsedStates.clear();
    compactStateInitialized = false;
  }
  return true;
}

function ensureLayoutState(data: TaskViewData): void {
  updateLayoutMode();
  if (!isNarrowLayout) return;

  if (!compactStateInitialized) {
    const nextCollapsed = new Set<string>();
    for (const state of data.states) {
      if (!DEFAULT_EXPANDED_NARROW_STATES.has(state.name)) {
        nextCollapsed.add(state.name);
      }
    }
    collapsedStates = nextCollapsed;
    compactStateInitialized = true;
    return;
  }

  const names = new Set(data.states.map((state) => state.name));
  collapsedStates = new Set(Array.from(collapsedStates).filter((name) => names.has(name)));
}

function wireDragAndDrop(): void {
  const cards = root.querySelectorAll<HTMLElement>('.card');
  cards.forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      card.classList.add('dragging');
      const taskId = card.dataset.taskId ?? '';
      const fromState = card.dataset.state ?? '';
      e.dataTransfer?.setData('application/x-taskplanner', JSON.stringify({ taskId, fromState }));
      e.dataTransfer!.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
  });

  const columns = root.querySelectorAll<HTMLElement>('.column:not(.collapsed)');
  columns.forEach((col) => {
    col.addEventListener('dragover', (e) => {
      e.preventDefault();
      col.classList.add('drop-target');
      e.dataTransfer!.dropEffect = 'move';
    });
    col.addEventListener('dragleave', (e) => {
      if (!col.contains(e.relatedTarget as Node)) {
        col.classList.remove('drop-target');
      }
    });
    col.addEventListener('drop', async (e) => {
      e.preventDefault();
      col.classList.remove('drop-target');
      const raw = e.dataTransfer?.getData('application/x-taskplanner');
      if (!raw) return;
      const { taskId, fromState } = JSON.parse(raw) as { taskId: string; fromState: string };
      const targetState = col.dataset.state ?? '';
      if (!taskId || !targetState || targetState === fromState) return;
      await moveTask(taskId, targetState);
    });
  });
}

function wireColumnToggles(): void {
  const toggles = root.querySelectorAll<HTMLElement>('.column-header[data-toggle-state]');
  toggles.forEach((toggle) => {
    toggle.addEventListener('click', () => {
      const stateName = toggle.dataset.toggleState ?? '';
      if (!stateName) return;
      if (collapsedStates.has(stateName)) {
        collapsedStates.delete(stateName);
      } else {
        collapsedStates.add(stateName);
      }
      if (currentData) renderBoard(currentData);
    });
    toggle.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      toggle.click();
    });
  });
}

function wireCardClicks(): void {
  const cards = root.querySelectorAll<HTMLElement>('.card');
  cards.forEach((card) => {
    let didDrag = false;
    card.addEventListener('dragstart', () => {
      didDrag = true;
    });
    card.addEventListener('dragend', () => {
      setTimeout(() => {
        didDrag = false;
      }, 0);
    });
    card.addEventListener('click', () => {
      if (didDrag) return;
      const id = card.dataset.taskId;
      if (id) openDrawer(id);
    });
  });
}

async function moveTask(taskId: string, targetState: string): Promise<void> {
  const refusal = await requestMove(taskId, targetState);
  await refreshBoard();
  if (refusal) {
    const banner = `<div class="error-banner" role="alert">${escapeHtml(refusal)}</div>`;
    root.insertAdjacentHTML('afterbegin', banner);
  }
}

async function requestMove(taskId: string, targetState: string): Promise<string | null> {
  try {
    const result = await app.callServerTool({
      name: 'taskplanner_move',
      arguments: withWorkspaceRoot({ task_id: taskId, target_state: targetState }),
    });
    return result.isError ? extractText(result) || `${taskId} was not moved.` : null;
  } catch (err) {
    return `${taskId} was not moved: ${(err as Error).message ?? String(err)}`;
  }
}

async function refreshBoard(): Promise<void> {
  const ticket = boardResponses.begin();
  try {
    const result = await app.callServerTool({
      name: 'taskplanner_board_visual',
      arguments: refreshArgs(view, workspaceRoot),
    });
    if (!boardResponses.isCurrent(ticket)) return;
    captureWorkspaceRoot(result.structuredContent?.workspaceRoot);
    if (result.isError) {
      renderError(`Could not load board: ${extractText(result) || 'unknown error'}`);
      return;
    }
    const board = result.structuredContent?.board as TaskViewData | undefined;
    if (!board) {
      renderError('Board response had no board.');
      return;
    }
    renderBoard(board);
  } catch (err) {
    if (!boardResponses.isCurrent(ticket)) return;
    renderError(`Could not load board: ${(err as Error).message ?? String(err)}`);
  }
}

function wireShowMore(): void {
  const buttons = root.querySelectorAll<HTMLButtonElement>('.show-more-btn');
  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      view = showMore(view, button.dataset.state ?? '');
      void refreshBoard();
    });
  });
}

async function openDrawer(taskId: string): Promise<void> {
  drawer.hidden = false;
  drawer.setAttribute('aria-hidden', 'false');
  drawer.innerHTML = `<button class="drawer-close" aria-label="Close">&times;</button><div class="status-banner">Loading…</div>`;
  drawer.querySelector('.drawer-close')?.addEventListener('click', closeDrawer);
  try {
    const result = await app.callServerTool({
      name: 'taskplanner_get',
      arguments: withWorkspaceRoot({ task_id: taskId }),
    });
    const text = extractText(result);
    const task = findTaskInCurrent(taskId);
    const title = escapeHtml(task?.title ?? taskId);
    const priority = escapeHtml(task?.priority ?? '');
    const assignee = task?.assignee
      ? `<span class="assignee">@${escapeHtml(task.assignee)}</span>`
      : '';
    const tags = (task?.tags ?? [])
      .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
      .join('');
    drawer.innerHTML = `
      <button class="drawer-close" aria-label="Close">&times;</button>
      <h2 class="drawer-title">${title}</h2>
      <div class="drawer-meta">
        <span class="card-id">${escapeHtml(taskId)}</span>
        ${priority ? `<span class="priority ${priorityClass(priority)}">${priority}</span>` : ''}
        ${assignee}
        ${tags}
      </div>
      <div class="drawer-section-title">Details</div>
      <div class="drawer-body">${escapeHtml(text || '(no details)')}</div>`;
    drawer.querySelector('.drawer-close')?.addEventListener('click', closeDrawer);
  } catch (err) {
    drawer.innerHTML = `
      <button class="drawer-close" aria-label="Close">&times;</button>
      <div class="error-banner">Could not load task: ${escapeHtml((err as Error).message ?? String(err))}</div>`;
    drawer.querySelector('.drawer-close')?.addEventListener('click', closeDrawer);
  }
}

function closeDrawer(): void {
  drawer.hidden = true;
  drawer.setAttribute('aria-hidden', 'true');
  drawer.innerHTML = '';
}

function findTaskInCurrent(taskId: string): TaskViewItem | undefined {
  if (!currentData) return undefined;
  for (const state of currentData.states) {
    const t = state.tasks.find((task) => task.id === taskId);
    if (t) return t;
  }
  return undefined;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !drawer.hidden) closeDrawer();
});

window.addEventListener('resize', () => {
  if (!currentData) return;
  if (updateLayoutMode()) {
    renderBoard(currentData);
  }
});

app.addEventListener('toolinput', (params) => {
  captureWorkspaceRoot(params.arguments?.workspace_root);
  view = viewFromToolInput(params.arguments);
});

app.addEventListener('toolresult', (params) => {
  captureWorkspaceRoot(params.structuredContent?.workspaceRoot);
  const board = params.structuredContent?.board as TaskViewData | undefined;
  if (board) {
    boardResponses.begin();
    renderBoard(board);
    return;
  }
  void refreshBoard();
});

setInterval(() => {
  if (currentData && hasSchedules(currentData)) void refreshBoard();
}, DUE_REFRESH_MS);

void (async () => {
  try {
    await app.connect();
    await refreshBoard();
  } catch (err) {
    renderError(`Failed to connect to host: ${(err as Error).message ?? String(err)}`);
  }
})();
