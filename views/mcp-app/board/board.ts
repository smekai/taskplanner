import { App } from '@modelcontextprotocol/ext-apps';
import type { TaskViewData } from './boardHtml.js';
import { boardHtml, errorBanner, failedDrawer, loadingDrawer, taskDrawer } from './boardHtml.js';
import { collapsedAtFirst, onlyExisting, withToggled } from './collapsedStates.js';
import type { BoardView } from './viewOptions.js';
import {
  DEFAULT_VIEW,
  DUE_REFRESH_MS,
  hasSchedules,
  latestResponseGate,
  refreshArgs,
  showMore,
  showsEveryTask,
  viewFromToolInput,
} from './viewOptions.js';

interface ToolResult {
  content?: { type: string; text?: string | undefined }[] | undefined;
  isError?: boolean | undefined;
  structuredContent?: Record<string, unknown> | undefined;
}

interface DraggedCard {
  taskId: string;
  fromState: string;
}

const NARROW_LAYOUT_BREAKPOINT = 900;
const DRAG_TYPE = 'application/x-taskplanner';

const app = new App({ name: 'TaskPlanner Board', version: '1.0.0' });
const root = document.getElementById('root')!;
const drawer = document.getElementById('drawer') as HTMLDivElement;
const boardResponses = latestResponseGate();

let currentData: TaskViewData | null = null;
let workspaceRoot: string | undefined;
let view: BoardView = DEFAULT_VIEW;
let isNarrow = false;
let collapsed: Set<string> | null = null;
let isDragging = false;

function textOf({ content = [] }: ToolResult): string {
  return content.find(({ type }) => type === 'text')?.text ?? '';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function boardIn({ structuredContent }: ToolResult): TaskViewData | undefined {
  const board = structuredContent?.['board'];
  if (!board || typeof board !== 'object' || !('states' in board) || !Array.isArray(board.states)) {
    return undefined;
  }
  return { states: board.states };
}

function rememberWorkspaceRoot(value: unknown): void {
  if (typeof value === 'string' && value.trim()) workspaceRoot = value;
}

function elements(selector: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(selector)];
}

function renderError(message: string): void {
  root.dataset['state'] = 'error';
  root.innerHTML = errorBanner(message);
}

function renderBoard(data: TaskViewData): void {
  updateLayout();
  const names = data.states.map(({ name }) => name);
  collapsed = isNarrow && collapsed ? onlyExisting(collapsed, names) : collapsedAtFirst(names);
  currentData = data;
  root.dataset['state'] = 'ready';
  root.dataset['layout'] = isNarrow ? 'compact' : 'wide';
  const scrollLeft = root.querySelector('.board')?.scrollLeft ?? 0;
  root.innerHTML = boardHtml(data, { isNarrow, collapsed, showsEveryTask: showsEveryTask(view) });
  root.querySelector('.board')?.scrollTo({ left: scrollLeft });
  elements('.column-header[data-toggle-state]').forEach(wireToggle);
  elements('.card').forEach(wireCard);
  elements('.column:not(.collapsed)').forEach(wireDropTarget);
  elements('.show-more-btn').forEach(wireShowMore);
}

function updateLayout(): boolean {
  const wasNarrow = isNarrow;
  isNarrow = window.innerWidth <= NARROW_LAYOUT_BREAKPOINT;
  if (!isNarrow) collapsed = null;
  return isNarrow !== wasNarrow;
}

function wireToggle(toggle: HTMLElement): void {
  toggle.addEventListener('click', () => {
    collapsed = withToggled(collapsed ?? new Set(), toggle.dataset['toggleState'] ?? '');
    if (currentData) renderBoard(currentData);
  });
  toggle.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    toggle.click();
  });
}

function wireCard(card: HTMLElement): void {
  const { taskId = '', state: fromState = '' } = card.dataset;
  card.addEventListener('dragstart', ({ dataTransfer }) => {
    isDragging = true;
    card.classList.add('dragging');
    dataTransfer?.setData(DRAG_TYPE, JSON.stringify({ taskId, fromState } satisfies DraggedCard));
    if (dataTransfer) dataTransfer.effectAllowed = 'move';
  });
  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
    setTimeout(() => {
      isDragging = false;
    }, 0);
  });
  card.addEventListener('click', () => {
    if (!isDragging && taskId) void openDrawer(taskId);
  });
}

function wireDropTarget(column: HTMLElement): void {
  column.addEventListener('dragover', (event) => {
    event.preventDefault();
    column.classList.add('drop-target');
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  });
  column.addEventListener('dragleave', (event) => {
    if (!column.contains(event.relatedTarget as Node)) column.classList.remove('drop-target');
  });
  column.addEventListener('drop', (event) => {
    event.preventDefault();
    column.classList.remove('drop-target');
    const dragged = event.dataTransfer?.getData(DRAG_TYPE);
    const card = draggedCard(dragged);
    if (card) void dropCard(card, column.dataset['state'] ?? '');
  });
}

