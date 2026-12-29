import * as vscode from 'vscode';
import { RUN_LOG_FILE } from '../../../../src/core/parser/runLog.js';
import { checkAndPromptDuplicateConflicts } from '../commands/resolveConflicts.js';
import { getTaskDirectory } from '../config/extensionConfig.js';
import type { Project } from '../project/project.js';

const RELOAD_DELAY_MS = 300;

export function createFileWatcher(project: Project, log: vscode.OutputChannel): vscode.Disposable {
  const boardFiles = `${getTaskDirectory()}/{*.md,config.json,${RUN_LOG_FILE}}`;
  const watcher = vscode.workspace.createFileSystemWatcher(
    new vscode.RelativePattern(project.workspaceRoot, boardFiles),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scheduleReload = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void reload(project, log), RELOAD_DELAY_MS);
  };
  const disposables = [
    watcher.onDidChange(scheduleReload),
    watcher.onDidCreate(scheduleReload),
    watcher.onDidDelete(scheduleReload),
    watcher,
  ];
  return {
    dispose: () => {
      clearTimeout(timer);
      disposables.forEach((disposable) => disposable.dispose());
    },
  };
}

async function reload(
  { configManager, taskStore }: Project,
  log: vscode.OutputChannel,
): Promise<void> {
  try {
    configManager.load({ persistMigration: false });
    await taskStore.reloadAsync();
    await checkAndPromptDuplicateConflicts(taskStore);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.appendLine(`[TaskPlanner] Reload failed after .tasks change: ${message}`);
  }
}
