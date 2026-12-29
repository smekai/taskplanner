import * as vscode from 'vscode';
import type { ConfigManager } from '../../../../../src/core/config/configManager.js';
import type { TaskListSortBy } from '../../../../../src/core/filter/taskFilter.js';
import { COMPLETED_STATE_NAMES } from '../../../../../src/core/model/state.js';
import type { TaskStore } from '../../../../../src/core/store/taskStore.js';
import { buildBoardViewModel } from '../../../../../src/core/view/boardViewModel.js';
import { getSortBy, setSortBy } from '../../config/extensionConfig.js';
import { watchDueFlags } from './dueClock.js';
import { kanbanHtml } from './kanbanHtml.js';
import { dispatchMessage, sharedHandlers } from './messageHandlers.js';
import type { KanbanMessage, MessageHandlers } from './messages.js';
import { ParseWarnings } from './parseWarnings.js';
import { reportErrors } from './reportErrors.js';

export class KanbanPanel {
  private static instance: KanbanPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly warnings: ParseWarnings;
  private readonly handlers: MessageHandlers<KanbanMessage>;
  private readonly disposables: { dispose: () => void }[];
  private readonly showAllForState = new Set<string>();
  private sortBy: TaskListSortBy = getSortBy();
  private searchQuery = '';

  private constructor(
    private readonly taskStore: TaskStore,
    private readonly configManager: ConfigManager,
  ) {
    this.warnings = new ParseWarnings(taskStore, configManager);
    this.handlers = this.messageHandlers();
    this.panel = vscode.window.createWebviewPanel(
      'taskplanner.kanban',
      'Tasks: Kanban Board',
      vscode.ViewColumn.One,
      { enableScripts: true, retainContextWhenHidden: false },
    );
    this.panel.iconPath = new vscode.ThemeIcon('project');
    this.panel.webview.onDidReceiveMessage((message: KanbanMessage) =>
      reportErrors(() => dispatchMessage(this.handlers, message)),
    );
    this.panel.onDidDispose(() => this.dispose());
    this.panel.onDidChangeViewState(() => this.updateIfVisible());

    this.disposables = [
      taskStore.onDidChange(() => this.updateIfVisible()),
      watchDueFlags(
        () => [...taskStore.getAllTasks().values()].flat(),
        () => this.updateIfVisible(),
      ),
    ];
    this.update();
  }

  static createOrShow(taskStore: TaskStore, configManager: ConfigManager): void {
    if (KanbanPanel.instance) {
      KanbanPanel.instance.panel.reveal(vscode.ViewColumn.One);
      return;
    }
    KanbanPanel.instance = new KanbanPanel(taskStore, configManager);
  }

  public static refreshIfOpen(): void {
    const { instance } = KanbanPanel;
    if (!instance) return;
    instance.sortBy = getSortBy();
    instance.updateIfVisible();
  }

  private messageHandlers(): MessageHandlers<KanbanMessage> {
    return {
      ...sharedHandlers(this.warnings, () => this.update()),
      showAll: ({ stateName }) => this.showWhole([stateName]),
      showCompleted: () => this.showWhole(COMPLETED_STATE_NAMES),
      moveTask: ({ taskId, targetState }) => {
        this.taskStore.moveTask(taskId, targetState);
      },
      openTask: ({ taskId }) => {
        void vscode.commands.executeCommand('taskplanner.viewTask', taskId);
      },
      addTask: ({ stateName }) => {
        void vscode.commands.executeCommand('taskplanner.createTaskInState', stateName);
      },
      sortBy: ({ sortBy }) => this.sort(sortBy),
      search: ({ query }) => {
        this.searchQuery = query;
        this.update();
      },
    };
  }

  private showWhole(stateNames: readonly string[]): void {
    stateNames.forEach((name) => this.showAllForState.add(name));
    this.update();
  }

  private sort(sortBy: TaskListSortBy): void {
    if (sortBy !== this.sortBy) {
      this.sortBy = sortBy;
      void setSortBy(sortBy);
    }
    this.update();
  }

  private updateIfVisible(): void {
    if (this.panel.visible) this.update();
  }

  private update(): void {
    const { searchQuery, sortBy, showAllForState } = this;
    this.panel.webview.html = kanbanHtml({
      webview: this.panel.webview,
      data: buildBoardViewModel(this.taskStore, this.configManager, {
        searchQuery,
        sortBy,
        shownWhole: showAllForState,
      }),
      searchQuery,
      sortBy,
      showAllForState,
      parseWarningBanner: this.warnings.banner(),
    });
  }

  private dispose(): void {
    this.disposables.forEach((disposable) => disposable.dispose());
    KanbanPanel.instance = undefined;
  }
}
