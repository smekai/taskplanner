import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Priority } from '../../../src/core/model/task.js';
import type { OpenedBoard } from '../../../src/core/store/openBoard.js';
import { openBoard } from '../../../src/core/store/openBoard.js';
import { registerCreateTaskCommand } from '../src/commands/createTask.js';
import { registerMoveTaskCommand } from '../src/commands/moveTask.js';

const host = vi.hoisted(() => ({
  commands: new Map<string, (argument?: string) => Promise<void>>(),
  showInputBox: vi.fn(),
  showQuickPick: vi.fn(),
  showErrorMessage: vi.fn(),
  showInformationMessage: vi.fn(),
}));

vi.mock('vscode', () => ({
  window: host,
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => host.commands.set(id, run),
  },
}));

type Pick = { label: string };

describe('the task commands', () => {
  let tasksDir: string;
  let board: OpenedBoard;

  beforeEach(() => {
    vi.resetAllMocks();
    tasksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-commands-'));
    board = openBoard(tasksDir, { initialize: true });
    const context = { subscriptions: [] } as never;
    const project = { ...board, tasksDir, workspaceRoot: tasksDir, installedVersion: '3.2.0' };
    registerCreateTaskCommand(context, project);
    registerMoveTaskCommand(context, project);
  });

  afterEach(() => {
    fs.rmSync(tasksDir, { recursive: true, force: true, maxRetries: 5 });
  });

  describe('create', () => {
    it('makes a task from the answers, without stray spaces and empty tags', async () => {
      // Arrange
      type(' Title ', 'Text ', 'a, b,,', ' ann ');
      pick('P1');

      // Act
      await run('taskplanner.createTaskInState', 'Next');

      // Assert
      expect(tasksIn('Next')).toMatchObject([
        { title: 'Title', description: 'Text', priority: 'P1', tags: ['a', 'b'], assignee: 'ann' },
      ]);
    });

    it('makes a task when only the title and the priority are given', async () => {
      // Arrange
      type('Title');
      pick('P3');

      // Act
      await run('taskplanner.createTask');

      // Assert
      const [task] = tasksIn('Backlog');
      expect(task).toMatchObject({ title: 'Title', description: '', tags: [] });
      expect(task).not.toHaveProperty('assignee', '');
    });

    it.each([
      ['title', []],
      ['priority', ['Title', 'Text']],
    ])('makes nothing when the user closes the %s question', async (_question, answers) => {
      type(...answers);

      await run('taskplanner.createTask');

      expect(tasksIn('Backlog')).toEqual([]);
    });

    it('says why when the task cannot be created', async () => {
      // Arrange
      type('Title', 'a\n---\nb');
      pick('P1');

      // Act
      await run('taskplanner.createTask');

      // Assert
      expect(host.showErrorMessage).toHaveBeenCalledOnce();
      expect(tasksIn('Backlog')).toEqual([]);
    });
  });

  describe('move', () => {
    beforeEach(() => {
      const task = { title: 'Task', priority: Priority.P2, tags: [], description: '' };
      board.taskStore.createTask(task, 'Backlog');
    });

    it('asks for the task when none is given, then for the state', async () => {
      pick('TASK-001', 'Next');

      await run('taskplanner.moveTask');

      expect(tasksIn('Next')).toMatchObject([{ id: 'TASK-001' }]);
    });

    it('offers only the states the task may go to', async () => {
      await run('taskplanner.moveTask', 'TASK-001');

      const [states] = host.showQuickPick.mock.calls[0] as [Pick[]];
      expect(states.map(({ label }) => label)).toEqual(['Next', 'In Progress', 'Done', 'Rejected']);
    });

    it('says so when the task disappears while the user chooses', async () => {
      // Arrange
      host.showQuickPick.mockImplementation((states: Pick[]) => {
        openBoard(tasksDir).taskStore.deleteTask('TASK-001');
        return Promise.resolve(states[0]);
      });

      // Act
      await run('taskplanner.moveTask', 'TASK-001');

      // Assert
      expect(host.showErrorMessage).toHaveBeenCalledOnce();
      expect(host.showInformationMessage).not.toHaveBeenCalled();
    });

    it('does nothing when the user closes the list of states', async () => {
      await run('taskplanner.moveTask', 'TASK-001');

      expect(tasksIn('Backlog')).toHaveLength(1);
    });
  });

  function run(command: string, argument?: string) {
    return host.commands.get(command)!(argument);
  }

  function type(...answers: string[]) {
    answers.forEach((answer) => host.showInputBox.mockResolvedValueOnce(answer));
  }

  function pick(...labels: string[]) {
    labels.forEach((label) =>
      host.showQuickPick.mockImplementationOnce((picks: Pick[]) =>
        Promise.resolve(picks.find((candidate) => candidate.label.startsWith(label))),
      ),
    );
  }

  function tasksIn(stateName: string) {
    return openBoard(tasksDir).taskStore.getTasksByState(stateName);
  }
});
