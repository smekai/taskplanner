import type { TaskListSortBy } from '../../../../../src/core/filter/taskFilter.js';
import type { TaskFilter } from '../../../../../src/core/model/messages.js';

export type FormValues = Record<string, string | undefined>;

export type SharedMessage =
  | { type: 'openParseWarningFile'; fileName: string; line: number }
  | { type: 'dismissParseWarnings' }
  | { type: 'implementWithAi'; taskId: string };

export type KanbanMessage =
  | SharedMessage
  | { type: 'showAll'; stateName: string }
  | { type: 'showCompleted' }
  | { type: 'moveTask'; taskId: string; targetState: string }
  | { type: 'openTask'; taskId: string }
  | { type: 'addTask'; stateName: string }
  | { type: 'sortBy'; sortBy: TaskListSortBy }
  | { type: 'search'; query: string };

export type TaskListMessage =
  | SharedMessage
  | { type: 'applyFilter'; filter: TaskFilter; sortBy: TaskListSortBy }
  | { type: 'showAll'; groupLabel: string }
  | { type: 'toggleGroup'; groupLabel: string }
  | { type: 'expandGroup'; groupLabel: string }
  | { type: 'viewTask'; taskId: string }
  | { type: 'moveTask'; taskId: string; targetState: string; targetIndex: number }
  | { type: 'reorderTask'; taskId: string; newIndex: number };

export type TaskDetailMessage =
  | SharedMessage
  | { type: 'changeStatus'; taskId: string; targetState: string }
  | { type: 'saveTask'; taskId: string; changes: FormValues; goBack: boolean }
  | { type: 'openInEditor'; taskId: string };

export type WelcomeMessage = { type: 'command'; command: string };

export type TaskPanelMessage = TaskListMessage | TaskDetailMessage | WelcomeMessage;

export type MessageHandlers<Message extends { type: string }> = {
  [Type in Message['type']]: (message: Extract<Message, { type: Type }>) => void;
};

export type TaskDetailReply = { type: 'saveSettled'; isSaved: boolean };

export interface ViewId {
  slot: 'list' | 'kanban' | 'detail';
  item?: string;
}

export interface TaskListPageData {
  view: ViewId;
  groupBy: NonNullable<TaskFilter['groupBy']>;
  sortBy: TaskListSortBy;
  status: string;
  tag: string;
}

export interface TaskDetailPageData {
  view: ViewId;
  taskId: string;
  saved: FormValues;
}
