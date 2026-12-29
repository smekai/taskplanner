import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ConfigManager } from '../../src/core/config/configManager.js';
import { FileStore } from '../../src/core/store/fileStore.js';
import { MAX_RUNS } from '../../src/core/parser/runLog.js';
import { openBoard } from '../../src/core/store/openBoard.js';
import { TaskStore } from '../../src/core/store/taskStore.js';
import { Priority } from '../../src/core/model/task.js';

describe('TaskStore', () => {
  let tmpDir: string;
  let configManager: ConfigManager;
  let fileStore: FileStore;
  let taskStore: TaskStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-test-'));
    configManager = new ConfigManager(tmpDir);
    configManager.load();
    configManager.save();
    fileStore = new FileStore(tmpDir);
    fileStore.initializeStateFiles(configManager.get());
    taskStore = new TaskStore(configManager, fileStore);
    taskStore.reload();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('starts with empty states', () => {
    expect(taskStore.getTasksByState('Backlog')).toHaveLength(0);
    expect(taskStore.getTasksByState('Next')).toHaveLength(0);
  });

  it('creates a task', () => {
    const task = taskStore.createTask(
      {
        title: 'Test task',
        priority: Priority.P1,
        tags: ['test'],
        description: 'A test task.',
      },
      'Backlog',
    );

    expect(task.id).toBe('TASK-001');
    expect(taskStore.getTasksByState('Backlog')).toHaveLength(1);

    // Verify persisted to file
    const filePath = path.join(tmpDir, 'BACKLOG.md');
    const content = fs.readFileSync(filePath, 'utf-8');
    expect(content).toContain('TASK-001');
    expect(content).toContain('Test task');
  });

  it('moves a task between states', () => {
    taskStore.createTask(
      { title: 'Move me', priority: Priority.P2, tags: [], description: 'Will move.' },
      'Backlog',
    );

    const moved = taskStore.moveTask('TASK-001', 'In Progress');
    expect(moved).not.toBeNull();
    expect(taskStore.getTasksByState('Backlog')).toHaveLength(0);
    expect(taskStore.getTasksByState('In Progress')).toHaveLength(1);
  });

  it('deletes a task', () => {
    taskStore.createTask(
      { title: 'Delete me', priority: Priority.P3, tags: [], description: '' },
      'Backlog',
    );

    expect(taskStore.deleteTask('TASK-001')).toBe(true);
    expect(taskStore.getTasksByState('Backlog')).toHaveLength(0);
  });

  it('updates a task', () => {
    taskStore.createTask(
      { title: 'Original', priority: Priority.P3, tags: [], description: 'Old.' },
      'Backlog',
    );

    const updated = taskStore.updateTask('TASK-001', { title: 'Updated', priority: Priority.P1 });
    expect(updated?.title).toBe('Updated');
    expect(updated?.priority).toBe(Priority.P1);
  });

  it('finds a task by ID', () => {
    taskStore.createTask(
      { title: 'Find me', priority: Priority.P1, tags: ['search'], description: 'Findable.' },
      'Next',
    );

    const found = taskStore.findTask('TASK-001');
    expect(found?.task.title).toBe('Find me');
    expect(found?.stateName).toBe('Next');
  });

  it('reorders tasks', () => {
    taskStore.createTask(
      { title: 'First', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );
    taskStore.createTask(
      { title: 'Second', priority: Priority.P2, tags: [], description: '' },
      'Backlog',
    );

    // With insertPosition 'top', Second (TASK-002) is at index 0, First (TASK-001) at index 1
    const tasks = taskStore.getTasksByState('Backlog');
    expect(tasks[0].id).toBe('TASK-002');
    expect(tasks[1].id).toBe('TASK-001');

    taskStore.reorderTask('TASK-001', 'up');
    const reordered = taskStore.getTasksByState('Backlog');
    expect(reordered[0].id).toBe('TASK-001');
    expect(reordered[1].id).toBe('TASK-002');
  });

  it.each([
    ['up', 'the first task', 'TASK-002'],
    ['down', 'the last task', 'TASK-001'],
  ] as const)('does not move %s %s', (direction, _which, taskId) => {
    // Arrange
    taskStore.createTask(plainTask('Older'), 'Backlog');
    taskStore.createTask(plainTask('Newer'), 'Backlog');

    // Act
    const isMoved = taskStore.reorderTask(taskId, direction);

    // Assert
    expect(isMoved).toBe(false);
    expect(allTitles()).toEqual(['Newer', 'Older']);
  });

  it('notifies listeners on change', () => {
    let changeCount = 0;
    taskStore.onDidChange(() => changeCount++);

    taskStore.createTask(
      { title: 'Notify', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );
    expect(changeCount).toBe(1);

    taskStore.moveTask('TASK-001', 'Next');
    expect(changeCount).toBe(2);
  });

  it('reorders a task to a specific index', () => {
    taskStore.createTask(
      { title: 'A', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );
    taskStore.createTask(
      { title: 'B', priority: Priority.P2, tags: [], description: '' },
      'Backlog',
    );
    taskStore.createTask(
      { title: 'C', priority: Priority.P3, tags: [], description: '' },
      'Backlog',
    );

    expect(taskStore.reorderTaskToIndex('TASK-003', 2)).toBe(true);
    let order = taskStore.getTasksByState('Backlog').map((t) => t.id);
    expect(order).toEqual(['TASK-002', 'TASK-001', 'TASK-003']);

    expect(taskStore.reorderTaskToIndex('TASK-003', 0)).toBe(true);
    order = taskStore.getTasksByState('Backlog').map((t) => t.id);
    expect(order).toEqual(['TASK-003', 'TASK-002', 'TASK-001']);
  });

  it('reorderTaskToIndex is a no-op when index unchanged', () => {
    let changeCount = 0;
    taskStore.onDidChange(() => changeCount++);
    taskStore.createTask(
      { title: 'Only', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );
    const before = changeCount;
    expect(taskStore.reorderTaskToIndex('TASK-001', 0)).toBe(true);
    expect(changeCount).toBe(before);
  });

  it('moveTask inserts at targetIndex in target state', () => {
    taskStore.createTask(
      { title: 'In next', priority: Priority.P1, tags: [], description: '' },
      'Next',
    );
    taskStore.createTask(
      { title: 'In backlog', priority: Priority.P2, tags: [], description: '' },
      'Backlog',
    );

    const moved = taskStore.moveTask('TASK-002', 'Next', 0);
    expect(moved).not.toBeNull();
    const nextOrder = taskStore.getTasksByState('Next').map((t) => t.title);
    expect(nextOrder).toEqual(['In backlog', 'In next']);
    expect(taskStore.getTasksByState('Backlog')).toHaveLength(0);
  });

  it('moveTask with targetIndex reorders within the same state', () => {
    taskStore.createTask(
      { title: 'First', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );
    taskStore.createTask(
      { title: 'Second', priority: Priority.P2, tags: [], description: '' },
      'Backlog',
    );

    const moved = taskStore.moveTask('TASK-001', 'Backlog', 0);
    expect(moved).not.toBeNull();
    const order = taskStore.getTasksByState('Backlog').map((t) => t.id);
    expect(order).toEqual(['TASK-001', 'TASK-002']);
  });

  it('getMaxTaskIdNumber finds the highest ID in any state', () => {
    fs.writeFileSync(
      path.join(tmpDir, 'DONE.md'),
      `# Done\n\n## TASK-050: Archived\n**Priority:** P3\n\n---\n`,
      'utf-8',
    );
    fs.writeFileSync(
      path.join(tmpDir, 'BACKLOG.md'),
      `# Backlog\n\n## TASK-002: Loaded\n**Priority:** P1\n\n---\n`,
      'utf-8',
    );
    taskStore.reload();

    expect(taskStore.getMaxTaskIdNumber()).toBe(50);
  });

  it('createTask reconciles nextId past higher IDs already on disk', () => {
    // Simulate a post-merge state: config.nextId stale, BACKLOG.md has a higher TASK-050.
    fs.writeFileSync(
      path.join(tmpDir, 'BACKLOG.md'),
      `# Backlog\n\n## TASK-050: Merged in from another branch\n**Priority:** P2\n\n---\n`,
      'utf-8',
    );
    taskStore.reload();
    expect(configManager.get().nextId).toBe(1);

    const task = taskStore.createTask(
      { title: 'New', priority: Priority.P1, tags: [], description: '' },
      'Next',
    );

    expect(task.id).toBe('TASK-051');
    expect(configManager.get().nextId).toBe(52);
  });

  it('createTask reloads config.json to pick up another process bumping nextId', () => {
    taskStore.createTask(
      { title: 'First', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );
    // Another process writes a higher nextId to config.json.
    const other = new ConfigManager(tmpDir);
    other.load();
    other.update({ nextId: 200 });
    other.save();

    const task = taskStore.createTask(
      { title: 'Second', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );

    expect(task.id).toBe('TASK-200');
  });

  // A git merge can bring back a lower nextId than the board already uses.
  it.each([
    ['another state', 'NEXT.md'],
    ['a state loaded only on demand', 'DONE.md'],
    ['the archive', 'archive/DONE-2026.md'],
  ])('never gives out an ID that is used in %s, even with a counter that went back', (_c, file) => {
    // Arrange
    fs.mkdirSync(path.join(tmpDir, 'archive'));
    fs.writeFileSync(
      path.join(tmpDir, file),
      '# X\n\n## TASK-050: Used\n**Priority:** P2\n\n---\n',
    );
    const { taskStore: opened } = openBoard(tmpDir, { loadAllStates: false });

    // Act
    const created = opened.createTask(plainTask('New'), 'Backlog');

    // Assert
    expect(created.id).toBe('TASK-051');
  });

  it('preserves a task moved into the migrated Rejected state when allocating the next ID', () => {
    const legacy = {
      ...configManager.get(),
      version: 1,
      sortBy: 'priority',
      states: configManager.get().states.filter((state) => state.name !== 'Rejected'),
    };
    fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify(legacy));
    fs.writeFileSync(
      path.join(tmpDir, 'BACKLOG.md'),
      '# Backlog\n\n## TASK-001: Manually added\n**Priority:** P1\n\n---\n',
    );
    configManager.load({ persistMigration: false });
    taskStore.reload();
    taskStore.moveTask('TASK-001', 'Rejected');
    const nextConfig = new ConfigManager(tmpDir);
    nextConfig.load({ persistMigration: false });
    const nextStore = new TaskStore(nextConfig, fileStore);
    nextStore.reloadState('Backlog');

    const created = nextStore.createTask(
      { title: 'New', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );

    expect(created.id).toBe('TASK-002');
    expect(fs.readFileSync(path.join(tmpDir, 'REJECTED.md'), 'utf8')).toContain('TASK-001');
    const persisted = JSON.parse(fs.readFileSync(path.join(tmpDir, 'config.json'), 'utf8'));
    expect(persisted.version).toBe(4);
    expect(persisted.sortBy).toBeUndefined();
    expect(persisted.states.some((state: { name: string }) => state.name === 'Rejected')).toBe(
      true,
    );
  });

  it('does not lower a counter already seen when another writer restores an older config', () => {
    configManager.update({ nextId: 200 });
    configManager.save();
    const other = new ConfigManager(tmpDir);
    other.load();
    other.update({ nextId: 1 });
    other.save();

    const task = taskStore.createTask(
      { title: 'New', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );

    expect(task.id).toBe('TASK-200');
  });

  it('does not rewrite config on a move when the counter and schema already agree', () => {
    taskStore.createTask(
      { title: 'Existing', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );
    const save = vi.spyOn(configManager, 'save');

    taskStore.moveTask('TASK-001', 'Next');

    expect(save).not.toHaveBeenCalled();
  });

  it('uses the new prefix counter without inheriting the previous prefix high water mark', () => {
    configManager.update({ nextId: 200 });
    configManager.save();
    const other = new ConfigManager(tmpDir);
    other.load();
    other.update({ idPrefix: 'NEW', nextId: 1 });
    other.save();

    const task = taskStore.createTask(
      { title: 'New prefix', priority: Priority.P1, tags: [], description: '' },
      'Backlog',
    );

    expect(task.id).toBe('NEW-001');
  });

  describe('a board that others write to', () => {
    let openedEarlier: TaskStore;

    beforeEach(() => {
      taskStore.createTask(plainTask('Mine'), 'Backlog');
      taskStore.createTask(plainTask('Theirs'), 'Backlog');
      openedEarlier = openBoard(tmpDir).taskStore;
      taskStore.updateTask('TASK-002', { title: 'Renamed by them' });
      taskStore.createTask(plainTask('Added by them'), 'Next');
      taskStore.createTask(plainTask('Also added'), 'Backlog');
    });

    it.each<[string, (store: TaskStore) => unknown]>([
      ['updating', (store) => store.updateTask('TASK-001', { title: 'Mine, edited' })],
      ['moving', (store) => store.moveTask('TASK-001', 'Next')],
      ['reordering', (store) => store.reorderTaskToIndex('TASK-001', 0)],
      ['deleting', (store) => store.deleteTask('TASK-001')],
      ['creating', (store) => store.createTask(plainTask('Another'), 'Backlog')],
    ])('keeps their edits when %s from a store that was opened before them', (_case, change) => {
      // Act
      change(openedEarlier);

      // Assert
      const titles = allTitles();
      expect(titles).toContain('Renamed by them');
      expect(titles).toContain('Added by them');
      expect(titles).toContain('Also added');
    });

    it('moves a task from where they put it, not from where it was', () => {
      // Arrange
      taskStore.moveTask('TASK-001', 'In Progress');

      // Act
      openedEarlier.moveTask('TASK-001', 'Next');

      // Assert
      expect(allTitles().filter((title) => title === 'Mine')).toHaveLength(1);
      expect(openBoard(tmpDir).taskStore.findTask('TASK-001')?.stateName).toBe('Next');
    });

    // An editor takes no lock, so its save can land while a change is being prepared.
    it('starts over when an editor saves the file in the middle of a change', () => {
      // Arrange
      const opened = openBoard(tmpDir);
      const prepare = opened.fileStore.prepareState.bind(opened.fileStore);
      vi.spyOn(opened.fileStore, 'prepareState').mockImplementationOnce((...args) => {
        const prepared = prepare(...args);
        saveInEditor('BACKLOG.md', 'Renamed by them', 'Typed in an editor');
        return prepared;
      });

      // Act
      opened.taskStore.updateTask('TASK-001', { title: 'Mine, edited' });

      // Assert
      expect(allTitles()).toEqual(expect.arrayContaining(['Typed in an editor', 'Mine, edited']));
    });

    it('changes nothing and says so when the file never stops changing', () => {
      // Arrange
      const opened = openBoard(tmpDir);
      const prepare = opened.fileStore.prepareState.bind(opened.fileStore);
      vi.spyOn(opened.fileStore, 'prepareState').mockImplementation((...args) => {
        const prepared = prepare(...args);
        saveInEditor('BACKLOG.md', '# Backlog', '# Backlog\n');
        return prepared;
      });

      // Act
      const update = () => opened.taskStore.updateTask('TASK-001', { title: 'Mine, edited' });

      // Assert
      expect(update).toThrow(/BACKLOG\.md was changed/);
      expect(allTitles()).toContain('Mine');
    });
  });

  // Read back, the description would end at the heading and the two plans would become one.
  it('refuses a description with a plan of its own for a task that has a plan', () => {
    // Arrange
    taskStore.createTask({ ...plainTask('Task'), plan: 'The plan.' }, 'Backlog');

    // Act
    const update = () =>
      taskStore.updateTask('TASK-001', { description: 'Text.\n### Plan\nOther.' });

    // Assert
    expect(update).toThrow(/### Plan/);
    expect(openBoard(tmpDir).taskStore.findTask('TASK-001')?.task.plan).toBe('The plan.');
  });

  it('takes the plan from the description of a task that has none', () => {
    taskStore.createTask(
      { ...plainTask('Task'), description: 'Text.\n\n### Plan\n\nSteps.' },
      'Backlog',
    );

    expect(openBoard(tmpDir).taskStore.findTask('TASK-001')?.task).toMatchObject({
      description: 'Text.',
      plan: 'Steps.',
    });
  });

  describe('recurring tasks and states', () => {
    it.each([
      ['a task without a schedule into Recurring', undefined, 'Backlog', 'Recurring'],
      ['a recurring task into Done', '@daily', 'Recurring', 'Done'],
      ['a recurring task into In Progress', '@daily', 'Recurring', 'In Progress'],
    ])('refuses to move %s', (_case, repeats, from, to) => {
      // Arrange
      const { id } = taskStore.createTask({ ...plainTask('Task'), repeats }, from);

      // Act
      const move = () => taskStore.moveTask(id, to);

      // Assert
      expect(move).toThrow(/schedule/);
      expect(openBoard(tmpDir).taskStore.findTask(id)?.stateName).toBe(from);
    });

    it.each([
      ['Rejected', 'to retire it'],
      ['Next', 'on a board that kept its recurring tasks there before Recurring existed'],
    ])('moves a recurring task to %s, %s', (to) => {
      const { id } = recurring();

      expect(taskStore.moveTask(id, to)?.id).toBe(id);
    });

    it('refuses to create a task without a schedule in Recurring', () => {
      expect(() => taskStore.createTask(plainTask('Task'), 'Recurring')).toThrow(/schedule/);
    });

    // Boards written before the rule may already hold such a task.
    it('still reorders a task that is already where it should not be', () => {
      // Arrange
      fs.writeFileSync(
        path.join(tmpDir, 'RECURRING.md'),
        '# Recurring\n\n## TASK-001: A\n**Priority:** P2\n\n---\n\n## TASK-002: B\n**Priority:** P2\n\n---\n',
      );
      taskStore.reload();

      // Act
      taskStore.moveTask('TASK-002', 'Recurring', 0);

      // Assert
      expect(allTitles()).toEqual(['B', 'A']);
    });
  });

  describe('fixDuplicates', () => {
    beforeEach(() => {
      taskStore.createTask(plainTask('Copied'), 'Backlog');
      taskStore.createTask(plainTask('Unrelated'), 'Next');
      saveInEditor('NEXT.md', '# Next', '# Next\n\n## TASK-001: Old copy\n**Priority:** P2\n\n---');
      taskStore.reload();
    });

    it('removes the older copy and keeps the newer one', () => {
      const removed = taskStore.fixDuplicates(['TASK-001']);

      expect(removed).toBe(1);
      expect(allTitles()).toEqual(['Copied', 'Unrelated']);
    });

    // The question stays on screen while agents work, so positions seen when it was asked are out of date.
    it('removes only copies when tasks were added after the duplicates were found', () => {
      // Arrange
      openBoard(tmpDir).taskStore.createTask(plainTask('Added meanwhile'), 'Next');

      // Act
      taskStore.fixDuplicates(['TASK-001']);

      // Assert
      expect(allTitles()).toEqual(['Copied', 'Added meanwhile', 'Unrelated']);
    });

    it('removes nothing when the conflict was solved in the meantime', () => {
      // Arrange
      saveInEditor('NEXT.md', '## TASK-001: Old copy', '## TASK-009: Old copy');

      // Act
      const removed = taskStore.fixDuplicates(['TASK-001']);

      // Assert
      expect(removed).toBe(0);
      expect(allTitles()).toEqual(['Copied', 'Old copy', 'Unrelated']);
    });
  });

  // An editor takes no lock, so its save can land between the two writes of a move.
  describe('a move whose source is saved in an editor after the target was written', () => {
    beforeEach(() => {
      taskStore.createTask(plainTask('Neighbour'), 'Backlog');
      taskStore.createTask(plainTask('Moving'), 'Backlog');
    });

    it('keeps the edit and still leaves one copy of the task', () => {
      // Arrange
      afterFirstWriteOf('NEXT.md', () => saveInEditor('BACKLOG.md', 'Neighbour', 'Edited'));

      // Act
      taskStore.moveTask('TASK-002', 'Next');

      // Assert
      expect(allTitles()).toEqual(['Edited', 'Moving']);
      expect(openBoard(tmpDir).taskStore.findTask('TASK-002')?.stateName).toBe('Next');
    });

    it('keeps both copies and says so when the moving task itself was edited', () => {
      // Arrange
      afterFirstWriteOf('NEXT.md', () => saveInEditor('BACKLOG.md', 'Moving', 'Moving, edited'));

      // Act
      const move = () => taskStore.moveTask('TASK-002', 'Next');

      // Assert
      expect(move).toThrow(/TASK-002.*BACKLOG\.md.*NEXT\.md/);
      expect(allTitles()).toEqual(['Moving, edited', 'Neighbour', 'Moving']);
    });
  });

  it('gives out no ID while a file that may use it cannot be read', () => {
    // Arrange
    const opened = openBoard(tmpDir);
    vi.spyOn(opened.fileStore, 'listArchiveFiles').mockReturnValue(['DONE-2026.md']);
    vi.spyOn(opened.fileStore, 'readArchiveRaw').mockImplementation(() => {
      throw Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' });
    });

    // Act
    const create = () => opened.taskStore.createTask(plainTask('New'), 'Backlog');

    // Assert
    expect(create).toThrow(/DONE-2026\.md/);
    expect(allTitles()).toEqual([]);
  });

  it('still updates a task while an archive cannot be read, because no ID is needed', () => {
    // Arrange
    taskStore.createTask(plainTask('Task'), 'Backlog');
    const opened = openBoard(tmpDir);
    vi.spyOn(opened.fileStore, 'listArchiveFiles').mockReturnValue(['DONE-2026.md']);
    vi.spyOn(opened.fileStore, 'readArchiveRaw').mockImplementation(() => {
      throw new Error('EBUSY');
    });

    // Act
    opened.taskStore.updateTask('TASK-001', { title: 'Renamed' });

    // Assert
    expect(allTitles()).toEqual(['Renamed']);
  });

  describe('a board whose states changed after it was opened', () => {
    let openedEarlier: TaskStore;

    beforeEach(() => {
      taskStore.createTask(plainTask('Old'), 'Backlog');
      openedEarlier = openBoard(tmpDir).taskStore;
      const states = configManager
        .get()
        .states.map((state) =>
          state.name === 'Backlog' ? { ...state, fileName: 'QUEUE.md' } : state,
        );
      new ConfigManager(tmpDir).change({ states });
      fs.renameSync(path.join(tmpDir, 'BACKLOG.md'), path.join(tmpDir, 'QUEUE.md'));
    });

    it('writes to the file the state has now', () => {
      openedEarlier.createTask(plainTask('New'), 'Backlog');

      expect(allTitles()).toEqual(['New', 'Old']);
      expect(fs.existsSync(path.join(tmpDir, 'BACKLOG.md'))).toBe(false);
    });

    it('moves a task into and out of a state it did not know', () => {
      // Arrange
      const { states } = new ConfigManager(tmpDir).load();
      const review = { name: 'Review', fileName: 'REVIEW.md', order: 9 };
      new ConfigManager(tmpDir).change({ states: [...states, review] });
      openedEarlier.moveTask('TASK-001', 'Review');
      const reader = openBoard(tmpDir).taskStore;
      expect(reader.findTask('TASK-001')?.stateName).toBe('Review');

      // Act
      taskStore.moveTask('TASK-001', 'Next');

      // Assert
      expect(openBoard(tmpDir).taskStore.findTask('TASK-001')?.stateName).toBe('Next');
    });

    it('finds a task whose state got another name', () => {
      // Arrange
      const states = new ConfigManager(tmpDir)
        .load()
        .states.map((state) => (state.name === 'Backlog' ? { ...state, name: 'Todo' } : state));
      new ConfigManager(tmpDir).change({ states });

      // Act
      openedEarlier.updateTask('TASK-001', { title: 'Renamed' });

      // Assert
      expect(allTitles()).toEqual(['Renamed']);
    });

    it('refuses a state that is gone', () => {
      // Arrange
      const states = configManager.get().states.filter(({ name }) => name !== 'Next');
      new ConfigManager(tmpDir).change({ states });

      // Act
      const create = () => openedEarlier.createTask(plainTask('New'), 'Next');

      // Assert
      expect(create).toThrow('Unknown state: Next');
    });
  });

  it('adds to a state it has not read yet without losing the tasks in it', () => {
    // Arrange
    taskStore.createTask(plainTask('Already there'), 'Backlog');
    const { taskStore: opened } = openBoard(tmpDir, { loadAllStates: false });

    // Act
    opened.createTask(plainTask('New'), 'Backlog');

    // Assert
    expect(allTitles()).toEqual(['New', 'Already there']);
  });

  it('forgets a task that could not be written, so the next change is not refused too', () => {
    // Arrange
    const refused = () =>
      taskStore.createTask({ ...plainTask('Bad'), description: 'a\n---\nb' }, 'Backlog');
    expect(refused).toThrow(/end the task section/);

    // Act
    taskStore.createTask(plainTask('Good'), 'Backlog');

    // Assert
    expect(allTitles()).toEqual(['Good']);
  });

  // The defaults have another prefix and other states, so writing with them would damage the board.
  it.each([
    ['is empty', ''],
    ['holds a merge conflict', '<<<<<<< HEAD\n{"nextId": 5}\n'],
  ])('refuses to change the board while config.json %s', (_case, content) => {
    // Arrange
    fs.writeFileSync(path.join(tmpDir, 'config.json'), content);

    // Act
    const create = () => openBoard(tmpDir).taskStore.createTask(plainTask('New'), 'Backlog');

    // Assert
    expect(create).toThrow(/config\.json/);
    expect(fs.readFileSync(path.join(tmpDir, 'config.json'), 'utf8')).toBe(content);
    expect(allTitles()).toEqual([]);
  });

  describe('recordRun', () => {
    it('stamps the last run and puts the result first in the history', () => {
      // Arrange
      const created = recurring();
      taskStore.recordRun(created.id, 'all stores  on\n3.0.28', new Date('2026-11-24T07:05:00Z'));

      // Act
      const task = taskStore.recordRun(created.id, 'ok', new Date('2026-11-25T07:12:30Z'));

      // Assert
      expect(task?.lastRun).toBe('2026-11-25 07:12');
      expect(task?.runs).toEqual([
        '2026-11-25 07:12 — ok',
        '2026-11-24 07:05 — all stores on 3.0.28',
      ]);
    });

    it('leaves RECURRING.md byte for byte as it was, Updated included', () => {
      // Arrange
      const created = recurring();
      const before = fs.readFileSync(path.join(tmpDir, 'RECURRING.md'), 'utf8');

      // Act
      taskStore.recordRun(created.id, 'ok', new Date('2027-01-25T07:12:30Z'));

      // Assert
      expect(fs.readFileSync(path.join(tmpDir, 'RECURRING.md'), 'utf8')).toBe(before);
    });

    it('keeps only the latest MAX_RUNS entries', () => {
      // Arrange
      const created = recurring();
      recordDailyRuns(created.id, MAX_RUNS + 2);

      // Act
      taskStore.recordRun(created.id, 'newest', new Date('2026-12-31T07:00:00Z'));

      // Assert
      const runs = taskStore.getTasksByState('Recurring')[0].runs ?? [];
      expect(runs).toHaveLength(MAX_RUNS);
      expect(runs[0]).toContain('newest');
      expect(runs[MAX_RUNS - 1]).toContain('run 4');
    });

    it('records a run with no result as the timestamp alone', () => {
      // Arrange
      const created = recurring();

      // Act
      const task = taskStore.recordRun(created.id, '  ', new Date('2026-11-25T07:00:00Z'));

      // Assert
      expect(task?.runs).toEqual(['2026-11-25 07:00']);
    });

    it('refuses a task without a schedule', () => {
      // Arrange
      const plain = taskStore.createTask(
        { title: 'One-off', priority: Priority.P2, tags: [], description: '' },
        'Backlog',
      );

      // Act
      const record = () => taskStore.recordRun(plain.id, 'ok');

      // Assert
      expect(record).toThrow(/Repeats/);
    });

    it('returns null for an unknown task', () => {
      expect(taskStore.recordRun('TASK-999', 'ok')).toBeNull();
    });
  });

  function plainTask(title: string) {
    return { title, priority: Priority.P2, tags: [], description: '' };
  }

  function allTitles() {
    const states = [...openBoard(tmpDir).taskStore.getAllTasks().values()];
    return states.flat().map((task) => task.title);
  }

  function afterFirstWriteOf(fileName: string, edit: () => void) {
    const replaceFile = fileStore.replaceFile.bind(fileStore);
    vi.spyOn(fileStore, 'replaceFile').mockImplementationOnce((write) => {
      expect(path.basename(write.filePath)).toBe(fileName);
      replaceFile(write);
      edit();
    });
  }

  function saveInEditor(fileName: string, from: string, to: string) {
    const filePath = path.join(tmpDir, fileName);
    fs.writeFileSync(filePath, fs.readFileSync(filePath, 'utf8').replace(from, to));
  }

  function recurring() {
    return taskStore.createTask(
      {
        title: 'Daily watch',
        priority: Priority.P1,
        tags: [],
        description: 'Check the stores.',
        repeats: '0 7 * * *',
      },
      'Recurring',
    );
  }

  function recordDailyRuns(taskId: string, days: number) {
    for (let day = 1; day <= days; day++) {
      taskStore.recordRun(taskId, `run ${day}`, new Date(Date.UTC(2026, 10, day, 7)));
    }
  }
});
