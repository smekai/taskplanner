import * as vscode from 'vscode';
import { getAutoInitAiFiles } from '../config/extensionConfig.js';
import type { Project } from '../project/project.js';
import { synchronizeTaskPlannerProject } from '../project/projectSync.js';
import { promptForMcpConfig } from './mcpConfigPrompt.js';

export function registerInitCommand(context: vscode.ExtensionContext, project: Project): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('taskplanner.init', async () => {
      if (!vscode.workspace.workspaceFolders?.[0]) {
        void vscode.window.showErrorMessage('No workspace folder open.');
        return;
      }
      try {
        await initialize(project);
        void vscode.window.showInformationMessage(
          'TaskPlanner initialized! Check .tasks/ directory.',
        );
      } catch (error) {
        void vscode.window.showErrorMessage(`Failed to initialize TaskPlanner: ${error}`);
      }
    }),
  );
}

async function initialize(project: Project): Promise<void> {
  const { workspaceRoot, configManager, fileStore, taskStore } = project;
  configManager.load();
  configManager.save();
  fileStore.initializeStateFiles(configManager.get());
  await taskStore.reloadAsync();
  await synchronizeFiles(project);
  await promptForMcpConfig(workspaceRoot, configManager);
  void vscode.commands.executeCommand('setContext', 'taskplanner:initialized', true);
}

async function synchronizeFiles(project: Project): Promise<void> {
  const { workspaceRoot, configManager, installedVersion } = project;
  if (!getAutoInitAiFiles()) {
    const options = { syncInstructions: false };
    synchronizeTaskPlannerProject(workspaceRoot, configManager, installedVersion, options);
    return;
  }
  const isSynchronized = await vscode.commands.executeCommand<boolean>('taskplanner.initAi');
  if (!isSynchronized) throw new Error('Managed project-file synchronization did not finish.');
}
