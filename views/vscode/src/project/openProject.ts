import * as vscode from 'vscode';
import type { ConfigManager } from '../../../../src/core/config/configManager.js';
import type { Project } from './project.js';
import type { ProjectSyncResult } from './projectSync.js';
import { synchronizeTaskPlannerProject } from './projectSync.js';

const SHOW_DETAILS = 'Show details';

export async function openProject(project: Project, log: vscode.OutputChannel): Promise<void> {
  project.configManager.load();
  reportConfigDiagnostics(project.configManager, log);
  synchronizeManagedFiles(project, log);
  await project.taskStore.reloadAsync();
}

function synchronizeManagedFiles(project: Project, log: vscode.OutputChannel): void {
  const { workspaceRoot, configManager, installedVersion } = project;
  try {
    const result = synchronizeTaskPlannerProject(workspaceRoot, configManager, installedVersion);
    reportSynchronization(result, installedVersion, log);
  } catch (error) {
    log.appendLine(`TaskPlanner managed-file synchronization failed: ${error}`);
    void vscode.window.showWarningMessage(
      `TaskPlanner managed-file synchronization failed: ${error}`,
    );
  }
}

function reportSynchronization(
  { synchronized, status, storedVersion, installedVersion }: ProjectSyncResult,
  extensionVersion: string,
  log: vscode.OutputChannel,
): void {
  if (synchronized) {
    log.appendLine(`Synchronized managed project files for TaskPlanner ${installedVersion}.`);
  } else if (status === 'installed-older') {
    const message = `TaskPlanner ${extensionVersion} is older than this project's ${storedVersion}; managed files were not downgraded.`;
    log.appendLine(message);
    void vscode.window.showWarningMessage(message);
  }
}

function reportConfigDiagnostics(configManager: ConfigManager, log: vscode.OutputChannel): void {
  const messages = configManager.getDiagnostics().map(({ message }) => message);
  const [first] = messages;
  if (first === undefined) return;

  messages.forEach((message) => log.appendLine(`[config] ${message}`));
  const summary =
    messages.length === 1
      ? first
      : `${messages.length} problems in .tasks/config.json; defaults were used where needed.`;
  void vscode.window.showWarningMessage(`TaskPlanner: ${summary}`, SHOW_DETAILS).then((choice) => {
    if (choice === SHOW_DETAILS) log.show(true);
  });
}
