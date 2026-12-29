import * as vscode from 'vscode';
import { composeImplementationPrompt, startsWithPlanning } from '../ai/promptComposer.js';
import { sendPrompt } from '../ai/sendPrompt.js';
import type { Project } from '../project/project.js';
import { currentAiTool } from './aiProvider.js';

export function registerImplementWithAiCommand(
  context: vscode.ExtensionContext,
  project: Project,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('taskplanner.implementWithAi', async (taskId?: string) => {
      if (typeof taskId === 'string') await implementWithAi(taskId, context, project);
    }),
  );
}

async function implementWithAi(
  taskId: string,
  context: vscode.ExtensionContext,
  { taskStore }: Project,
): Promise<void> {
  const found = taskStore.findTask(taskId);
  if (!found) {
    void vscode.window.showErrorMessage(`Task ${taskId} not found.`);
    return;
  }
  const { task, stateName } = found;
  await sendPrompt(currentAiTool(), {
    context,
    prompt: composeImplementationPrompt(task, stateName, taskStore.config),
    isPlanFirst: startsWithPlanning(task, taskStore.config),
    workspacePath: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
  });
}
