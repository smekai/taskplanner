import type { StateViewData, TaskViewItem } from '../../../../src/core/model/messages.js';
import type { ChildNode, ElementNode, Elements, TextProps } from './modApi.js';
import {
  BoardSnapshot,
  IN_PROGRESS_STATE,
  NEW_PRIORITY_KEY,
  NEW_STATE_KEY,
  NEW_TITLE_KEY,
  PRIORITIES,
  TaskDetail,
  TaskDraft,
  describeError,
  isCompletedState,
  moveKey,
  moveTargets,
  newTaskStates,
  stateNamed,
  tabKey,
  taskKey,
  truncate,
} from './boardModel.js';

export { slug } from './boardModel.js';

export interface PaneModel {
  board: BoardSnapshot | null;
  tab: string | null;
  detail: TaskDetail | null;
  draft: TaskDraft | null;
  notice: string | null;
  error: string | null;
  issueCount: number;
  isLoading: boolean;
  isMissingBoard: boolean;
  columns: number;
  surface: string;
  hasTextScale: boolean;
}

export interface BandTask {
  id: string;
  title: string;
  state: string;
  recurringDue: number;
}

function ignore(): void {}

const MAX_DIGIT_HOTKEYS = 9;
const MIN_LABEL_WIDTH = 12;
const BAND_BUTTON_ROOM = 8;
const PRIORITY_COLORS: Record<string, string> = {
  P0: 'error',
  P1: 'warning',
  P2: 'suggestion',
  P3: 'subtle',
  P4: 'inactive',
};

interface Style {
  el: Elements;
  isRich: boolean;
  hasTextScale: boolean;
}

type TextRole = 'title' | 'heading' | 'caption' | 'chip' | 'id';

function textStyle(style: Style, role: TextRole): Omit<TextProps, 'children'> {
  if (!style.hasTextScale) {
    if (role === 'title' || role === 'heading' || role === 'chip') return { bold: true };
    return { dimColor: true };
  }
  switch (role) {
    case 'title':
      return { size: 'title', weight: 'semibold' };
    case 'heading':
      return { size: 'heading', weight: 'semibold' };
    case 'chip':
      return { size: 'caption', weight: 'semibold' };
    case 'id':
      return { size: 'caption', mono: true, dimColor: true };
    default:
      return { size: 'caption', dimColor: true };
  }
}

function digitHotkey(index: number): { hotkey?: string } {
  return index < MAX_DIGIT_HOTKEYS ? { hotkey: String(index + 1) } : {};
}

function chrome(style: Style): { plain?: true } {
  return style.isRich ? {} : { plain: true };
}

function priorityChip(style: Style, priority: string): ElementNode {
  return style.el.Text({
    ...textStyle(style, 'chip'),
    color: PRIORITY_COLORS[priority] ?? 'subtle',
    children: [priority],
  });
}

function scheduleChip(style: Style, task: TaskViewItem): ElementNode {
  return task.due
    ? style.el.Text({ ...textStyle(style, 'chip'), color: 'warning', children: ['due'] })
    : caption(style, `🔁 ${task.repeats} UTC`);
}

function tabLabel(board: BoardSnapshot, state: StateViewData): string {
  const due = board.dueCounts[state.name] ?? 0;
  const label = `${state.name} ${state.totalCount}`;
  return due > 0 ? `${label} · ${due} due` : label;
}

function caption(style: Style, text: string): ElementNode {
  return style.el.Text({ ...textStyle(style, 'caption'), wrap: 'wrap', children: [text] });
}

function countsLine(board: BoardSnapshot): string {
  return board.states.map((state) => `${state.totalCount} ${state.name.toLowerCase()}`).join(' · ');
}

function canWrite(model: PaneModel): boolean {
  return model.surface !== 'mobile' && model.board !== null && !model.isMissingBoard;
}

function headerButtons(style: Style, model: PaneModel): ElementNode[] {
  const buttons = [
    style.el.Button({
      key: 'refresh',
      label: 'Refresh',
      hotkey: 'r',
      plain: true,
      onPress: ignore,
    }),
  ];
  if (canWrite(model) && !model.draft) {
    buttons.unshift(
      style.el.Button({
        key: 'new-task',
        label: style.isRich ? '+ New task' : 'New task',
        hotkey: 'n',
        plain: true,
        onPress: ignore,
      }),
    );
  }
  return buttons;
}

