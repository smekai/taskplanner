import * as vscode from 'vscode';
import { findTaskLineNumber } from '../../../../src/core/parser/taskParser.js';
import type { Project } from '../project/project.js';

export function registerOpenTaskCommand(context: vscode.ExtensionContext, project: Project): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('taskplanner.openTask', async (item?: string) => {
      if (typeof item === 'string') await openTask(item, project);
    }),
  );
}

async function openTask(taskId: string, { taskStore, fileStore }: Project): Promise<void> {
  const found = taskStore.findTask(taskId);
  if (!found) {
    void vscode.window.showErrorMessage(`Task ${taskId} not found.`);
    return;
  }
  const state = taskStore.config.states.find(({ name }) => name === found.stateName);
  if (!state) return;

  const lineNumber = findTaskLineNumber(fileStore.readRawContent(state), taskId);
  const doc = await vscode.workspace.openTextDocument(fileStore.getStateFilePath(state));
  const editor = await vscode.window.showTextDocument(doc);
  const position = new vscode.Position(lineNumber - 1, 0);
  editor.selection = new vscode.Selection(position, position);
  editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenter);
}
