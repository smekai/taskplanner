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
import type { BoardFileStat, PressAction } from './boardModel.js';
import {
  BOARD_FILE_PATTERN,
  NEW_PRIORITY_KEY,
  NEW_STATE_KEY,
  NEW_TITLE_KEY,
  SETUP_BAND_TOOL,
  SETUP_PROMPT,
  ancestorDirs,
  MISSING_BOARD_TEXT,
  boardDigestText,
  boardDueCount,
  boardSignature,
  createdTaskId,
  editPrompt,
  errorMessage,
  isOwnPlugin,
  joinPath,
  pressAction,
  resultText,
  setUpBandToolText,
  setUpDismissedKey,
  shouldRefreshAfterTool,
  startPrompt,
  supportsTextScale,
} from './boardModel.js';
import { focusTask, readConfigStates, taskDetailOf } from './boardReader.js';
import { RUN_LOG_FILE } from '../../../../src/core/parser/runLog.js';
import { scheduleFiredSince } from '../../../../src/core/util/cron.js';
import type { PaneState } from './paneState.js';
import {
  INITIAL_STATE,
  boardLocated,
  boardMissing,
  boardRead,
  dismissAsked,
  dismissCancelled,
  dismissFailed,
  draftChanged,
  draftCreated,
  draftDropped,
  draftStarted,
  failed,
  noticed,
  paneClosed,
  setUpHidden,
  shownInFull,
  tabSelected,
  taskClosed,
  taskMoved,
  taskOpened,
} from './paneState.js';
import type { PaneModel } from './paneView.js';
import { renderBand, renderDueBand, renderPane, renderSetUpBand } from './paneView.js';

const PANE_ID = 'taskplanner';
const PANE_TITLE = 'TaskPlanner';
const SERVER_KEY = 'taskplanner';
const POLL_INTERVAL_MS = 5000;
const SCHEDULE_CHECK_INTERVAL_MS = 60_000;

interface Session {
  serverName: string | null;
  setUpBandTool: string | null;
  hasTextScale: boolean;
  pollTimer: Timer | null;
  scheduleTimer: Timer | null;
  refresh: Promise<void> | null;
  needsRefresh: boolean;
}

const session: Session = {
  serverName: null,
  setUpBandTool: null,
  hasTextScale: false,
  pollTimer: null,
  scheduleTimer: null,
  refresh: null,
  needsRefresh: false,
};

let state: PaneState = INITIAL_STATE;

function show($: Engine, next: PaneState): void {
  state = next;
  $.ui.invalidate('ui.render');
}

async function connectServer($: Engine): Promise<string> {
  if (session.serverName) return session.serverName;
  const connection = await $.mcp.connect(SERVER_KEY);
  if (!connection.isConnected) throw new Error(connection.message);
  session.serverName = connection.server;
  return connection.server;
}

async function locateBoard($: Engine): Promise<string | null> {
  const starts = [await $.session.cwd(), await $.session.root()];
  const searchedFrom = starts.join('|');
  const { boardRoot } = state;
  if (
    searchedFrom === state.searchedFrom &&
    boardRoot &&
    (await $.fs.exists(joinPath(boardRoot, '.tasks', 'config.json')))
  ) {
    return boardRoot;
  }
  let found: string | null = null;
  for (const dir of starts.flatMap(ancestorDirs)) {
    if (await $.fs.exists(joinPath(dir, '.tasks', 'config.json'))) {
      found = dir;
      break;
    }
  }
  state = boardLocated(state, found, searchedFrom);
  return found;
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
  const names = entries
    .filter(({ kind, name }) => kind === 'file' && BOARD_FILE_PATTERN.test(name))
    .map(({ name }) => name);
  if (await $.fs.exists(joinPath(tasksDir, RUN_LOG_FILE))) names.push(RUN_LOG_FILE);
  const files: BoardFileStat[] = [];
  for (const name of names) {
    const { size, mtimeMs } = await $.fs.stat(joinPath(tasksDir, name));
    files.push({ name, size, mtimeMs });
  }
  return boardSignature(files);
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
  const { setUp } = state;
  const isDismissed =
    folder === setUp.folder ? setUp.isDismissed : await isSetUpDismissedAt($, folder);
  state = boardMissing(state, folder, isDismissed);
}

