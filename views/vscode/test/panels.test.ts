import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openBoard, OpenedBoard } from '../../../src/core/store/openBoard.js';
import { Priority } from '../../../src/core/model/task.js';
import { KanbanPanel } from '../src/views/webview/kanbanPanel.js';
import { TaskListViewProvider } from '../src/views/webview/taskListPanel.js';
import { changedFields } from '../src/views/webview/taskForm.js';

type Handler = (message: object) => void;

const host = vi.hoisted(() => ({
  showErrorMessage: vi.fn(),
  kanban: undefined as unknown,
}));

vi.mock('vscode', () => ({
  window: {
    showErrorMessage: host.showErrorMessage,
    createWebviewPanel: () => host.kanban,
  },
  workspace: { getConfiguration: () => ({ get: (_key: string, fallback: unknown) => fallback }) },
  commands: { executeCommand: vi.fn() },
  ThemeIcon: class {},
  ViewColumn: { One: 1 },
}));

describe('VS Code panels', () => {
  let tasksDir: string;
  let board: OpenedBoard;

  beforeEach(() => {
    tasksDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-panels-')), '.tasks');
    board = openBoard(tasksDir, { initialize: true });
    board.taskStore.createTask(
      { title: 'Task', priority: Priority.P2, tags: [], description: 'Text.' },
      'Backlog',
    );
    host.showErrorMessage.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    fs.rmSync(path.dirname(tasksDir), { recursive: true, force: true, maxRetries: 5 });
  });

  describe('the task form', () => {
    let page: FakeWebview;

    beforeEach(() => {
      page = fakeWebview();
      const provider = new TaskListViewProvider(board.taskStore, board.configManager, () => true);
      provider.resolveWebviewView(page.view as never, {} as never, {} as never);
      provider.showTask('TASK-001');
    });

    // The form stays open while agents work, so its other fields may be out of date.
    it('saves only the field the user changed, and keeps what an agent wrote meanwhile', () => {
      // Arrange
      openBoard(tasksDir).taskStore.updateTask('TASK-001', { description: 'By an agent.' });

      // Act
      page.send({ type: 'saveTask', taskId: 'TASK-001', changes: { title: 'New title' } });

      // Assert
      expect(onDisk()).toMatchObject({ title: 'New title', description: 'By an agent.' });
    });

    it.each([
      ['a line that ends the task section', { description: 'a\n---\nb' }],
      ['an invalid schedule', { repeats: 'every day' }],
    ])('says so and keeps the form open when it cannot save %s', (_case, changes) => {
      // Act
      page.send({ type: 'saveTask', taskId: 'TASK-001', changes, goBack: true });

      // Assert
      expect(host.showErrorMessage).toHaveBeenCalledOnce();
      expect(page.posted).toEqual([{ type: 'saveFailed', fields: Object.keys(changes) }]);
      expect(page.view.webview.html).toContain('id="fieldTitle"');
    });

    it('leaves without saving when the user chooses to discard the text', async () => {
      // Arrange
      host.showErrorMessage.mockResolvedValue('Discard and go back');

      // Act
      page.send({
        type: 'saveTask',
        taskId: 'TASK-001',
        changes: { description: '---' },
        goBack: true,
      });

      // Assert
      await vi.waitFor(() => expect(page.view.webview.html).not.toContain('id="fieldTitle"'));
      expect(onDisk().description).toBe('Text.');
    });

    it('goes back to the list once everything is saved', () => {
      page.send({ type: 'saveTask', taskId: 'TASK-001', changes: { epic: '3.2' }, goBack: true });

      expect(page.view.webview.html).not.toContain('id="fieldTitle"');
      expect(onDisk().epic).toBe('3.2');
    });
  });

  describe('the kanban board', () => {
    let page: FakeWebview;

    beforeEach(() => {
      page = fakeWebview();
      host.kanban = page.view;
      KanbanPanel.createOrShow(board.taskStore, board.configManager);
    });

    afterEach(() => page.close());

    it('tells the user when a card cannot be dropped where they dropped it', () => {
      page.send({ type: 'moveTask', taskId: 'TASK-001', targetState: 'Recurring' });

      expect(host.showErrorMessage).toHaveBeenCalledWith(expect.stringContaining('schedule'));
      expect(openBoard(tasksDir).taskStore.findTask('TASK-001')?.stateName).toBe('Backlog');
    });

    it('offers no new task in Recurring, because the dialog does not ask for a schedule', () => {
      const addButtons = page.view.webview.html.match(
        /data-action="addTask" data-state-name="\w+"/g,
      );

      expect(addButtons).toEqual([
        'data-action="addTask" data-state-name="Backlog"',
        'data-action="addTask" data-state-name="Next"',
      ]);
    });

    // State names come from the repository's config.json.
    it('shows a state name as text, whatever is in it', () => {
      // Arrange
      const states = [
        ...board.configManager.get().states,
        { name: '<b>"Review"</b>', fileName: 'REVIEW.md', order: 9 },
      ];
      board.configManager.change({ states });

      // Act
      board.taskStore.reload();

      // Assert
      expect(page.view.webview.html).not.toContain('<b>"Review"');
      expect(page.view.webview.html).toContain('&lt;b&gt;&quot;Review&quot;');
    });
  });

  it('counts a field whose save failed as changed until it is saved', () => {
    expect(changedFields({ title: 'A' }, { title: 'A', epic: 'B' })).toEqual({ epic: 'B' });
  });

  function onDisk() {
    const found = openBoard(tasksDir).taskStore.findTask('TASK-001');
    expect(found).not.toBeNull();
    return found!.task;
  }
});

type FakeWebview = ReturnType<typeof fakeWebview>;

function fakeWebview() {
  let onMessage: Handler = () => undefined;
  let onDispose = () => undefined as void;
  const posted: object[] = [];
  const ignored = () => ({ dispose: () => undefined });
  const view = {
    visible: true,
    webview: {
      html: '',
      cspSource: '',
      options: {},
      onDidReceiveMessage: (handler: Handler) => {
        onMessage = handler;
      },
      postMessage: async (message: object) => posted.push(message),
    },
    onDidDispose: (handler: () => void) => {
      onDispose = handler;
    },
    onDidChangeVisibility: ignored,
    onDidChangeViewState: ignored,
    reveal: () => undefined,
  };
  return {
    view,
    posted,
    send: (message: object) => onMessage(message),
    close: () => onDispose(),
  };
}
