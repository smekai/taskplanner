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
  const summary = model.isLoading
    ? 'Refreshing…'
    : model.board
      ? countsLine(model.board)
      : 'Markdown tasks in .tasks/';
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
      caption(style, summary),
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

function listView(style: Style, model: PaneModel, board: BoardSnapshot): ChildNode[] {
  const state = stateNamed(board, model.tab);
  const rows: ChildNode[] = [];
  if (!state) {
    rows.push(caption(style, 'This board has no states.'));
  } else if (state.tasks.length === 0 && board.deferredStates?.includes(state.name)) {
    rows.push(caption(style, `Loading ${state.name}…`));
  } else if (state.tasks.length === 0) {
    rows.push(caption(style, `No tasks in ${state.name}.`));
  } else {
    rows.push(
      ...state.tasks.map((task) =>
        style.isRich ? card(style, task) : plainRow(style, task, model.columns),
      ),
    );
    if (state.hasMore) {
      rows.push(
        style.el.Box({
          flexDirection: 'row',
          columnGap: 2,
          children: [
            caption(style, `Showing ${state.tasks.length} of ${state.totalCount}.`),
            style.el.Button({
              key: 'show-all',
              label: `Show all ${state.totalCount}`,
              ...chrome(style),
              onPress: ignore,
            }),
          ],
        }),
      );
    }
  }
  return [
    tabs(style, board, model.tab),
    style.el.Box({
      flexDirection: 'column',
      rowGap: style.isRich ? 1 : 0,
      marginTop: 1,
      children: rows,
    }),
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

function moveButtons(style: Style, board: BoardSnapshot, state: string): ElementNode[] {
  return moveTargets(board, state).map((target, index) =>
    style.el.Button({
      key: moveKey(board, target),
      label: target,
      ...digitHotkey(index),
      ...chrome(style),
      onPress: ignore,
    }),
  );
}

function detailView(
  style: Style,
  board: BoardSnapshot | null,
  detail: TaskDetail,
  canAct: boolean,
): ChildNode[] {
  const commands: ChildNode[] = [
    style.el.Button({
      key: 'back',
      label: 'Back',
      hotkey: 'b',
      plain: true,
      onPress: ignore,
    }),
  ];
  if (canAct && !isCompletedState(detail.state)) {
    commands.push(
      style.el.Button({
        key: 'start',
        label: 'Start with Claude',
        hotkey: 's',
        ...chrome(style),
        ...(style.isRich ? { variant: 'primary' as const } : {}),
        onPress: ignore,
      }),
    );
  }
  if (canAct) {
    commands.push(
      style.el.Button({
        key: 'edit',
        label: 'Edit with Claude',
        hotkey: 'e',
        ...chrome(style),
        onPress: ignore,
      }),
    );
  }
  const moves = board && canAct ? moveButtons(style, board, detail.state) : [];
  const moveSection: ChildNode[] =
    moves.length === 0
      ? []
      : [
          style.el.Box({
            flexDirection: 'column',
            children: [
              caption(style, `Move to another state (now ${detail.state}):`),
              style.el.Box({
                flexDirection: 'row',
                flexWrap: 'wrap',
                columnGap: style.isRich ? 1 : 2,
                rowGap: style.isRich ? 1 : 0,
                children: moves,
              }),
            ],
          }),
        ];
  const body = style.isRich ? detail.body : detail.text;
  return [
    style.el.Box({
      flexDirection: 'column',
      rowGap: style.isRich ? 1 : 0,
      marginTop: 1,
      children: [
        style.el.Box({ flexDirection: 'row', flexWrap: 'wrap', columnGap: 2, children: commands }),
        ...detailHeading(style, detail),
        ...moveSection,
      ],
    }),
    style.el.Box({
      flexDirection: 'column',
      marginTop: 1,
      children: body
        ? [style.el.Markdown({ key: 'task-markdown', text: body })]
        : [caption(style, 'No description yet.')],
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
        ...(style.isRich ? { variant: 'primary' as const } : {}),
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

function draftView(style: Style, board: BoardSnapshot, draft: TaskDraft): ChildNode[] {
  const states = newTaskStates(board);
  return [
    style.el.Box({
      flexDirection: 'column',
      rowGap: style.isRich ? 1 : 0,
      marginTop: 1,
      children: [
        style.el.Text({ ...textStyle(style, 'heading'), children: ['New task'] }),
        style.el.Input({
          key: NEW_TITLE_KEY,
          label: 'Title',
          placeholder: 'What needs doing?',
          value: draft.title,
          submitLabel: 'create',
          autoFocus: true,
          onInput: ignore,
          onSubmit: ignore,
        }),
        style.el.Select({
          key: NEW_PRIORITY_KEY,
          label: 'Priority',
          options: PRIORITIES.map((priority) => ({ value: priority, label: priority })),
          value: draft.priority,
          onSelect: ignore,
        }),
        style.el.Select({
          key: NEW_STATE_KEY,
          label: 'State',
          options: states.map((state) => ({ value: state, label: state })),
          value: draft.state,
          onSelect: ignore,
        }),
        caption(
          style,
          'The server assigns the ID. Add the description afterwards with Edit with Claude.',
        ),
        style.el.Box({
          flexDirection: 'row',
          columnGap: 2,
          children: [
            style.el.Button({
              key: 'create-task',
              label: 'Create',
              ...chrome(style),
              ...(style.isRich ? { variant: 'primary' as const } : {}),
              onPress: ignore,
            }),
            style.el.Button({
              key: 'cancel-new',
              label: 'Cancel',
              ...chrome(style),
              onPress: ignore,
            }),
          ],
        }),
      ],
    }),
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

export function renderBand(
  el: Elements,
  task: BandTask,
  columns: number,
  below: ElementNode,
): ElementNode {
  const isActive = task.state === IN_PROGRESS_STATE;
  const buttons: ElementNode[] = [];
  if (!isActive) {
    buttons.push(
      el.Button({ key: 'taskplanner-start', label: 'Start', plain: true, onPress: ignore }),
    );
  }
  buttons.push(
    el.Button({ key: 'taskplanner-board', label: 'Board', plain: true, onPress: ignore }),
  );
  const due = task.recurringDue > 0 ? ` · ${task.recurringDue} recurring due` : '';
  return bandRow(
    el,
    `${isActive ? '▶' : `${task.state} ·`} ${task.id} · ${task.title}${due}`,
    buttons,
    columns,
    below,
  );
}

export function renderDueBand(
  el: Elements,
  recurringDue: number,
  columns: number,
  below: ElementNode,
): ElementNode {
  const board = el.Button({
    key: 'taskplanner-board',
    label: 'Board',
    plain: true,
    onPress: ignore,
  });
  return bandRow(el, `Recurring · ${recurringDue} due`, [board], columns, below);
}

export interface SetUpBandState {
  isConfirmingDismiss: boolean;
  failure: string | null;
}

export function renderSetUpBand(
  el: Elements,
  columns: number,
  below: ElementNode,
  state: SetUpBandState,
): ElementNode {
  if (state.isConfirmingDismiss) {
    const hide = el.Button({
      key: 'taskplanner-set-up-hide',
      label: 'Hide',
      plain: true,
      onPress: ignore,
    });
    const keep = el.Button({
      key: 'taskplanner-set-up-keep',
      label: 'Cancel',
      plain: true,
      onPress: ignore,
    });
    return bandRow(
      el,
      'Never show this here again? Ask Claude to bring it back.',
      [hide, keep],
      columns,
      below,
    );
  }
  const setUp = el.Button({
    key: 'taskplanner-set-up',
    label: 'Set up',
    plain: true,
    onPress: ignore,
  });
  const dismiss = el.Button({
    key: 'taskplanner-set-up-dismiss',
    label: 'Hide',
    plain: true,
    role: 'dismiss',
    onPress: ignore,
  });
  const text = state.failure
    ? `TaskPlanner · could not hide: ${state.failure}`
    : 'TaskPlanner · no board here';
  return bandRow(el, text, [setUp, dismiss], columns, below);
}

function bandRow(
  el: Elements,
  text: string,
  buttons: ElementNode[],
  columns: number,
  below: ElementNode,
): ElementNode {
  const label = truncate(
    text,
    Math.max(MIN_LABEL_WIDTH, columns - BAND_BUTTON_ROOM * buttons.length),
  );
  return el.Box({
    flexDirection: 'column',
    children: [
      below,
      el.Box({
        flexDirection: 'row',
        columnGap: 1,
        children: [el.Text({ dimColor: true, children: [label] }), ...buttons],
      }),
    ],
  });
}