async function setSetUpHidden($: Engine, isHidden: boolean): Promise<string> {
  const folder = await $.session.root();
  const key = setUpDismissedKey(folder);
  if (isHidden) await $.store.set(key, true);
  else await $.store.delete(key);
  show($, setUpHidden(state, folder, isHidden));
  return folder;
}

async function answerSetUpBandTool($: Engine, e: ToolCallEvent): Promise<unknown> {
  if (typeof e['show'] !== 'boolean') return { deny: '`show` must be true or false.' };
  try {
    const folder = await setSetUpHidden($, !e['show']);
    return { result: setUpBandToolText(e['show'], folder, !state.isMissingBoard) };
  } catch (error) {
    return { deny: errorMessage(error) };
  }
}

async function loadBoard($: Engine): Promise<void> {
  const root = await locateBoard($);
  if (!root) {
    await markMissingBoard($);
    return;
  }
  state = { ...state, isMissingBoard: false };
  const tasksDir = joinPath(root, '.tasks');
  const signature = await readSignature($, tasksDir);
  const states = readConfigStates(await $.fs.read(joinPath(tasksDir, 'config.json')));
  const texts = new Map<string, string>();
  for (const fileName of [...states.map((s) => s.fileName), RUN_LOG_FILE]) {
    texts.set(fileName, await readTextOrEmpty($, joinPath(tasksDir, fileName)));
  }
  const now = new Date(await $.clock.now());
  state = { ...boardRead(state, { states, texts, root }, now), signature };
}

async function loadOrFail($: Engine): Promise<void> {
  try {
    await loadBoard($);
    state = { ...state, error: null };
  } catch (error) {
    state = failed(state, errorMessage(error));
  }
}

function refreshWasRequested(): boolean {
  const requested = session.needsRefresh;
  if (!requested) return false;
  if (session.refresh !== null) return true;
  return true;
}

async function runRefresh($: Engine): Promise<void> {
  show($, { ...state, isLoading: true });
  session.needsRefresh = false;
  await loadOrFail($);
  while (refreshWasRequested()) {
    session.needsRefresh = false;
    await loadOrFail($);
  }
  session.refresh = null;
  show($, { ...state, isLoading: false });
}

function refreshBoard($: Engine): Promise<void> {
  if (session.refresh) session.needsRefresh = true;
  else session.refresh = runRefresh($);
  return session.refresh;
}

async function syncIfChanged($: Engine): Promise<void> {
  try {
    if (await isCurrent($)) return;
  } catch (error) {
    show($, failed(state, errorMessage(error)));
    return;
  }
  await refreshBoard($);
}

async function isCurrent($: Engine): Promise<boolean> {
  const root = await locateBoard($);
  if (!root) {
    if (!state.isMissingBoard || state.board) {
      await markMissingBoard($);
      $.ui.invalidate('ui.render');
    }
    return true;
  }
  if (!state.board) return false;
  if ((await readSignature($, joinPath(root, '.tasks'))) !== state.signature) return false;
  await refreshDueFlags($);
  return true;
}

async function refreshDueFlags($: Engine): Promise<void> {
  const now = new Date(await $.clock.now());
  const { input, tasks, builtAt } = state;
  const all = [...tasks.values()].flat().map(({ task }) => task);
  if (input && scheduleFiredSince(all, builtAt, now)) show($, boardRead(state, input, now));
}

async function resumeAfterLoad($: Engine): Promise<void> {
  const panes = await $.ui.panes();
  if (panes.some((pane) => pane.id === PANE_ID)) {
    session.pollTimer ??= $.clock.every(POLL_INTERVAL_MS, () => {
      void syncIfChanged($);
    });
  }
  session.scheduleTimer ??= $.clock.every(SCHEDULE_CHECK_INTERVAL_MS, () => {
    void refreshDueFlags($);
  });
  await syncIfChanged($);
}

