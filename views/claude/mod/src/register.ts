import type {
  AbovePromptRenderProps,
  CommandRunResult,
  ElementNode,
  Engine,
  Next,
  On,
  PaneCloseEvent,
  PaneRenderProps,
  RenderEvent,
  Timer,
  ToolCallEvent,
  UiInputEvent,
  UiInputResult,
  UiPressEvent,
  UiPressResult,
  UiSelectEvent,
  UiSelectResult,
} from './modApi.js';
import {
  BOARD_FILE_PATTERN,
  BoardFileStat,
  BoardSnapshot,
  PressAction,
  TaskDetail,
  TaskDraft,
  ancestorDirs,
  boardDigestText,
  boardDueCount,
  boardSignature,
  createdTaskId,
  editPrompt,
  errorMessage,
  isCompletedState,
  isOwnPlugin,
  joinPath,
  NEW_PRIORITY_KEY,
  NEW_STATE_KEY,
  NEW_TITLE_KEY,
  pickTab,
  pressAction,
  resultText,
  SETUP_BAND_TOOL,
  SETUP_PROMPT,
  setUpBandToolText,
  setUpDismissedKey,
  shouldRefreshAfterTool,
  startDraft,
  startPrompt,
  supportsTextScale,
} from './boardModel.js';
import {
  IndexedTask,
  buildBoard,
  findTask,
  focusTask,
  readConfigStates,
  taskDetailOf,
} from './boardReader.js';
import { RUN_LOG_FILE } from '../../../../src/core/parser/runLog.js';
import { scheduleFiredSince } from '../../../../src/core/util/cron.js';
import { PaneModel, renderBand, renderDueBand, renderPane, renderSetUpBand } from './paneView.js';
import type { TaskState } from '../../../../src/core/model/state.js';

interface BoardInput {
  states: TaskState[];
  texts: Map<string, string>;
  root: string;
}

const PANE_ID = 'taskplanner';
const PANE_TITLE = 'TaskPlanner';
const SERVER_KEY = 'taskplanner';
const POLL_INTERVAL_MS = 5000;
const SCHEDULE_CHECK_INTERVAL_MS = 60_000;
const MISSING_BOARD_TEXT = 'No .tasks/ board in this folder or above it.';

interface TaskRef {
  id: string;
  state: string;
}

let serverName: string | null = null;
let boardRoot: string | null = null;
let boardSearchFrom: string | null = null;
let board: BoardSnapshot | null = null;
let taskIndex = new Map<string, IndexedTask[]>();
let focusCandidates: IndexedTask[] = [];
let issueCount = 0;
let activeTab: string | null = null;
let detail: TaskDetail | null = null;
let pendingDetail: TaskRef | null = null;
let errorText: string | null = null;
let isLoading = false;
let isMissingBoard = false;
let setUpFolder: string | null = null;
let isSetUpDismissed = false;
let isConfirmingSetUpDismiss = false;
let setUpBandTool: string | null = null;
let setUpFailure: string | null = null;
let lastSignature: string | null = null;
let lastInput: BoardInput | null = null;
let builtAt = new Date(0);
let pollTimer: Timer | null = null;
let scheduleTimer: Timer | null = null;
let refreshRun: Promise<void> | null = null;
let needsRefresh = false;
let hasTextScale = false;
let draft: TaskDraft | null = null;
let notice: string | null = null;
const expandedStates = new Set<string>();

async function connectServer($: Engine): Promise<string> {
  if (serverName) return serverName;
  const connection = await $.mcp.connect(SERVER_KEY);
  if (!connection.isConnected) throw new Error(connection.message);
  serverName = connection.server;
  return connection.server;
}

async function hasBoardAt($: Engine, dir: string): Promise<boolean> {
  return $.fs.exists(joinPath(dir, '.tasks', 'config.json'));
}

async function findBoardRoot($: Engine, starts: readonly string[]): Promise<string | null> {
  for (const start of starts) {
    for (const dir of ancestorDirs(start)) {
      if (await hasBoardAt($, dir)) return dir;
    }
  }
  return null;
}

async function locateBoard($: Engine): Promise<string | null> {
  const starts = [await $.session.cwd(), await $.session.root()];
  const searchFrom = starts.join('|');
  if (searchFrom === boardSearchFrom && boardRoot && (await hasBoardAt($, boardRoot))) {
    return boardRoot;
  }
  boardSearchFrom = searchFrom;
  const found = await findBoardRoot($, starts);
  if (found !== boardRoot) {
    forgetBoard();
    expandedStates.clear();
  }
  boardRoot = found;
  return found;
}

