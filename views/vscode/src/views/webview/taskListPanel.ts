import * as vscode from 'vscode';
import type { ConfigManager } from '../../../../../src/core/config/configManager.js';
import type { TaskListSortBy } from '../../../../../src/core/filter/taskFilter.js';
import { groupTasks } from '../../../../../src/core/filter/taskFilter.js';
import type { GroupBy, TaskFilter } from '../../../../../src/core/model/messages.js';
import type { TaskStore } from '../../../../../src/core/store/taskStore.js';
import { getGroupBy, getSortBy, setGroupBy, setSortBy } from '../../config/extensionConfig.js';
import { watchDueFlags } from './dueClock.js';
import { dispatchMessage, sharedHandlers } from './messageHandlers.js';
import type {
  MessageHandlers,
  TaskDetailMessage,
  TaskDetailReply,
  TaskPanelMessage,
} from './messages.js';
import { errorMessage } from '../../../../../src/core/util/errors.js';
import { ParseWarnings } from './parseWarnings.js';
import { reportErrors } from './reportErrors.js';
import { taskDetailHtml } from './taskDetailHtml.js';
import { taskListHtml } from './taskListHtml.js';
import { taskUpdatesFrom } from './taskUpdates.js';
import { welcomeHtml } from './welcomeHtml.js';

type SaveTaskMessage = Extract<TaskDetailMessage, { type: 'saveTask' }>;

const DEFAULT_GROUP_BY: GroupBy = 'status';

export class TaskListViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'taskplanner.taskView';

  private readonly warnings: ParseWarnings;
  private readonly handlers: MessageHandlers<TaskPanelMessage>;
  private view?: vscode.WebviewView;
  private filter: TaskFilter = { groupBy: DEFAULT_GROUP_BY };
  private sortBy: TaskListSortBy = 'priority';
  private readonly showAllForGroup = new Set<string>();
  private readonly toggledGroups = new Set<string>();
  private activeTaskId: string | null = null;
  private disposables: { dispose: () => void }[] = [];

  constructor(
    private readonly taskStore: TaskStore,
    private readonly configManager: ConfigManager,
    private readonly isInitialized: () => boolean,
  ) {
    this.warnings = new ParseWarnings(taskStore, configManager);
    this.handlers = this.messageHandlers();
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.onDidReceiveMessage((message: TaskPanelMessage) =>
      reportErrors(() => dispatchMessage(this.handlers, message)),
    );
    view.onDidChangeVisibility(() => {
      if (view.visible) this.update();
    });
    view.onDidDispose(() => this.release());

    this.disposables = [
      this.taskStore.onDidChange(() => this.updateListIfVisible()),
      watchDueFlags(
        () => [...this.taskStore.getAllTasks().values()].flat(),
        () => this.updateListIfVisible(),
      ),
    ];
    this.refresh();
  }

  public refresh(): void {
    this.sortBy = getSortBy();
    this.filter.groupBy = getGroupBy();
    this.update();
  }

  public showTask(taskId: string): void {
    this.activeTaskId = taskId;
    this.update();
  }

  private release(): void {
    this.disposables.forEach((disposable) => disposable.dispose());
    this.disposables = [];
    delete this.view;
  }

  private messageHandlers(): MessageHandlers<TaskPanelMessage> {
    return {
      ...sharedHandlers(this.warnings, () => this.update()),
      applyFilter: ({ filter, sortBy }) => this.applyFilter(filter, sortBy),
      showAll: ({ groupLabel }) => {
        this.showAllForGroup.add(groupLabel);
        this.update();
      },
      toggleGroup: ({ groupLabel }) => this.toggleGroup(groupLabel),
      expandGroup: ({ groupLabel }) => this.toggleGroup(groupLabel),
      viewTask: ({ taskId }) => this.showTask(taskId),
      changeStatus: ({ taskId, targetState }) => {
        this.taskStore.moveTask(taskId, targetState);
      },
      moveTask: ({ taskId, targetState, targetIndex }) => {
        this.taskStore.moveTask(taskId, targetState, targetIndex);
      },
      reorderTask: ({ taskId, newIndex }) => {
        this.taskStore.reorderTaskToIndex(taskId, newIndex);
      },
      saveTask: (message) => this.saveTask(message),
      openInEditor: ({ taskId }) => {
        void vscode.commands.executeCommand('taskplanner.openTask', taskId);
      },
      command: ({ command }) => {
        void vscode.commands.executeCommand(command);
      },
    };
  }

  private saveTask({ taskId, changes, goBack }: SaveTaskMessage): void {
    try {
      this.applyChanges(taskId, changes);
    } catch (error) {
      this.reply({ type: 'saveSettled', isSaved: false });
      void this.offerToDiscard(taskId, errorMessage(error));
      return;
    }
    if (goBack) this.leaveTask();
    else this.reply({ type: 'saveSettled', isSaved: true });
  }

  private applyChanges(taskId: string, changes: SaveTaskMessage['changes']): void {
    if (Object.keys(changes).length === 0) return;
    const saved = this.taskStore.updateTask(taskId, taskUpdatesFrom(changes));
    if (!saved) throw new Error('the task is no longer on the board.');
  }

  private reply(message: TaskDetailReply): void {
    void this.view?.webview.postMessage(message);
  }

  private async offerToDiscard(taskId: string, reason: string): Promise<void> {
    const discard = 'Discard and go back';
    const choice = await vscode.window.showErrorMessage(
      `${taskId} was not saved: ${reason}`,
      discard,
    );
    if (choice === discard && this.activeTaskId === taskId) this.leaveTask();
  }

  private leaveTask(): void {
    this.activeTaskId = null;
    this.update();
  }

  private applyFilter(filter: TaskFilter, sortBy: TaskListSortBy): void {
    if (this.filter.groupBy !== filter.groupBy) void setGroupBy(filter.groupBy ?? DEFAULT_GROUP_BY);
    if (this.sortBy !== sortBy) void setSortBy(sortBy);
    this.filter = filter;
    this.sortBy = sortBy;
    this.showAllForGroup.clear();
    this.update();
  }

  private toggleGroup(label: string): void {
    if (!this.toggledGroups.delete(label)) this.toggledGroups.add(label);
    this.update();
  }

  private updateListIfVisible(): void {
    if (this.view?.visible && !this.activeTaskId) this.update();
  }

  private update(): void {
    if (this.view) this.view.webview.html = this.html(this.view.webview);
  }

  private html(webview: vscode.Webview): string {
    if (!this.isInitialized()) return welcomeHtml(webview);
    return this.taskHtml(webview) ?? this.listHtml(webview);
  }

  private taskHtml(webview: vscode.Webview): string | null {
    const found = this.activeTaskId ? this.taskStore.findTask(this.activeTaskId) : null;
    if (!found) {
      this.activeTaskId = null;
      return null;
    }
    return taskDetailHtml({
      webview,
      ...found,
      states: this.configManager.get().states,
      parseWarningBanner: this.warnings.banner(),
    });
  }

  private listHtml(webview: vscode.Webview): string {
    const { filter, sortBy, toggledGroups } = this;
    const { states, tags: configTags } = this.configManager.get();
    const { groupBy = DEFAULT_GROUP_BY } = filter;
    const tasksByState = this.taskStore.getAllTasks();
    return taskListHtml({
      webview,
      groups: groupTasks(tasksByState, states, groupBy, {
        filter,
        sortBy,
        shownWhole: this.showAllForGroup,
      }),
      groupBy,
      states,
      configTags,
      tasksByState,
      filter,
      sortBy,
      toggledGroups,
      parseWarningBanner: this.warnings.banner(),
    });
  }
}
