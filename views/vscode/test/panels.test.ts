import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenedBoard } from '../../../src/core/store/openBoard.js';
import { openBoard } from '../../../src/core/store/openBoard.js';
import { Priority } from '../../../src/core/model/task.js';
import { KanbanPanel } from '../src/views/webview/kanbanPanel.js';
import { TaskListViewProvider } from '../src/views/webview/taskListPanel.js';
import type { FormValues } from '../src/views/webview/messages.js';
import { createTaskForm } from '../src/pages/taskForm.js';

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
      provider.resolveWebviewView(page.view as never);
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
      expect(page.posted).toEqual([{ type: 'saveSettled', isSaved: false }]);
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

    // A redraw would throw away what the user is typing.
    it('is not redrawn when an agent changes the board', () => {
      // Arrange
      const before = page.view.webview.html;

      // Act
      board.taskStore.updateTask('TASK-001', { title: 'By an agent' });

      // Assert
      expect(page.view.webview.html).toBe(before);
    });

    it('says so when the task was deleted while it was open', () => {
      // Arrange
      openBoard(tasksDir).taskStore.deleteTask('TASK-001');

      // Act
      page.send({ type: 'saveTask', taskId: 'TASK-001', changes: { title: 'Late' }, goBack: true });

      // Assert
      expect(host.showErrorMessage).toHaveBeenCalledOnce();
      expect(page.posted).toEqual([{ type: 'saveSettled', isSaved: false }]);
    });

    it('goes back to the list once everything is saved', () => {
      page.send({ type: 'saveTask', taskId: 'TASK-001', changes: { epic: '3.2' }, goBack: true });

      expect(page.view.webview.html).not.toContain('id="fieldTitle"');
      expect(onDisk().epic).toBe('3.2');
    });
  });

  // The list used to read Done only when its group was opened, and said "No tasks" here.
  it('shows the tasks of Done when the list is filtered by that state', () => {
    // Arrange
    board.taskStore.moveTask('TASK-001', 'Done');
    const page = fakeWebview();
    const provider = new TaskListViewProvider(
      openBoard(tasksDir).taskStore,
      board.configManager,
      () => true,
    );
    provider.resolveWebviewView(page.view as never);

    // Act
    page.send({
      type: 'applyFilter',
      filter: { status: 'Done', groupBy: 'status' },
      sortBy: 'priority',
    });

    // Assert
    expect(page.view.webview.html).toContain('data-task-id="TASK-001"');
  });

  describe('the warning about markdown that cannot be read', () => {
    const BANNER = 'class="parse-warning-banner"';
    let page: FakeWebview;

    beforeEach(() => {
      page = fakeWebview();
      const provider = new TaskListViewProvider(board.taskStore, board.configManager, () => true);
      provider.resolveWebviewView(page.view as never);
      writeWithoutPriority('NEXT.md', 'TASK-010');
    });

    it('goes away when the user dismisses it', () => {
      expect(page.view.webview.html).toContain(BANNER);

      page.send({ type: 'dismissParseWarnings' });

      expect(page.view.webview.html).not.toContain(BANNER);
    });

    it('comes back when something else cannot be read', () => {
      page.send({ type: 'dismissParseWarnings' });

      writeWithoutPriority('BACKLOG.md', 'TASK-011');

      expect(page.view.webview.html).toContain(BANNER);
    });

    function writeWithoutPriority(fileName: string, id: string) {
      fs.writeFileSync(path.join(tasksDir, fileName), `# X\n\n## ${id}: No priority\n\n---\n`);
      board.taskStore.reload();
    }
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

  // The page runs this code; here it talks to the real panel, whose answers arrive later, as in VS Code.
  describe('the form and the panel together', () => {
    let page: FakeWebview;
    let fields: FormValues;
    let form: ReturnType<typeof createTaskForm>;

    beforeEach(() => {
      page = fakeWebview();
      const provider = new TaskListViewProvider(board.taskStore, board.configManager, () => true);
      provider.resolveWebviewView(page.view as never);
      provider.showTask('TASK-001');
      fields = { title: 'Task', repeats: '', description: 'Text.' };
      form = createTaskForm(
        { ...fields },
        () => ({ ...fields }),
        (changes, goBack) => page.send({ type: 'saveTask', taskId: 'TASK-001', changes, goBack }),
      );
    });

    it('stays open when Back is pressed before a failing save is answered', () => {
      // Arrange
      fields = { ...fields, title: 'New title', repeats: 'every day' };
      form.save();

      // Act
      form.save(true);
      deliverAnswers();

      // Assert
      expect(page.view.webview.html).toContain('id="fieldTitle"');
      expect(host.showErrorMessage).toHaveBeenCalledOnce();
    });

    it('sends the whole draft again after a failure, once the bad field is corrected', () => {
      // Arrange
      fields = { ...fields, title: 'New title', repeats: 'every day' };
      form.save();
      deliverAnswers();

      // Act
      fields = { ...fields, repeats: '@daily' };
      form.save();

      // Assert
      expect(onDisk()).toMatchObject({ title: 'New title', repeats: '@daily' });
    });

    it('goes back after the save it was waiting for, with what was typed meanwhile', () => {
      // Arrange
      fields = { ...fields, title: 'New title' };
      form.save();
      fields = { ...fields, description: 'Typed while saving.' };

      // Act
      form.save(true);
      deliverAnswers();

      // Assert
      expect(page.view.webview.html).not.toContain('id="fieldTitle"');
      expect(onDisk()).toMatchObject({ title: 'New title', description: 'Typed while saving.' });
    });

    it('sends nothing when nothing changed', () => {
      form.save();

      expect(page.posted).toEqual([]);
    });

    function deliverAnswers() {
      const answers = page.posted.splice(0) as { isSaved: boolean }[];
      answers.forEach(({ isSaved }) => form.settle(isSaved));
    }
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
      postMessage: (message: object) => {
        posted.push(message);
        return Promise.resolve(true);
      },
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