async function serverAndRoot($: Engine): Promise<{ server: string; workspace_root: string }> {
  const server = await connectServer($);
  const workspace_root = board?.workspaceRoot ?? boardRoot ?? (await $.session.root());
  return { server, workspace_root };
}

async function readTextOrEmpty($: Engine, path: string): Promise<string> {
  try {
    return await $.fs.read(path);
  } catch {
    return '';
  }
}

async function readSignature($: Engine, tasksDir: string): Promise<string> {
  const entries = await $.fs.list(tasksDir);
  const files: BoardFileStat[] = [];
  for (const entry of entries) {
    if (entry.kind !== 'file' || !BOARD_FILE_PATTERN.test(entry.name)) continue;
    const stat = await $.fs.stat(joinPath(tasksDir, entry.name));
    files.push({ name: entry.name, size: stat.size, mtimeMs: stat.mtimeMs });
  }
  const runLogPath = joinPath(tasksDir, RUN_LOG_FILE);
  if (await $.fs.exists(runLogPath)) {
    const stat = await $.fs.stat(runLogPath);
    files.push({ name: RUN_LOG_FILE, size: stat.size, mtimeMs: stat.mtimeMs });
  }
  return boardSignature(files);
}

function forgetBoard(): void {
  board = null;
  taskIndex = new Map();
  focusCandidates = [];
  issueCount = 0;
  detail = null;
  pendingDetail = null;
  lastSignature = null;
  lastInput = null;
}

function detailFor(id: string, state?: string): TaskDetail | null {
  const indexed = findTask(taskIndex, id, state);
  return indexed ? taskDetailOf(indexed) : null;
}

function reopenDetail(): void {
  if (pendingDetail) {
    const created = detailFor(pendingDetail.id, pendingDetail.state);
    if (created) {
      detail = created;
      pendingDetail = null;
    }
  } else if (detail) {
    detail = detailFor(detail.id, detail.state);
  }
}

async function isSetUpDismissedAt($: Engine, folder: string): Promise<boolean> {
  try {
    return (await $.store.get(setUpDismissedKey(folder))) === true;
  } catch {
    return false;
  }
}

async function markMissingBoard($: Engine): Promise<void> {
  const folder = await $.session.root();
  if (folder !== setUpFolder) {
    isSetUpDismissed = await isSetUpDismissedAt($, folder);
    isConfirmingSetUpDismiss = false;
    setUpFailure = null;
    setUpFolder = folder;
  }
  isMissingBoard = true;
  forgetBoard();
}

async function setSetUpHidden($: Engine, isHidden: boolean): Promise<string> {
  const folder = await $.session.root();
  const key = setUpDismissedKey(folder);
  if (isHidden) await $.store.set(key, true);
  else await $.store.delete(key);
  setUpFolder = folder;
  isSetUpDismissed = isHidden;
  isConfirmingSetUpDismiss = false;
  setUpFailure = null;
  $.ui.invalidate('ui.render');
  return folder;
}

async function answerSetUpBandTool($: Engine, e: ToolCallEvent): Promise<unknown> {
  if (typeof e.show !== 'boolean') return { deny: '`show` must be true or false.' };
  try {
    const folder = await setSetUpHidden($, !e.show);
    return { result: setUpBandToolText(e.show, folder, !isMissingBoard) };
  } catch (error) {
    return { deny: errorMessage(error) };
  }
}

function applyBoard(input: BoardInput, now: Date): void {
  const loadCompleted = isCompletedState(activeTab) || detail !== null || pendingDetail !== null;
  const options = { loadCompleted, expandedStates, now };
  const read = buildBoard(input.states, input.texts, options, input.root);
  board = read.snapshot;
  taskIndex = read.tasks;
  focusCandidates = read.focusCandidates;
  issueCount = read.issueCount;
  activeTab = pickTab(board, activeTab);
  lastInput = input;
  builtAt = now;
  reopenDetail();
}

async function loadBoard($: Engine): Promise<void> {
  const root = await locateBoard($);
  if (!root) {
    await markMissingBoard($);
    return;
  }
  isMissingBoard = false;
  const tasksDir = joinPath(root, '.tasks');
  const signature = await readSignature($, tasksDir);
  const states = readConfigStates(await $.fs.read(joinPath(tasksDir, 'config.json')));
  const texts = new Map<string, string>();
  for (const state of states) {
    texts.set(state.fileName, await readTextOrEmpty($, joinPath(tasksDir, state.fileName)));
  }
  texts.set(RUN_LOG_FILE, await readTextOrEmpty($, joinPath(tasksDir, RUN_LOG_FILE)));
  applyBoard({ states, texts, root }, new Date(await $.clock.now()));
  lastSignature = signature;
}

