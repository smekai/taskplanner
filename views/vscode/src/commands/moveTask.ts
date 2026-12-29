import * as vscode from 'vscode';
import { placementRefusal } from '../../../../src/core/model/state.js';
import type { FoundTask } from '../../../../src/core/store/boardContents.js';
import type { TaskStore } from '../../../../src/core/store/taskStore.js';
import { errorMessage } from '../../../../src/core/util/errors.js';
import type { Project } from '../project/project.js';

export function registerMoveTaskCommand(context: vscode.ExtensionContext, project: Project): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('taskplanner.moveTask', async (item?: string) => {
      const taskId = typeof item === 'string' ? item : await pickTaskId(project.taskStore);
      if (taskId) await moveTask(taskId, project);
    }),
  );
}

async function pickTaskId(taskStore: TaskStore): Promise<string | undefined> {
  const picks = [...taskStore.getAllTasks()].flatMap(([stateName, tasks]) =>
    tasks.map(({ id, title, priority }) => ({
      label: `${id}: ${title}`,
      description: `[${priority}] in ${stateName}`,
      taskId: id,
    })),
  );
  if (picks.length === 0) {
    void vscode.window.showInformationMessage('No tasks to move.');
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(picks, { placeHolder: 'Select task to move' });
  return picked?.taskId;
}

async function moveTask(taskId: string, { taskStore }: Project): Promise<void> {
  const found = taskStore.findTask(taskId);
  if (!found) {
    void vscode.window.showErrorMessage(`Task ${taskId} not found.`);
    return;
  }
  const target = await pickTargetState(found, taskStore);
  if (!target) return;
  try {
    if (!taskStore.moveTask(taskId, target)) throw new Error('it is no longer there.');
    void vscode.window.showInformationMessage(
      `Moved ${taskId} from ${found.stateName} to ${target}`,
    );
  } catch (error) {
    void vscode.window.showErrorMessage(`Failed to move ${taskId}: ${errorMessage(error)}`);
  }
}

async function pickTargetState(
  { task, stateName }: FoundTask,
  taskStore: TaskStore,
): Promise<string | undefined> {
  const targets = taskStore.config.states
    .filter(({ name }) => name !== stateName && !placementRefusal(task, name))
    .map(({ name }) => ({ label: name }));
  const picked = await vscode.window.showQuickPick(targets, {
    placeHolder: `Move ${task.id} from ${stateName} to...`,
  });
  return picked?.label;
}