async function moveOpenTask($: Engine, target: string): Promise<void> {
  if (!state.detail) return;
  const { id } = state.detail;
  try {
    const server = await connectServer($);
    const known = state.board?.workspaceRoot ?? state.boardRoot;
    const workspace_root = known ?? (await $.session.root());
    const result = await $.mcp.call(server, 'taskplanner_move', {
      workspace_root,
      task_id: id,
      target_state: target,
    });
    if (result.isError) throw new Error(resultText(result));
  } catch (error) {
    show($, failed(state, errorMessage(error)));
    return;
  }
  state = taskMoved(state, target);
  await refreshBoard($);
}

async function createTask($: Engine): Promise<void> {
  if (!state.draft) return;
  const { priority, state: stateName } = state.draft;
  const title = state.draft.title.trim();
  if (!title) {
    show($, noticed(state, 'Give the task a title first.'));
    return;
  }
  try {
    const server = await connectServer($);
    const known = state.board?.workspaceRoot ?? state.boardRoot;
    const workspace_root = known ?? (await $.session.root());
    const result = await $.mcp.call(server, 'taskplanner_create', {
      workspace_root,
      title,
      priority,
      state: stateName,
    });
    if (result.isError) throw new Error(resultText(result));
    state = draftCreated(state, stateName, createdTaskId(result));
    await refreshBoard($);
  } catch (error) {
    state = failed(state, errorMessage(error));
  }
  $.ui.invalidate('ui.render');
}

async function editOpenTask($: Engine): Promise<void> {
  if (!state.detail) return;
  const text = editPrompt(state.detail);
  const { isFilled } = await $.prompt.fill({ text });
  const notice = isFilled
    ? 'Describe the change in the prompt below and press Enter.'
    : `Ask Claude: "${text}…"`;
  show($, noticed(state, notice));
}

async function boardDigest($: Engine): Promise<string> {
  await refreshBoard($);
  if (state.isMissingBoard) return MISSING_BOARD_TEXT;
  if (!state.board) return `TaskPlanner: ${state.error ?? 'the board could not be read.'}`;
  return boardDigestText(state.board);
}

async function runBoardCommand($: Engine): Promise<CommandRunResult> {
  const surfaces = await $.session.surfaces();
  if (surfaces.length === 0) return { text: await boardDigest($) };
  await $.ui.open({ id: PANE_ID, title: PANE_TITLE, focus: true, closeOnEscape: true });
  session.pollTimer ??= $.clock.every(POLL_INTERVAL_MS, () => {
    void syncIfChanged($);
  });
  await refreshBoard($);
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
      state = failed(state, errorMessage(error));
    });
  session.setUpBandTool = await $.tool
    .register(SETUP_BAND_TOOL)
    .then(({ tool }) => tool)
    .catch(() => null);
  session.hasTextScale = await $.session
    .version()
    .then(({ version }) => supportsTextScale(version))
    .catch(() => false);
  void resumeAfterLoad($);
}

function paneModel({ props, surface }: RenderEvent<PaneRenderProps>): PaneModel {
  return {
    ...state,
    columns: props.bodyColumns,
    surface,
    hasTextScale: session.hasTextScale,
  };
}

async function confirmSetUpDismiss($: Engine): Promise<void> {
  try {
    await setSetUpHidden($, true);
  } catch (error) {
    show($, dismissFailed(state, errorMessage(error)));
  }
}

async function renderSetUpOffer(
  $: Engine,
  e: RenderEvent<AbovePromptRenderProps>,
  next: Next<RenderEvent<AbovePromptRenderProps>, ElementNode>,
): Promise<ElementNode> {
  if (state.setUp.isDismissed) return next(e);
  const elements = $.ui.resolve(e);
  const below = await next(e);
  return renderSetUpBand({ el: elements, columns: e.props.bodyColumns, below }, state.setUp);
}