async function runRefresh($: Engine): Promise<void> {
  isLoading = true;
  $.ui.invalidate('ui.render');
  try {
    do {
      needsRefresh = false;
      try {
        await loadBoard($);
        errorText = null;
      } catch (error) {
        errorText = errorMessage(error);
      }
    } while (needsRefresh);
  } finally {
    isLoading = false;
    refreshRun = null;
    $.ui.invalidate('ui.render');
  }
}

function refreshBoard($: Engine): Promise<void> {
  if (refreshRun) {
    needsRefresh = true;
    return refreshRun;
  }
  refreshRun = runRefresh($);
  return refreshRun;
}

async function syncIfChanged($: Engine): Promise<void> {
  try {
    const root = await locateBoard($);
    if (!root) {
      if (!isMissingBoard || board) {
        await markMissingBoard($);
        $.ui.invalidate('ui.render');
      }
      return;
    }
    if (board && (await readSignature($, joinPath(root, '.tasks'))) === lastSignature) {
      await refreshDueFlags($);
      return;
    }
  } catch (error) {
    errorText = errorMessage(error);
    $.ui.invalidate('ui.render');
    return;
  }
  await refreshBoard($);
}

async function refreshDueFlags($: Engine): Promise<void> {
  const now = new Date(await $.clock.now());
  const tasks = [...taskIndex.values()].flat().map(({ task }) => task);
  if (!lastInput || !scheduleFiredSince(tasks, builtAt, now)) return;
  applyBoard(lastInput, now);
  $.ui.invalidate('ui.render');
}

function startScheduleChecks($: Engine): void {
  if (scheduleTimer) return;
  scheduleTimer = $.clock.every(SCHEDULE_CHECK_INTERVAL_MS, () => {
    void refreshDueFlags($);
  });
}

function startPolling($: Engine): void {
  if (pollTimer) return;
  pollTimer = $.clock.every(POLL_INTERVAL_MS, () => {
    void syncIfChanged($);
  });
}

function stopPolling(): void {
  pollTimer?.cancel();
  pollTimer = null;
}

async function openPane($: Engine): Promise<void> {
  await $.ui.open({ id: PANE_ID, title: PANE_TITLE, focus: true, closeOnEscape: true });
  startPolling($);
  await refreshBoard($);
}

async function resumeAfterLoad($: Engine): Promise<void> {
  const panes = await $.ui.panes();
  if (panes.some((pane) => pane.id === PANE_ID)) startPolling($);
  startScheduleChecks($);
  await syncIfChanged($);
}

async function selectTab($: Engine, state: string): Promise<void> {
  notice = null;
  activeTab = state;
  detail = null;
  $.ui.invalidate('ui.render');
  if (board?.deferredStates?.includes(state)) await refreshBoard($);
}

async function showAll($: Engine, state: string): Promise<void> {
  expandedStates.add(state);
  await refreshBoard($);
}

function openTask($: Engine, id: string, state: string): void {
  notice = null;
  detail = detailFor(id, state);
  errorText = detail ? null : `${id} is no longer on the board.`;
  $.ui.invalidate('ui.render');
}

async function moveTask($: Engine, id: string, target: string): Promise<void> {
  try {
    const { server, workspace_root } = await serverAndRoot($);
    const result = await $.mcp.call(server, 'taskplanner_move', {
      workspace_root,
      task_id: id,
      target_state: target,
    });
    if (result.isError) throw new Error(resultText(result));
  } catch (error) {
    errorText = errorMessage(error);
    $.ui.invalidate('ui.render');
    return;
  }
  if (detail) detail = { ...detail, state: target };
  await refreshBoard($);
}

async function createTask($: Engine): Promise<void> {
  if (!draft) return;
  const title = draft.title.trim();
  if (!title) {
    notice = 'Give the task a title first.';
    $.ui.invalidate('ui.render');
    return;
  }
  const { priority, state } = draft;
  try {
    const { server, workspace_root } = await serverAndRoot($);
    const result = await $.mcp.call(server, 'taskplanner_create', {
      workspace_root,
      title,
      priority,
      state,
    });
    if (result.isError) throw new Error(resultText(result));
    const id = createdTaskId(result);
    draft = null;
    activeTab = state;
    notice = id ? `Created ${id} in ${state}.` : `Created the task in ${state}.`;
    pendingDetail = id ? { id, state } : null;
    await refreshBoard($);
  } catch (error) {
    errorText = errorMessage(error);
  }
  $.ui.invalidate('ui.render');
}