function headerSummary({ isLoading, board }: PaneModel): string {
  if (isLoading) return 'Refreshing…';
  return board ? countsLine(board) : 'Markdown tasks in .tasks/';
}

function header(style: Style, model: PaneModel): ElementNode {
  const buttons = headerButtons(style, model);
  if (!style.isRich) {
    const status = model.isLoading ? ' · loading…' : '';
    return style.el.Box({
      flexDirection: 'row',
      columnGap: 2,
      children: [style.el.Text({ bold: true, children: [`TaskPlanner${status}`] }), ...buttons],
    });
  }
  return style.el.Box({
    flexDirection: 'column',
    children: [
      style.el.Box({
        flexDirection: 'row',
        columnGap: 2,
        children: [
          style.el.Text({ ...textStyle(style, 'title'), children: ['TaskPlanner'] }),
          ...buttons,
        ],
      }),
      caption(style, headerSummary(model)),
    ],
  });
}

function errorBlock(style: Style, message: string): ElementNode {
  const summary = describeError(message);
  return style.el.Box({
    flexDirection: 'column',
    marginTop: 1,
    children: [
      style.el.Text({ color: 'error', bold: true, children: [summary.title] }),
      caption(style, summary.detail),
      style.el.Button({ key: 'retry', label: 'Retry', ...chrome(style), onPress: ignore }),
    ],
  });
}

function tabs(style: Style, board: BoardSnapshot, active: string | null): ElementNode {
  return style.el.Box({
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: style.isRich ? 1 : 2,
    rowGap: style.isRich ? 1 : 0,
    marginTop: 1,
    children: board.states.map((state, index) =>
      style.el.Button({
        key: tabKey(board, state.name),
        label: tabLabel(board, state),
        ...digitHotkey(index),
        ...chrome(style),
        ...(style.isRich ? { variant: state.name === active ? 'primary' : 'secondary' } : {}),
        dimColor: state.name !== active,
        onPress: ignore,
      }),
    ),
  });
}

function plainRow(style: Style, task: TaskViewItem, columns: number): ElementNode {
  const label = `${task.id} ${task.priority}${task.due ? ' due' : ''} ${task.title}`;
  return style.el.Button({
    key: taskKey(task.id),
    label: truncate(label, Math.max(MIN_LABEL_WIDTH, columns)),
    plain: true,
    onPress: ignore,
  });
}

function card(style: Style, task: TaskViewItem): ElementNode {
  const meta: ChildNode[] = [
    style.el.Text({ ...textStyle(style, 'id'), children: [task.id] }),
    priorityChip(style, task.priority),
  ];
  if (task.repeats) meta.push(scheduleChip(style, task));
  if (task.tags.length > 0) meta.push(caption(style, task.tags.join(', ')));
  if (task.assignee) meta.push(caption(style, `@${task.assignee}`));
  return style.el.Box({
    key: `card-${task.id}`,
    flexDirection: 'column',
    borderStyle: 'round',
    paddingX: 1,
    children: [
      style.el.Box({ flexDirection: 'row', columnGap: 1, children: meta }),
      style.el.Button({
        key: taskKey(task.id),
        label: task.title,
        plain: true,
        onPress: ignore,
      }),
    ],
  });
}

function section(style: Style, children: ChildNode[]): ElementNode {
  return style.el.Box({
    flexDirection: 'column',
    rowGap: style.isRich ? 1 : 0,
    marginTop: 1,
    children,
  });
}

function primary(style: Style): { variant?: 'primary' } {
  return style.isRich ? { variant: 'primary' } : {};
}

function showAllRow(style: Style, { tasks, totalCount }: StateViewData): ElementNode {
  return style.el.Box({
    flexDirection: 'row',
    columnGap: 2,
    children: [
      caption(style, `Showing ${tasks.length} of ${totalCount}.`),
      style.el.Button({
        key: 'show-all',
        label: `Show all ${totalCount}`,
        ...chrome(style),
        onPress: ignore,
      }),
    ],
  });
}

function taskRows(style: Style, state: StateViewData | undefined, columns: number): ChildNode[] {
  if (!state) return [caption(style, 'This board has no states.')];
  if (state.tasks.length === 0) return [caption(style, `No tasks in ${state.name}.`)];
  const rows = state.tasks.map((task) =>
    style.isRich ? card(style, task) : plainRow(style, task, columns),
  );
  return state.hasMore ? [...rows, showAllRow(style, state)] : rows;
}

