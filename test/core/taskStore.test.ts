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
import { present } from '../present.js';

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
    // Arrange
    // The board from beforeEach has no tasks.

    // Act
    const backlog = taskStore.getTasksByState('Backlog');
    const next = taskStore.getTasksByState('Next');

    // Assert
    expect(backlog).toHaveLength(0);
    expect(next).toHaveLength(0);
  });

  it('assigns the next ID and writes the new task into its state file', () => {
    // Arrange
    const draft = { ...plainTask('Test task'), priority: Priority.P1, tags: ['test'] };

    // Act
    const task = taskStore.createTask(draft, 'Backlog');

    // Assert
    expect(task.id).toBe('TASK-001');
    expect(taskStore.getTasksByState('Backlog')).toHaveLength(1);
    const content = fs.readFileSync(path.join(tmpDir, 'BACKLOG.md'), 'utf-8');
    expect(content).toContain('TASK-001');
    expect(content).toContain('Test task');
  });

  it('moves a task out of its old state and into the target', () => {
    // Arrange
    taskStore.createTask(plainTask('Move me'), 'Backlog');

    // Act
    const moved = taskStore.moveTask('TASK-001', 'In Progress');

    // Assert
    expect(moved).not.toBeNull();
    expect(taskStore.getTasksByState('Backlog')).toHaveLength(0);
    expect(taskStore.getTasksByState('In Progress')).toHaveLength(1);
  });

  it('removes a deleted task from its state file', () => {
    // Arrange
    taskStore.createTask(plainTask('Delete me'), 'Backlog');

    // Act
    const deleted = taskStore.deleteTask('TASK-001');

    // Assert
    expect(deleted).toBe(true);
    expect(taskStore.getTasksByState('Backlog')).toHaveLength(0);
  });

  it('writes the fields an update names and leaves the rest', () => {
    // Arrange
    taskStore.createTask({ ...plainTask('Original'), description: 'Old.' }, 'Backlog');

    // Act
    const updated = taskStore.updateTask('TASK-001', { title: 'Updated', priority: Priority.P1 });

    // Assert
    expect(updated?.title).toBe('Updated');
    expect(updated?.priority).toBe(Priority.P1);
    expect(updated?.description).toBe('Old.');
  });

  it('finds a task by ID and names the state it lives in', () => {
    // Arrange
    taskStore.createTask({ ...plainTask('Find me'), tags: ['search'] }, 'Next');

    // Act
    const found = taskStore.findTask('TASK-001');

    // Assert
    expect(found?.task.title).toBe('Find me');
    expect(found?.stateName).toBe('Next');
  });

  it('puts a newly created task at the top of its state', () => {
    // Arrange
    taskStore.createTask(plainTask('First'), 'Backlog');

    // Act
    taskStore.createTask(plainTask('Second'), 'Backlog');

    // Assert
    expect(taskStore.getTasksByState('Backlog').map((task) => task.title)).toEqual([
      'Second',
      'First',
    ]);
  });

  it('moves a task up past the one above it', () => {
    // Arrange
    taskStore.createTask(plainTask('First'), 'Backlog');
    taskStore.createTask(plainTask('Second'), 'Backlog');

    // Act
    taskStore.reorderTask('TASK-001', 'up');

    // Assert
    expect(taskStore.getTasksByState('Backlog').map((task) => task.id)).toEqual([
      'TASK-001',
      'TASK-002',
    ]);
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

  it('notifies listeners when a task is created', () => {
    // Arrange
    let changeCount = 0;
    taskStore.onDidChange(() => changeCount++);

    // Act
    taskStore.createTask(plainTask('Notify'), 'Backlog');

    // Assert
    expect(changeCount).toBe(1);
  });

  it('notifies listeners when a task is moved', () => {
    // Arrange
    taskStore.createTask(plainTask('Notify'), 'Backlog');
    let changeCount = 0;
    taskStore.onDidChange(() => changeCount++);

    // Act
    taskStore.moveTask('TASK-001', 'Next');

    // Assert
    expect(changeCount).toBe(1);
  });

  it('places a task at the index it is moved to', () => {
    // Arrange
    taskStore.createTask(plainTask('A'), 'Backlog');
    taskStore.createTask(plainTask('B'), 'Backlog');
    taskStore.createTask(plainTask('C'), 'Backlog');

    // Act
    const placed = taskStore.reorderTaskToIndex('TASK-003', 2);

    // Assert
    expect(placed).toBe(true);
    expect(taskStore.getTasksByState('Backlog').map((task) => task.id)).toEqual([
      'TASK-002',
      'TASK-001',
      'TASK-003',
    ]);
  });

  it('places a task at the top when it is moved to index 0', () => {
    // Arrange
    taskStore.createTask(plainTask('A'), 'Backlog');
    taskStore.createTask(plainTask('B'), 'Backlog');
    taskStore.createTask(plainTask('C'), 'Backlog');

    // Act
    const placed = taskStore.reorderTaskToIndex('TASK-003', 0);

    // Assert
    expect(placed).toBe(true);
    expect(taskStore.getTasksByState('Backlog').map((task) => task.id)).toEqual([
      'TASK-003',
      'TASK-002',
      'TASK-001',
    ]);
  });

  it('does not notify listeners when a reorder leaves the task where it was', () => {
    // Arrange
    let changeCount = 0;
    taskStore.onDidChange(() => changeCount++);
    taskStore.createTask(plainTask('Only'), 'Backlog');
    const before = changeCount;

    // Act
    const placed = taskStore.reorderTaskToIndex('TASK-001', 0);

    // Assert
    expect(placed).toBe(true);
    expect(changeCount).toBe(before);
  });

  it('inserts a moved task at the given index in the target state', () => {
    // Arrange
    taskStore.createTask(plainTask('In next'), 'Next');
    taskStore.createTask(plainTask('In backlog'), 'Backlog');

    // Act
    const moved = taskStore.moveTask('TASK-002', 'Next', 0);

    // Assert
    expect(moved).not.toBeNull();
    expect(taskStore.getTasksByState('Next').map((task) => task.title)).toEqual([
      'In backlog',
      'In next',
    ]);
    expect(taskStore.getTasksByState('Backlog')).toHaveLength(0);
  });

  it('reorders within the same state when a move names an index', () => {
    // Arrange
    taskStore.createTask(plainTask('First'), 'Backlog');
    taskStore.createTask(plainTask('Second'), 'Backlog');

    // Act
    const moved = taskStore.moveTask('TASK-001', 'Backlog', 0);

    // Assert
    expect(moved).not.toBeNull();
    expect(taskStore.getTasksByState('Backlog').map((task) => task.id)).toEqual([
      'TASK-001',
      'TASK-002',
    ]);
  });

  it('finds the highest ID in any state, including one not loaded yet', () => {
    // Arrange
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

    // Act
    const highest = taskStore.getMaxTaskIdNumber();

    // Assert
    expect(highest).toBe(50);
  });

  it('gives a new task an ID past the highest one already on disk', () => {
    // Arrange
    fs.writeFileSync(
      path.join(tmpDir, 'BACKLOG.md'),
      `# Backlog\n\n## TASK-050: Merged in from another branch\n**Priority:** P2\n\n---\n`,
      'utf-8',
    );
    taskStore.reload();
    expect(configManager.get().nextId).toBe(1);

    // Act
    const task = taskStore.createTask(plainTask('New'), 'Next');

    // Assert
    expect(task.id).toBe('TASK-051');
    expect(configManager.get().nextId).toBe(52);
  });

  it('uses a nextId that another process wrote after this store last loaded', () => {
    // Arrange
    taskStore.createTask(plainTask('First'), 'Backlog');
    const other = new ConfigManager(tmpDir);
    other.load();
    other.update({ nextId: 200 });
    other.save();

    // Act
    const task = taskStore.createTask(plainTask('Second'), 'Backlog');

    // Assert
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
    // Arrange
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

    // Act
    const created = nextStore.createTask(plainTask('New'), 'Backlog');

    // Assert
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
    // Arrange
    configManager.update({ nextId: 200 });
    configManager.save();
    const other = new ConfigManager(tmpDir);
    other.load();
    other.update({ nextId: 1 });
    other.save();

    // Act
    const task = taskStore.createTask(plainTask('New'), 'Backlog');

    // Assert
    expect(task.id).toBe('TASK-200');
  });

  it('does not rewrite config on a move when the counter and schema already agree', () => {
    // Arrange
    taskStore.createTask(plainTask('Existing'), 'Backlog');
    const save = vi.spyOn(configManager, 'save');

    // Act
    taskStore.moveTask('TASK-001', 'Next');

    // Assert
    expect(save).not.toHaveBeenCalled();
  });

  it('uses the new prefix counter without inheriting the previous prefix high water mark', () => {
    // Arrange
    configManager.update({ nextId: 200 });
    configManager.save();
    const other = new ConfigManager(tmpDir);
    other.load();
    other.update({ idPrefix: 'NEW', nextId: 1 });
    other.save();

    // Act
    const task = taskStore.createTask(plainTask('New prefix'), 'Backlog');

    // Assert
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
    // Arrange
    taskStore.createTask(
      { ...plainTask('Task'), description: 'Text.\n\n### Plan\n\nSteps.' },
      'Backlog',
    );

    // Act
    const found = openBoard(tmpDir).taskStore.findTask('TASK-001');

    // Assert
    expect(found?.task).toMatchObject({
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
      const { id } = taskStore.createTask(
        { ...plainTask('Task'), ...(repeats === undefined ? {} : { repeats }) },
        from,
      );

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
      // Arrange
      // beforeEach left two copies of TASK-001.

      // Act
      const removed = taskStore.fixDuplicates(['TASK-001']);

      // Assert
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
      // Arrange
      // The state was renamed to QUEUE.md before this store writes.

      // Act
      openedEarlier.createTask(plainTask('New'), 'Backlog');

      // Assert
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
      const runs = present(taskStore.getTasksByState('Recurring')[0]).runs ?? [];
      expect(runs).toHaveLength(MAX_RUNS);
      expect(present(runs[0])).toContain('newest');
      expect(present(runs[MAX_RUNS - 1])).toContain('run 4');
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
      // Arrange
      // No task TASK-999 is on the board.

      // Act
      const recorded = taskStore.recordRun('TASK-999', 'ok');

      // Assert
      expect(recorded).toBeNull();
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