async function editTask($: Engine, task: TaskDetail): Promise<void> {
  const text = editPrompt(task);
  const filled = await $.prompt.fill({ text });
  notice = filled.isFilled
    ? 'Describe the change in the prompt below and press Enter.'
    : `Ask Claude: "${text}…"`;
  $.ui.invalidate('ui.render');
}

async function boardDigest($: Engine): Promise<string> {
  await refreshBoard($);
  if (isMissingBoard) return MISSING_BOARD_TEXT;
  if (!board) return `TaskPlanner: ${errorText ?? 'the board could not be read.'}`;
  return boardDigestText(board);
}

async function runBoardCommand($: Engine): Promise<CommandRunResult> {
  const surfaces = await $.session.surfaces();
  if (surfaces.length === 0) return { text: await boardDigest($) };
  await openPane($);
  return {};
}

async function startSession($: Engine): Promise<void> {
  await $.command
    .register({
      name: 'taskboard',
      description: 'Open the TaskPlanner board pane',
      immediate: true,
    })
    .catch((error: unknown) => {
      errorText = errorMessage(error);
    });
  setUpBandTool = await $.tool
    .register(SETUP_BAND_TOOL)
    .then(({ tool }) => tool)
    .catch(() => null);
  hasTextScale = await $.session
    .version()
    .then(({ version }) => supportsTextScale(version))
    .catch(() => false);
  void resumeAfterLoad($);
}

function paneModel(e: RenderEvent<PaneRenderProps>): PaneModel {
  return {
    board,
    tab: activeTab,
    detail,
    draft,
    notice,
    error: errorText,
    issueCount,
    isLoading,
    isMissingBoard,
    columns: e.props.bodyColumns,
    surface: e.surface,
    hasTextScale,
  };
}

function closeDetail($: Engine): void {
  detail = null;
  notice = null;
  $.ui.invalidate('ui.render');
}

async function startTask($: Engine, task: TaskDetail): Promise<void> {
  await $.prompt.submit({ text: startPrompt(task), asUser: true });
}

async function submitSetUp($: Engine): Promise<void> {
  await $.prompt.submit({ text: SETUP_PROMPT, asUser: true });
}

function openDraft($: Engine): void {
  draft = startDraft(board);
  detail = null;
  notice = null;
  $.ui.invalidate('ui.render');
}

function cancelDraft($: Engine): void {
  draft = null;
  $.ui.invalidate('ui.render');
}

function setDraftTitle(title: string): void {
  if (draft) draft = { ...draft, title };
}

function updateDraft($: Engine, change: Partial<Pick<TaskDraft, 'priority' | 'state'>>): void {
  if (draft) draft = { ...draft, ...change };
  $.ui.invalidate('ui.render');
}

function askSetUpDismiss($: Engine): void {
  isConfirmingSetUpDismiss = true;
  setUpFailure = null;
  $.ui.invalidate('ui.render');
}

async function confirmSetUpDismiss($: Engine): Promise<void> {
  try {
    await setSetUpHidden($, true);
  } catch (error) {
    isConfirmingSetUpDismiss = false;
    setUpFailure = errorMessage(error);
    $.ui.invalidate('ui.render');
  }
}

function cancelSetUpDismiss($: Engine): void {
  isConfirmingSetUpDismiss = false;
  $.ui.invalidate('ui.render');
}

async function startFocusTask($: Engine): Promise<void> {
  const focus = focusTask(focusCandidates);
  if (focus) await startTask($, taskDetailOf(focus));
}

async function renderAbovePrompt(
  $: Engine,
  e: RenderEvent<AbovePromptRenderProps>,
  next: Next<RenderEvent<AbovePromptRenderProps>, ElementNode>,
): Promise<ElementNode> {
  if (e.props.hasSurvey) return next(e);
  if (isMissingBoard) {
    if (isSetUpDismissed) return next(e);
    const elements = $.ui.resolve(e);
    const below = await next(e);
    const state = { isConfirmingDismiss: isConfirmingSetUpDismiss, failure: setUpFailure };
    return renderSetUpBand(elements, e.props.bodyColumns, below, state);
  }
  const focus = focusTask(focusCandidates);
  const recurringDue = board ? boardDueCount(board) : 0;
  if (!focus && recurringDue === 0) return next(e);
  const elements = $.ui.resolve(e);
  const below = await next(e);
  if (!focus) return renderDueBand(elements, recurringDue, e.props.bodyColumns, below);
  const band = { id: focus.task.id, title: focus.task.title, state: focus.state, recurringDue };
  return renderBand(elements, band, e.props.bodyColumns, below);
}

