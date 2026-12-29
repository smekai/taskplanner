import * as vscode from 'vscode';
import { placementRefusal } from '../../../../src/core/model/state.js';
import { FoundTask } from '../../../../src/core/store/boardContents.js';
import { TaskStore } from '../../../../src/core/store/taskStore.js';
import { Project } from '../project/project.js';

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
    vscode.window.showInformationMessage('No tasks to move.');
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(picks, { placeHolder: 'Select task to move' });
  return picked?.taskId;
}

async function moveTask(taskId: string, { taskStore }: Project): Promise<void> {
  const found = taskStore.findTask(taskId);
  if (!found) {
    vscode.window.showErrorMessage(`Task ${taskId} not found.`);
    return;
  }
  const target = await pickTargetState(found, taskStore);
  if (!target) return;
  try {
    if (!taskStore.moveTask(taskId, target)) throw new Error('it is no longer there.');
    vscode.window.showInformationMessage(`Moved ${taskId} from ${found.stateName} to ${target}`);
  } catch (error) {
    vscode.window.showErrorMessage(`Failed to move ${taskId}: ${(error as Error).message}`);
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