async function renderAbovePrompt(
  $: Engine,
  e: RenderEvent<AbovePromptRenderProps>,
  next: Next<RenderEvent<AbovePromptRenderProps>, ElementNode>,
): Promise<ElementNode> {
  if (e.props.hasSurvey) return next(e);
  if (state.isMissingBoard) return renderSetUpOffer($, e, next);
  const focus = focusTask(state.focusCandidates);
  const recurringDue = state.board ? boardDueCount(state.board) : 0;
  if (!focus && recurringDue === 0) return next(e);
  const elements = $.ui.resolve(e);
  const place = { el: elements, columns: e.props.bodyColumns, below: await next(e) };
  if (!focus) return renderDueBand(place, recurringDue);
  const { task, state: stateName } = focus;
  return renderBand(place, { id: task.id, title: task.title, state: stateName, recurringDue });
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

async function pressShowAll($: Engine): Promise<void> {
  if (!state.tab) return;
  const tab = state.tab;
  state = shownInFull(state, tab);
  await refreshBoard($);
}

async function pressStartFocus($: Engine): Promise<void> {
  const focus = focusTask(state.focusCandidates);
  if (!focus) return;
  const task = taskDetailOf(focus);
  await $.prompt.submit({ text: startPrompt(task), asUser: true });
}

// eslint-disable-next-line complexity
async function runPress($: Engine, action: PressAction): Promise<void> {
  switch (action.kind) {
    case 'tab':
      return show($, tabSelected(state, action.state));
    case 'open':
      return show($, taskOpened(state, action));
    case 'move':
      return moveOpenTask($, action.target);
    case 'showAll':
      return pressShowAll($);
    case 'back':
      return show($, taskClosed(state));
    case 'start':
      if (state.detail)
        return void $.prompt.submit({ text: startPrompt(state.detail), asUser: true });
      return;
    case 'edit':
      return void editOpenTask($);
    case 'refresh':
      return void refreshBoard($);
    case 'newTask':
      return show($, draftStarted(state));
    case 'cancelNew':
      return show($, draftDropped(state));
    case 'create':
      return createTask($);
    case 'setUp':
      return void $.prompt.submit({ text: SETUP_PROMPT, asUser: true });
    case 'openPane':
      await $.ui.open({ id: PANE_ID, title: PANE_TITLE, focus: true, closeOnEscape: true });
      session.pollTimer ??= $.clock.every(POLL_INTERVAL_MS, () => {
        void syncIfChanged($);
      });
      return void refreshBoard($);
    case 'startFocus':
      return pressStartFocus($);
    case 'askDismiss':
      return show($, dismissAsked(state));
    case 'confirmDismiss':
      return void confirmSetUpDismiss($);
    case 'cancelDismiss':
      return show($, dismissCancelled(state));
    default:
      throw new Error(`Unhandled press: ${JSON.stringify(action)}`);
  }
}

async function onPress(
  $: Engine,
  e: UiPressEvent,
  next: Next<UiPressEvent, UiPressResult>,
): Promise<UiPressResult> {
  if (!isOwnPlugin(e.plugin)) return next(e);
  const action = pressAction(e.element, state.board, state.detail);
  if (!action) return next(e);
  await runPress($, action);
  return { element: e.element };
}

async function onInput(
  $: Engine,
  e: UiInputEvent,
  next: Next<UiInputEvent, UiInputResult>,
): Promise<UiInputResult> {
  if (!isOwnPlugin(e.plugin) || e.element !== NEW_TITLE_KEY || !state.draft) return next(e);
  state = draftChanged(state, { title: e.value });
  if (e.kind === 'submit') await createTask($);
  return { element: e.element, value: e.value };
}

async function onSelect(
  $: Engine,
  e: UiSelectEvent,
  next: Next<UiSelectEvent, UiSelectResult>,
): Promise<UiSelectResult> {
  if (!isOwnPlugin(e.plugin)) return next(e);
  if (e.element === NEW_PRIORITY_KEY) show($, draftChanged(state, { priority: e.value }));
  else if (e.element === NEW_STATE_KEY) show($, draftChanged(state, { state: e.value }));
  else return next(e);
  return { element: e.element, value: e.value };
}

async function onToolCall(
  $: Engine,
  e: ToolCallEvent,
  next: Next<ToolCallEvent, unknown>,
): Promise<unknown> {
  if (session.setUpBandTool !== null && e.tool === session.setUpBandTool)
    return answerSetUpBandTool($, e);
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
    state = paneClosed(state);
    session.pollTimer?.cancel();
    session.pollTimer = null;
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