function listView(style: Style, model: PaneModel, board: BoardSnapshot): ChildNode[] {
  return [
    tabs(style, board, model.tab),
    section(style, taskRows(style, stateNamed(board, model.tab), model.columns)),
  ];
}

function detailHeading(style: Style, detail: TaskDetail): ChildNode[] {
  if (!style.isRich) return [];
  const chips: ChildNode[] = [
    style.el.Text({ ...textStyle(style, 'id'), children: [detail.id] }),
    priorityChip(style, detail.priority),
    caption(style, detail.state),
  ];
  if (detail.tags.length > 0) chips.push(caption(style, detail.tags.join(', ')));
  return [
    style.el.Text({ ...textStyle(style, 'heading'), wrap: 'wrap', children: [detail.title] }),
    style.el.Box({ flexDirection: 'row', columnGap: 1, children: chips }),
  ];
}

function moveButtons(style: Style, board: BoardSnapshot, detail: TaskDetail): ElementNode[] {
  return moveTargets(board, detail).map((target, index) =>
    style.el.Button({
      key: moveKey(board, target),
      label: target,
      ...digitHotkey(index),
      ...chrome(style),
      onPress: ignore,
    }),
  );
}

function detailCommands(style: Style, detail: TaskDetail, canAct: boolean): ElementNode[] {
  const { Button } = style.el;
  const back = Button({ key: 'back', label: 'Back', hotkey: 'b', plain: true, onPress: ignore });
  if (!canAct) return [back];
  const start = Button({
    key: 'start',
    label: 'Start with Claude',
    hotkey: 's',
    ...chrome(style),
    ...primary(style),
    onPress: ignore,
  });
  const edit = Button({
    key: 'edit',
    label: 'Edit with Claude',
    hotkey: 'e',
    ...chrome(style),
    onPress: ignore,
  });
  return isCompletedState(detail.state) ? [back, edit] : [back, start, edit];
}

function moveSection(style: Style, board: BoardSnapshot, detail: TaskDetail): ElementNode[] {
  const buttons = moveButtons(style, board, detail);
  if (buttons.length === 0) return [];
  return [
    style.el.Box({
      flexDirection: 'column',
      children: [
        caption(style, `Move to another state (now ${detail.state}):`),
        style.el.Box({
          flexDirection: 'row',
          flexWrap: 'wrap',
          columnGap: style.isRich ? 1 : 2,
          rowGap: style.isRich ? 1 : 0,
          children: buttons,
        }),
      ],
    }),
  ];
}

function detailText(style: Style, detail: TaskDetail): ElementNode {
  const text = style.isRich ? detail.body : detail.text;
  return text
    ? style.el.Markdown({ key: 'task-markdown', text })
    : caption(style, 'No description yet.');
}

function detailView(
  style: Style,
  board: BoardSnapshot | null,
  detail: TaskDetail,
  canAct: boolean,
): ChildNode[] {
  return [
    section(style, [
      style.el.Box({
        flexDirection: 'row',
        flexWrap: 'wrap',
        columnGap: 2,
        children: detailCommands(style, detail, canAct),
      }),
      ...detailHeading(style, detail),
      ...(board && canAct ? moveSection(style, board, detail) : []),
    ]),
    style.el.Box({
      flexDirection: 'column',
      marginTop: 1,
      children: [detailText(style, detail)],
    }),
  ];
}

function bodyOf(style: Style, model: PaneModel): ChildNode[] {
  if (model.isMissingBoard) {
    return [
      style.el.Text({ children: ['No .tasks/ board in this folder or above it.'] }),
      caption(style, 'Claude can create one here and add the TaskPlanner instructions.'),
      style.el.Button({
        key: 'set-up',
        label: 'Set up TaskPlanner',
        ...chrome(style),
        ...primary(style),
        onPress: ignore,
      }),
    ];
  }
  if (model.draft && model.board && canWrite(model)) {
    return draftView(style, model.board, model.draft);
  }
  if (model.detail) {
    return detailView(style, model.board, model.detail, canWrite(model));
  }
  if (!model.board) return [caption(style, 'Loading the board…')];
  return listView(style, model, model.board);
}

function choice(key: string, label: string, values: readonly string[]) {
  return {
    key,
    label,
    options: values.map((value) => ({ value, label: value })),
    onSelect: ignore,
  };
}