async function onSessionStart(
  $: Engine,
  e: unknown,
  next: Next<unknown, unknown>,
): Promise<unknown> {
  await startSession($);
  return next(e);
}

function onRenderPane($: Engine, e: RenderEvent<PaneRenderProps>): ElementNode {
  return renderPane($.ui.resolve(e), paneModel(e));
}

async function runPress($: Engine, action: PressAction): Promise<void> {
  switch (action.kind) {
    case 'tab':
      return void selectTab($, action.state);
    case 'open':
      return openTask($, action.id, action.state);
    case 'move':
      return detail ? moveTask($, detail.id, action.target) : undefined;
    case 'showAll':
      return activeTab ? void showAll($, activeTab) : undefined;
    case 'back':
      return closeDetail($);
    case 'start':
      return detail ? void startTask($, detail) : undefined;
    case 'edit':
      return detail ? void editTask($, detail) : undefined;
    case 'refresh':
      return void refreshBoard($);
    case 'newTask':
      return openDraft($);
    case 'cancelNew':
      return cancelDraft($);
    case 'create':
      return createTask($);
    case 'setUp':
      return void submitSetUp($);
    case 'openPane':
      return void openPane($);
    case 'startFocus':
      return void startFocusTask($);
    case 'askDismiss':
      return askSetUpDismiss($);
    case 'confirmDismiss':
      return void confirmSetUpDismiss($);
    case 'cancelDismiss':
      return cancelSetUpDismiss($);
    default:
      return assertNever(action);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled press: ${JSON.stringify(value)}`);
}

async function onPress(
  $: Engine,
  e: UiPressEvent,
  next: Next<UiPressEvent, UiPressResult>,
): Promise<UiPressResult> {
  if (!isOwnPlugin(e.plugin)) return next(e);
  const action = pressAction(e.element, board, detail?.state ?? null);
  if (!action) return next(e);
  await runPress($, action);
  return { element: e.element };
}

async function onInput(
  $: Engine,
  e: UiInputEvent,
  next: Next<UiInputEvent, UiInputResult>,
): Promise<UiInputResult> {
  if (!isOwnPlugin(e.plugin) || e.element !== NEW_TITLE_KEY || !draft) return next(e);
  setDraftTitle(e.value);
  if (e.kind === 'submit') await createTask($);
  return { element: e.element, value: e.value };
}

async function onSelect(
  $: Engine,
  e: UiSelectEvent,
  next: Next<UiSelectEvent, UiSelectResult>,
): Promise<UiSelectResult> {
  if (!isOwnPlugin(e.plugin)) return next(e);
  if (e.element === NEW_PRIORITY_KEY) updateDraft($, { priority: e.value });
  else if (e.element === NEW_STATE_KEY) updateDraft($, { state: e.value });
  else return next(e);
  return { element: e.element, value: e.value };
}

async function onToolCall(
  $: Engine,
  e: ToolCallEvent,
  next: Next<ToolCallEvent, unknown>,
): Promise<unknown> {
  if (setUpBandTool !== null && e.tool === setUpBandTool) return answerSetUpBandTool($, e);
  const result = await next(e);
  if (shouldRefreshAfterTool(e.tool, e)) void refreshBoard($);
  return result;
}

async function onPaneClose(
  $: Engine,
  e: PaneCloseEvent,
  next: Next<PaneCloseEvent, unknown>,
): Promise<unknown> {
  const result = await next(e);
  if (e.id === PANE_ID) {
    detail = null;
    expandedStates.clear();
    stopPolling();
  }
  return result;
}

async function onTurnComplete(
  $: Engine,
  e: unknown,
  next: Next<unknown, unknown>,
): Promise<unknown> {
  const result = await next(e);
  void syncIfChanged($);
  return result;
}

function passThrough<E, R>($: Engine, e: E, next: Next<E, R>): Promise<R> {
  return next(e);
}

export function register(on: On): void {
  on('session.start', onSessionStart);
  on('command.run', { command: 'taskboard' }, runBoardCommand);
  on('command.run', { command: 'taskplanner:board' }, runBoardCommand).catch(passThrough);
  on('ui.render', { component: 'Pane', requestId: 'taskplanner' }, onRenderPane);
  on('ui.render', { component: 'AbovePrompt' }, renderAbovePrompt);
  on('ui.press', onPress).catch(passThrough);
  on('ui.input', onInput).catch(passThrough);
  on('ui.select', onSelect).catch(passThrough);
  on('tool.call', onToolCall).catch(passThrough);
  on('ui.close', onPaneClose).catch(passThrough);
  on('turn.complete', onTurnComplete).catch(passThrough);
}
