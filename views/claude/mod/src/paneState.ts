import type { TaskState } from '../../../../src/core/model/state.js';
import type { BoardSnapshot, TaskDetail, TaskDraft } from './boardModel.js';
import { pickTab, startDraft } from './boardModel.js';
import type { IndexedTask } from './boardReader.js';
import { buildBoard, findTask, taskDetailOf } from './boardReader.js';

export interface BoardInput {
  states: TaskState[];
  texts: Map<string, string>;
  root: string;
}

interface TaskRef {
  id: string;
  state: string;
}

export interface SetUpOffer {
  folder: string | null;
  isDismissed: boolean;
  isConfirmingDismiss: boolean;
  failure: string | null;
}

interface ReadBoard {
  board: BoardSnapshot | null;
  tasks: ReadonlyMap<string, readonly IndexedTask[]>;
  focusCandidates: readonly IndexedTask[];
  issueCount: number;
  input: BoardInput | null;
  builtAt: Date;
  signature: string | null;
}

export interface PaneState extends ReadBoard {
  boardRoot: string | null;
  searchedFrom: string | null;
  isMissingBoard: boolean;
  isLoading: boolean;
  error: string | null;
  tab: string | null;
  shownWhole: ReadonlySet<string>;
  detail: TaskDetail | null;
  awaitedDetail: TaskRef | null;
  draft: TaskDraft | null;
  notice: string | null;
  setUp: SetUpOffer;
}

const NO_BOARD: ReadBoard = {
  board: null,
  tasks: new Map(),
  focusCandidates: [],
  issueCount: 0,
  input: null,
  builtAt: new Date(0),
  signature: null,
};

export const INITIAL_STATE: PaneState = {
  ...NO_BOARD,
  boardRoot: null,
  searchedFrom: null,
  isMissingBoard: false,
  isLoading: false,
  error: null,
  tab: null,
  shownWhole: new Set(),
  detail: null,
  awaitedDetail: null,
  draft: null,
  notice: null,
  setUp: { folder: null, isDismissed: false, isConfirmingDismiss: false, failure: null },
};

export function boardLocated(
  state: PaneState,
  boardRoot: string | null,
  searchedFrom: string,
): PaneState {
  const isSameBoard = boardRoot === state.boardRoot;
  const kept = isSameBoard
    ? state
    : {
        ...{ ...state, ...NO_BOARD, detail: null, awaitedDetail: null },
        shownWhole: new Set<string>(),
      };
  return { ...kept, boardRoot, searchedFrom };
}

export function boardMissing(state: PaneState, folder: string, isDismissed: boolean): PaneState {
  const isSameFolder = folder === state.setUp.folder;
  return {
    ...{ ...state, ...NO_BOARD, detail: null, awaitedDetail: null },
    isMissingBoard: true,
    setUp: isSameFolder ? state.setUp : { ...INITIAL_STATE.setUp, folder, isDismissed },
  };
}

export function boardRead(state: PaneState, input: BoardInput, now: Date): PaneState {
  const options = { expandedStates: state.shownWhole, now };
  const { snapshot, ...read } = buildBoard(input.states, input.texts, options, input.root);
  return withCurrentDetail({
    ...state,
    ...read,
    board: snapshot,
    tab: pickTab(snapshot, state.tab),
    input,
    builtAt: now,
  });
}

function withCurrentDetail(state: PaneState): PaneState {
  const { awaitedDetail, detail } = state;
  if (awaitedDetail) {
    const arrived = detailOf(state, awaitedDetail);
    return arrived ? { ...state, detail: arrived, awaitedDetail: null } : state;
  }
  return detail ? { ...state, detail: detailOf(state, detail) } : state;
}

function detailOf({ tasks }: PaneState, { id, state }: TaskRef): TaskDetail | null {
  const found = findTask(tasks, id, state);
  return found ? taskDetailOf(found) : null;
}

export function failed(state: PaneState, error: string): PaneState {
  return { ...state, error };
}

export function tabSelected(state: PaneState, tab: string): PaneState {
  return { ...state, tab, detail: null, notice: null };
}

export function shownInFull(state: PaneState, stateName: string): PaneState {
  return { ...state, shownWhole: new Set([...state.shownWhole, stateName]) };
}

export function taskOpened(state: PaneState, task: TaskRef): PaneState {
  const detail = detailOf(state, task);
  const error = detail ? null : `${task.id} is no longer on the board.`;
  return { ...state, detail, error, notice: null };
}

export function taskClosed(state: PaneState): PaneState {
  return { ...state, detail: null, notice: null };
}

export function taskMoved(state: PaneState, target: string): PaneState {
  return state.detail ? { ...state, detail: { ...state.detail, state: target } } : state;
}

export function paneClosed(state: PaneState): PaneState {
  return { ...state, detail: null, shownWhole: new Set() };
}

export function draftStarted(state: PaneState): PaneState {
  return { ...taskClosed(state), draft: startDraft(state.board) };
}

export function draftChanged(state: PaneState, change: Partial<TaskDraft>): PaneState {
  return state.draft ? { ...state, draft: { ...state.draft, ...change } } : state;
}

export function draftDropped(state: PaneState): PaneState {
  return { ...state, draft: null };
}

export function draftCreated(state: PaneState, stateName: string, id: string | null): PaneState {
  return {
    ...draftDropped(state),
    tab: stateName,
    notice: `Created ${id ?? 'the task'} in ${stateName}.`,
    awaitedDetail: id ? { id, state: stateName } : null,
  };
}

export function noticed(state: PaneState, notice: string): PaneState {
  return { ...state, notice };
}

export function setUpHidden(state: PaneState, folder: string, isDismissed: boolean): PaneState {
  return { ...state, setUp: { ...INITIAL_STATE.setUp, folder, isDismissed } };
}

export function dismissAsked(state: PaneState): PaneState {
  return { ...state, setUp: { ...state.setUp, isConfirmingDismiss: true, failure: null } };
}

export function dismissCancelled(state: PaneState): PaneState {
  return { ...state, setUp: { ...state.setUp, isConfirmingDismiss: false } };
}

export function dismissFailed(state: PaneState, failure: string): PaneState {
  return { ...state, setUp: { ...state.setUp, isConfirmingDismiss: false, failure } };
}