function draftButtons(style: Style): ElementNode {
  const { Box, Button } = style.el;
  const look = chrome(style);
  return Box({
    flexDirection: 'row',
    columnGap: 2,
    children: [
      Button({ key: 'create-task', label: 'Create', ...look, ...primary(style), onPress: ignore }),
      Button({ key: 'cancel-new', label: 'Cancel', ...look, onPress: ignore }),
    ],
  });
}

function draftView(style: Style, board: BoardSnapshot, draft: TaskDraft): ChildNode[] {
  const { Text, Input, Select } = style.el;
  return [
    section(style, [
      Text({ ...textStyle(style, 'heading'), children: ['New task'] }),
      Input({
        key: NEW_TITLE_KEY,
        label: 'Title',
        placeholder: 'What needs doing?',
        value: draft.title,
        submitLabel: 'create',
        autoFocus: true,
        onInput: ignore,
        onSubmit: ignore,
      }),
      Select({ ...choice(NEW_PRIORITY_KEY, 'Priority', PRIORITIES), value: draft.priority }),
      Select({ ...choice(NEW_STATE_KEY, 'State', newTaskStates(board)), value: draft.state }),
      caption(
        style,
        'The server assigns the ID. Add the description afterwards with Edit with Claude.',
      ),
      draftButtons(style),
    ]),
  ];
}

export function renderPane(el: Elements, model: PaneModel): ElementNode {
  const style: Style = {
    el,
    isRich: model.surface === 'desktop',
    hasTextScale: model.surface === 'desktop' && model.hasTextScale,
  };
  const children: ChildNode[] = [header(style, model)];
  if (model.notice) children.push(caption(style, model.notice));
  if (model.error) children.push(errorBlock(style, model.error));
  if (model.issueCount > 0) {
    children.push(
      caption(
        style,
        `${model.issueCount} part(s) of the board did not parse; ask Claude to check .tasks/.`,
      ),
    );
  }
  children.push(...bodyOf(style, model));
  return el.Box({ flexDirection: 'column', children });
}

export interface BandPlace {
  el: Elements;
  columns: number;
  below: ElementNode;
}

function bandButton(place: BandPlace, key: string, label: string): ElementNode {
  return place.el.Button({ key: `taskplanner-${key}`, label, plain: true, onPress: ignore });
}

export function renderBand(place: BandPlace, task: BandTask): ElementNode {
  const isActive = task.state === IN_PROGRESS_STATE;
  const mark = isActive ? '▶' : `${task.state} ·`;
  const due = task.recurringDue > 0 ? ` · ${task.recurringDue} recurring due` : '';
  const board = bandButton(place, 'board', 'Board');
  const buttons = isActive ? [board] : [bandButton(place, 'start', 'Start'), board];
  return bandRow(place, `${mark} ${task.id} · ${task.title}${due}`, buttons);
}

export function renderDueBand(place: BandPlace, recurringDue: number): ElementNode {
  const text = `Recurring · ${recurringDue} due`;
  return bandRow(place, text, [bandButton(place, 'board', 'Board')]);
}

export interface SetUpBandState {
  isConfirmingDismiss: boolean;
  failure: string | null;
}

export function renderSetUpBand(
  place: BandPlace,
  { isConfirmingDismiss, failure }: SetUpBandState,
): ElementNode {
  if (isConfirmingDismiss) {
    return bandRow(place, 'Never show this here again? Ask Claude to bring it back.', [
      bandButton(place, 'set-up-hide', 'Hide'),
      bandButton(place, 'set-up-keep', 'Cancel'),
    ]);
  }
  const dismiss = place.el.Button({
    key: 'taskplanner-set-up-dismiss',
    label: 'Hide',
    plain: true,
    role: 'dismiss',
    onPress: ignore,
  });
  const text = failure ? `TaskPlanner · could not hide: ${failure}` : 'TaskPlanner · no board here';
  return bandRow(place, text, [bandButton(place, 'set-up', 'Set up'), dismiss]);
}

function bandRow(
  { el, columns, below }: BandPlace,
  text: string,
  buttons: ElementNode[],
): ElementNode {
  const width = Math.max(MIN_LABEL_WIDTH, columns - BAND_BUTTON_ROOM * buttons.length);
  const label = el.Text({ dimColor: true, children: [truncate(text, width)] });
  return el.Box({
    flexDirection: 'column',
    children: [
      below,
      el.Box({ flexDirection: 'row', columnGap: 1, children: [label, ...buttons] }),
    ],
  });
}
