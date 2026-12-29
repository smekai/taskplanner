import * as vscode from 'vscode';
import { STATE_NAMES } from '../../../../src/core/model/state.js';
import type { Task } from '../../../../src/core/model/task.js';
import { Priority, isPriority } from '../../../../src/core/model/task.js';
import type { Project } from '../project/project.js';

type TaskAnswers = Pick<Task, 'title' | 'description' | 'priority' | 'tags' | 'assignee'>;

const PRIORITY_DESCRIPTIONS: Record<string, string> = {
  P0: 'Blocker',
  P1: 'Critical',
  P2: 'High',
  P3: 'Medium',
  P4: 'Low',
};

export function registerCreateTaskCommand(
  context: vscode.ExtensionContext,
  project: Project,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('taskplanner.createTask', () =>
      createTask(STATE_NAMES.backlog, project),
    ),
    vscode.commands.registerCommand('taskplanner.createTaskInState', (stateName: string) =>
      createTask(stateName, project),
    ),
  );
}

async function createTask(stateName: string, { taskStore }: Project): Promise<void> {
  const answers = await askForTask(taskStore.config.priorities);
  if (!answers) return;
  try {
    const task = taskStore.createTask(answers, stateName);
    void vscode.window.showInformationMessage(`Created ${task.id}: ${task.title}`);
  } catch (error) {
    void vscode.window.showErrorMessage(`Failed to create task: ${error}`);
  }
}

async function askForTask(priorities: readonly string[]): Promise<TaskAnswers | undefined> {
  const title = await vscode.window.showInputBox({
    prompt: 'Task title',
    placeHolder: 'e.g., Implement user authentication',
    validateInput: (value) => (value.trim() ? null : 'Title is required'),
  });
  if (!title) return undefined;

  const description = await ask('Description (optional)', 'Brief description of the task');
  const priority = await askForPriority(priorities);
  if (!priority) return undefined;

  const tags = await ask('Tags (comma-separated, optional)', 'e.g., auth, backend');
  const assignee = await ask('Assignee (optional)', 'e.g., John');
  return {
    title: title.trim(),
    description,
    priority,
    tags: tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
    ...(assignee ? { assignee } : {}),
  };
}

async function ask(prompt: string, placeHolder: string): Promise<string> {
  return (await vscode.window.showInputBox({ prompt, placeHolder }))?.trim() ?? '';
}

async function askForPriority(priorities: readonly string[]): Promise<Priority | undefined> {
  const picked = await vscode.window.showQuickPick(
    priorities.map((label) => ({ label, description: PRIORITY_DESCRIPTIONS[label] ?? '' })),
    { placeHolder: 'Select priority' },
  );
  if (!picked) return undefined;
  return isPriority(picked.label) ? picked.label : Priority.P4;
}
