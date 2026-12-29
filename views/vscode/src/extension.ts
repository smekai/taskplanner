import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { ConfigManager } from '../../../src/core/config/configManager.js';
import { FileStore } from '../../../src/core/store/fileStore.js';
import { TaskStore } from '../../../src/core/store/taskStore.js';
import { scheduleAiInstructionSyncPrompt } from './aiInstructionSyncPrompt.js';
import {
  registerAiProviderOnboarding,
  registerConfigureAiProviderCommand,
} from './commands/aiProvider.js';
import { registerCreateTaskCommand } from './commands/createTask.js';
import { registerImplementWithAiCommand } from './commands/implementWithAi.js';
import { registerInitAiCommand } from './commands/initAi.js';
import { registerInitCommand } from './commands/initProject.js';
import { registerMoveTaskCommand } from './commands/moveTask.js';
import { registerOpenTaskCommand } from './commands/openTask.js';
import {
  checkAndPromptDuplicateConflicts,
  registerResolveConflictsCommand,
} from './commands/resolveConflicts.js';
import { registerSetupCommand } from './commands/setup.js';
import { getTaskDirectory } from './config/extensionConfig.js';
import { openProject } from './project/openProject.js';
import type { Project } from './project/project.js';
import { KanbanPanel } from './views/webview/kanbanPanel.js';
import { TaskListViewProvider } from './views/webview/taskListPanel.js';
import { createFileWatcher } from './watchers/fileWatcher.js';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) return;

  const project = projectIn(workspaceFolder.uri.fsPath, context);
  const log = vscode.window.createOutputChannel('TaskPlanner');
  context.subscriptions.push(log);

  const isInitialized = fs.existsSync(project.tasksDir);
  void vscode.commands.executeCommand('setContext', 'taskplanner:initialized', isInitialized);
  if (isInitialized) {
    await openProject(project, log);
    void checkAndPromptDuplicateConflicts(project.taskStore);
    scheduleAiInstructionSyncPrompt(context, project.workspaceRoot, project.tasksDir);
  }

  registerTaskList(context, project);
  registerCommands(context, project);
  registerAiProviderOnboarding(context, isInitialized);
  context.subscriptions.push(createFileWatcher(project, log));
  registerCursorPlugin(context);
}

function projectIn(workspaceRoot: string, context: vscode.ExtensionContext): Project {
  const tasksDir = path.join(workspaceRoot, getTaskDirectory());
  const configManager = new ConfigManager(tasksDir);
  const fileStore = new FileStore(tasksDir);
  return {
    workspaceRoot,
    tasksDir,
    installedVersion: String(context.extension.packageJSON.version ?? ''),
    configManager,
    fileStore,
    taskStore: new TaskStore(configManager, fileStore),
  };
}

function registerTaskList(
  context: vscode.ExtensionContext,
  { tasksDir, configManager, taskStore }: Project,
): void {
  const taskList = new TaskListViewProvider(taskStore, configManager, () =>
    fs.existsSync(tasksDir),
  );
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(TaskListViewProvider.viewType, taskList),
    vscode.workspace.onDidChangeConfiguration((event) => {
      const settings = ['taskplanner.sortBy', 'taskplanner.groupBy'];
      if (!settings.some((setting) => event.affectsConfiguration(setting))) return;
      taskList.refresh();
      KanbanPanel.refreshIfOpen();
    }),
    vscode.commands.registerCommand('taskplanner.openTaskList', focusTaskList),
    vscode.commands.registerCommand('taskplanner.viewTask', (taskId: string) => {
      taskList.showTask(taskId);
      focusTaskList();
    }),
  );
}

function focusTaskList(): void {
  void vscode.commands.executeCommand('taskplanner.taskView.focus');
}

function registerCommands(context: vscode.ExtensionContext, project: Project): void {
  const { configManager, taskStore, installedVersion } = project;
  registerInitCommand(context, project);
  registerInitAiCommand(context, configManager, installedVersion);
  registerSetupCommand(context, project);
  registerCreateTaskCommand(context, project);
  registerMoveTaskCommand(context, project);
  registerOpenTaskCommand(context, project);
  registerResolveConflictsCommand(context, taskStore);
  registerImplementWithAiCommand(context, project);
  registerConfigureAiProviderCommand(context);
  context.subscriptions.push(
    vscode.commands.registerCommand('taskplanner.refresh', async () => {
      configManager.load();
      await taskStore.reloadAsync();
    }),
    vscode.commands.registerCommand('taskplanner.openKanban', () => {
      KanbanPanel.createOrShow(taskStore, configManager);
    }),
  );
}

interface CursorApi {
  cursor?: { plugins?: { registerPath?: (pluginDir: string) => void } };
}

function registerCursorPlugin({ extensionPath }: vscode.ExtensionContext): void {
  const pluginDir = path.join(extensionPath, 'views', 'cursor');
  if (!fs.existsSync(pluginDir)) return;
  try {
    (vscode as CursorApi).cursor?.plugins?.registerPath?.(pluginDir);
  } catch {
    return;
  }
}