function wireShowMore(button: HTMLElement): void {
  button.addEventListener('click', () => {
    view = showMore(view, button.dataset['state'] ?? '');
    void refreshBoard();
  });
}

function draggedCard(text: string | undefined): DraggedCard | undefined {
  if (!text) return undefined;
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object') return undefined;
  if (!('taskId' in value) || !('fromState' in value)) return undefined;
  if (typeof value.taskId !== 'string' || typeof value.fromState !== 'string') return undefined;
  return { taskId: value.taskId, fromState: value.fromState };
}

async function dropCard({ taskId, fromState }: DraggedCard, targetState: string): Promise<void> {
  if (!taskId || !targetState || targetState === fromState) return;
  const refusal = await requestMove(taskId, targetState);
  await refreshBoard();
  if (refusal) root.insertAdjacentHTML('afterbegin', errorBanner(refusal, 'alert'));
}

async function requestMove(taskId: string, targetState: string): Promise<string | null> {
  try {
    const result = await app.callServerTool({
      name: 'taskplanner_move',
      arguments: workspaceRoot
        ? { ...{ task_id: taskId, target_state: targetState }, workspace_root: workspaceRoot }
        : { task_id: taskId, target_state: targetState },
    });
    return result.isError ? textOf(result) || `${taskId} was not moved.` : null;
  } catch (error) {
    return `${taskId} was not moved: ${messageOf(error)}`;
  }
}

async function refreshBoard(): Promise<void> {
  const ticket = boardResponses.begin();
  const show = await loadBoard();
  if (boardResponses.isCurrent(ticket)) show();
}

async function loadBoard(): Promise<() => void> {
  try {
    const result = await app.callServerTool({
      name: 'taskplanner_board_visual',
      arguments: refreshArgs(view, workspaceRoot),
    });
    return () => showBoardResult(result);
  } catch (error) {
    return () => renderError(`Could not load board: ${messageOf(error)}`);
  }
}

function showBoardResult(result: ToolResult): void {
  rememberWorkspaceRoot(result.structuredContent?.['workspaceRoot']);
  if (result.isError) {
    renderError(`Could not load board: ${textOf(result) || 'unknown error'}`);
    return;
  }
  const board = boardIn(result);
  if (board) renderBoard(board);
  else renderError('Board response had no board.');
}

async function openDrawer(taskId: string): Promise<void> {
  drawer.hidden = false;
  drawer.setAttribute('aria-hidden', 'false');
  drawer.innerHTML = loadingDrawer();
  drawer.querySelector('.drawer-close')?.addEventListener('click', closeDrawer);
  drawer.innerHTML = await loadDrawer(taskId);
  drawer.querySelector('.drawer-close')?.addEventListener('click', closeDrawer);
}

async function loadDrawer(taskId: string): Promise<string> {
  try {
    const result = await app.callServerTool({
      name: 'taskplanner_get',
      arguments: workspaceRoot
        ? { ...{ task_id: taskId }, workspace_root: workspaceRoot }
        : { task_id: taskId },
    });
    return taskDrawer(
      taskId,
      currentData?.states.flatMap(({ tasks }) => tasks).find(({ id }) => id === taskId),
      textOf(result),
    );
  } catch (error) {
    return failedDrawer(`Could not load task: ${messageOf(error)}`);
  }
}

function closeDrawer(): void {
  drawer.hidden = true;
  drawer.setAttribute('aria-hidden', 'true');
  drawer.innerHTML = '';
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !drawer.hidden) closeDrawer();
});

window.addEventListener('resize', () => {
  if (currentData && updateLayout()) renderBoard(currentData);
});

app.addEventListener('toolinput', (params) => {
  rememberWorkspaceRoot(params.arguments?.['workspace_root']);
  view = viewFromToolInput(params.arguments);
});

app.addEventListener('toolresult', (params) => {
  rememberWorkspaceRoot(params.structuredContent?.['workspaceRoot']);
  const board = boardIn(params as ToolResult);
  if (!board) {
    void refreshBoard();
    return;
  }
  boardResponses.begin();
  renderBoard(board);
});

setInterval(() => {
  if (currentData && hasSchedules(currentData)) void refreshBoard();
}, DUE_REFRESH_MS);

async function start(): Promise<void> {
  try {
    await app.connect();
    await refreshBoard();
  } catch (error) {
    renderError(`Failed to connect to host: ${messageOf(error)}`);
  }
}

void start();
