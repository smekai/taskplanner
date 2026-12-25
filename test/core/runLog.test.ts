import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDueWork } from '../../src/core/model/state.js';
import { RUN_LOG_FILE } from '../../src/core/parser/runLog.js';
import { openBoard } from '../../src/core/store/openBoard.js';

const NOW = new Date('2026-12-25T09:30:00Z');

// As 3.1 wrote it: the last run and the history live in the tracked file.
const BOARD_FROM_3_1 = `# Recurring

## TASK-001: Daily watch
**Priority:** P1
**Updated:** 2026-12-24 07:05
**Repeats:** 0 7 * * *
**Last run:** 2026-12-24 07:05

Check the stores.

### Runs

- 2026-12-24 07:05 — all current — really
- a note someone added by hand
- 2026-12-23 07:01

---

## TASK-002: Weekly report
**Priority:** P2
**Updated:** 2026-12-21 08:00
**Repeats:** @weekly
**Last run:** 2026-12-21 08:00

---
`;

const BOARD_WITHOUT_RUNS = `# Recurring

## TASK-001: Daily watch
**Priority:** P1
**Updated:** 2026-12-24 07:05
**Repeats:** 0 7 * * *

Check the stores.

---

## TASK-002: Weekly report
**Priority:** P2
**Updated:** 2026-12-21 08:00
**Repeats:** @weekly

---
`;

const LAST_RUN_LINE = '**Last run:** 2026-12-20 08:00\n';

const NEXT_FROM_3_1 = `# Next

## TASK-010: Old title
**Priority:** P2
**Updated:** 2026-12-20 08:00
${LAST_RUN_LINE}
---
`;

const ADDED_TASK = `
## TASK-011: Added by someone else
**Priority:** P2

---
`;

describe('run log', () => {
  let repo: string;
  let tasksDir: string;

  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-runs-'));
    tasksDir = path.join(repo, '.tasks');
    openBoard(tasksDir, { initialize: true });
  });

  afterEach(() => {
    fs.rmSync(repo, { recursive: true, force: true, maxRetries: 5 });
  });

  describe('due status', () => {
    it('stops a task being due for every reader once one of them records a run', () => {
      // Arrange
      write('RECURRING.md', BOARD_WITHOUT_RUNS);

      // Act
      openStore().recordRun('TASK-001', 'ok', NOW);

      // Assert
      const { task, stateName } = found('TASK-001');
      expect(task.lastRun).toBe('2026-12-25 09:30');
      expect(isDueWork(task, stateName, NOW)).toBe(false);
    });

    it('reads the 3.1 format until the first run is recorded', () => {
      // Arrange
      write('RECURRING.md', BOARD_FROM_3_1);

      // Act
      const { task } = found('TASK-001');

      // Assert
      expect(task.lastRun).toBe('2026-12-24 07:05');
      expect(task.runs).toHaveLength(3);
      expect(fs.existsSync(path.join(tasksDir, RUN_LOG_FILE))).toBe(false);
    });
  });

  describe('moving a 3.1 board to the log', () => {
    beforeEach(() => write('RECURRING.md', BOARD_FROM_3_1));

    it('takes the runs of every task out of the markdown on the first run, and nothing else', () => {
      openStore().recordRun('TASK-001', 'ok', NOW);

      expect(read('RECURRING.md')).toBe(BOARD_WITHOUT_RUNS);
    });

    it('keeps each entry, a hand-written one included', () => {
      // Act
      openStore().recordRun('TASK-001', 'ok', NOW);

      // Assert
      expect(found('TASK-001').task.runs).toEqual([
        '2026-12-25 09:30 — ok',
        '2026-12-24 07:05 — all current — really',
        '2026-12-23 07:01',
        'a note someone added by hand',
      ]);
    });

    it('keeps the last run of a task that had no history lines', () => {
      openStore().recordRun('TASK-001', 'ok', NOW);

      expect(found('TASK-002').task.lastRun).toBe('2026-12-21 08:00');
    });

    it('keeps what others wrote to the board after this store had read it', () => {
      // Arrange
      write('NEXT.md', NEXT_FROM_3_1);
      const openedEarlier = openStore();
      write('NEXT.md', NEXT_FROM_3_1.replace('Old title', 'New title') + ADDED_TASK);

      // Act
      openedEarlier.recordRun('TASK-001', 'ok', NOW);

      // Assert
      expect(read('NEXT.md')).toBe(
        NEXT_FROM_3_1.replace('Old title', 'New title').replace(LAST_RUN_LINE, '') + ADDED_TASK,
      );
      expect(openedEarlier.findTask('TASK-011')?.stateName).toBe('Next');
    });

    it('starts over from the new contents when the board changes while its runs are moved', () => {
      // Arrange
      const { fileStore, taskStore } = openBoard(tasksDir);
      const addMissing = fileStore.runLog.addMissing.bind(fileStore.runLog);
      vi.spyOn(fileStore.runLog, 'addMissing').mockImplementationOnce((entries) => {
        addMissing(entries);
        write('RECURRING.md', BOARD_FROM_3_1.replace('Check the stores.', 'Check every store.'));
      });

      // Act
      taskStore.recordRun('TASK-001', 'ok', NOW);

      // Assert
      expect(read('RECURRING.md')).toBe(
        BOARD_WITHOUT_RUNS.replace('Check the stores.', 'Check every store.'),
      );
      expect(found('TASK-001').task.runs).toHaveLength(4);
    });

    it('leaves the markdown alone when the board never stops changing, and loses no run', () => {
      // Arrange
      const { fileStore, taskStore } = openBoard(tasksDir);
      const addMissing = fileStore.runLog.addMissing.bind(fileStore.runLog);
      let edits = 0;
      vi.spyOn(fileStore.runLog, 'addMissing').mockImplementation((entries) => {
        addMissing(entries);
        edits += 1;
        write('RECURRING.md', BOARD_FROM_3_1.replace('Check the stores.', `Edit ${edits}.`));
      });

      // Act
      taskStore.recordRun('TASK-001', 'ok', NOW);

      // Assert
      expect(read('RECURRING.md')).toBe(
        BOARD_FROM_3_1.replace('Check the stores.', `Edit ${edits}.`),
      );
      expect(found('TASK-001').task.runs).toHaveLength(4);
    });

    it('shows each run once when another branch brings the old markdown back', () => {
      // Arrange
      openStore().recordRun('TASK-001', 'ok', NOW);

      // Act
      write('RECURRING.md', BOARD_FROM_3_1);

      // Assert
      const { task } = found('TASK-001');
      expect(task.lastRun).toBe('2026-12-25 09:30');
      expect(task.runs).toHaveLength(4);
    });
  });

  it.each([
    ['the task that ran', 'TASK-001'],
    ['its neighbour in the file', 'TASK-002'],
  ])('keeps logged runs out of the markdown when %s is edited', (_case, editedId) => {
    // Arrange
    write('RECURRING.md', BOARD_WITHOUT_RUNS);
    openStore().recordRun('TASK-001', 'ok', NOW);

    // Act
    openStore().updateTask(editedId, { title: 'Renamed' });

    // Assert
    expect(read('RECURRING.md')).toContain(`## ${editedId}: Renamed`);
    expect(read('RECURRING.md')).not.toMatch(/Last run|### Runs/);
  });

  // An agent without the tools adds its line by hand, so the file has to read like the rest of the board.
  it('writes one markdown line per run, the newest last', () => {
    // Arrange
    write('RECURRING.md', BOARD_FROM_3_1);

    // Act
    openStore().recordRun('TASK-001', 'ok', NOW);

    // Assert
    expect(read(RUN_LOG_FILE)).toBe(
      `# Runs

- TASK-001 — 2026-12-23 07:01
- TASK-001 — a note someone added by hand
- TASK-001 — 2026-12-24 07:05 — all current — really
- TASK-002 — 2026-12-21 08:00
- TASK-001 — 2026-12-25 09:30 — ok
`,
    );
  });

  // Two agents may finish in the same minute with the same words; both runs happened.
  it('keeps two identical runs recorded in the same minute', () => {
    // Arrange
    write('RECURRING.md', BOARD_WITHOUT_RUNS);
    openStore().recordRun('TASK-001', 'ok', NOW);

    // Act
    openStore().recordRun('TASK-001', 'ok', NOW);

    // Assert
    expect(found('TASK-001').task.runs).toHaveLength(2);
  });

  describe('a damaged log', () => {
    beforeEach(() => write('RECURRING.md', BOARD_WITHOUT_RUNS));

    it.each([
      ['is missing', undefined],
      ['is empty', ''],
      ['holds no run lines', 'garbage\n<<<<<<< HEAD\n'],
      ['names no time', '- TASK-001\n- TASK-001 — yesterday\n'],
    ])('treats the task as never run when the log %s', (_case, content) => {
      // Arrange
      writeLog(content);

      // Act
      const { task, stateName } = found('TASK-001');

      // Assert
      expect(task.lastRun).toBeUndefined();
      expect(isDueWork(task, stateName, NOW)).toBe(true);
    });

    it('loses only the broken line and names it in a warning', () => {
      // Arrange
      writeLog(
        '\uFEFF- TASK-001 — 2026-12-25 08:00\r\nbroken\r\n- TASK-001 — 2026-12-25 09:00 — ok\r\n',
      );

      // Act
      const store = openStore();

      // Assert
      expect(store.findTask('TASK-001')?.task.runs).toEqual([
        '2026-12-25 09:00 — ok',
        '2026-12-25 08:00',
      ]);
      expect(store.getWarnings()).toEqual([
        { fileName: RUN_LOG_FILE, warnings: [expect.objectContaining({ line: 2 })] },
      ]);
    });

    it('still opens the board, with a warning, when the log cannot be read', () => {
      // Arrange
      fs.mkdirSync(path.join(tasksDir, RUN_LOG_FILE), { recursive: true });

      // Act
      const store = openStore();

      // Assert
      expect(store.getTasksByState('Recurring')).toHaveLength(2);
      expect(store.getWarnings()).toHaveLength(1);
    });

    // This file is the only copy of the history, so a line the reader rejects is left for the user to repair.
    it('keeps a line it cannot read when the next run is recorded', () => {
      // Arrange
      writeLog('- TASK-001 — 2026-12-25 08:00 — ok\n- TASK-001 - 2026-12-25 09:00 - plain hyphens');

      // Act
      openStore().recordRun('TASK-001', 'ok', NOW);

      // Assert
      expect(read(RUN_LOG_FILE)).toBe(
        `- TASK-001 — 2026-12-25 08:00 — ok
- TASK-001 - 2026-12-25 09:00 - plain hyphens
- TASK-001 — 2026-12-25 09:30 — ok
`,
      );
      expect(found('TASK-001').task.runs).toHaveLength(2);
    });
  });

  describe('.tasks/.gitignore', () => {
    it.each([
      ['a file without the line', '*.tmp\n', '*.tmp\nlocal/\n'],
      ['a file with no final line break', '*.tmp', '*.tmp\nlocal/\n'],
      ['a file with Windows line endings', '*.tmp\r\n', '*.tmp\r\nlocal/\r\n'],
      ['a file that has the line', '/local/\n*.tmp\n', '/local/\n*.tmp\n'],
    ])('adds only what is missing to %s', (_case, before, after) => {
      // Arrange
      write('RECURRING.md', BOARD_WITHOUT_RUNS);
      write('.gitignore', before);

      // Act
      openStore().recordRun('TASK-001', 'ok', NOW);

      // Assert
      expect(read('.gitignore')).toBe(after);
    });
  });

  describe('in a git repository', () => {
    beforeEach(() => {
      git('init', '--quiet');
      git('config', 'core.autocrlf', 'false');
    });

    it('leaves the working tree clean on a new board', () => {
      // Arrange
      write('RECURRING.md', BOARD_WITHOUT_RUNS);
      commitAll();

      // Act
      openStore().recordRun('TASK-001', 'ok', NOW);

      // Assert
      expect(git('status', '--porcelain')).toBe('');
    });

    it('changes tracked files on a 3.1 board once: with the first run', () => {
      // Arrange
      write('RECURRING.md', BOARD_FROM_3_1);
      fs.rmSync(path.join(tasksDir, '.gitignore'));
      commitAll();
      openStore().recordRun('TASK-001', 'first', NOW);
      const changedByFirstRun = git('status', '--porcelain');
      commitAll();

      // Act
      openStore().recordRun('TASK-002', 'second', NOW);

      // Assert
      expect(changedByFirstRun).toBe(' M .tasks/RECURRING.md\n?? .tasks/.gitignore\n');
      expect(git('status', '--porcelain')).toBe('');
    });

    it('is not visible to git once a run is recorded', () => {
      write('RECURRING.md', BOARD_WITHOUT_RUNS);

      openStore().recordRun('TASK-001', 'ok', NOW);

      expect(openBoard(tasksDir).fileStore.runLog.isVisibleToGit()).toBe(false);
    });

    it('is visible to git when git already tracks it, which .gitignore cannot hide', () => {
      // Arrange
      write('RECURRING.md', BOARD_WITHOUT_RUNS);
      openStore().recordRun('TASK-001', 'ok', NOW);

      // Act
      git('add', '--force', `.tasks/${RUN_LOG_FILE}`);

      // Assert
      expect(openBoard(tasksDir).fileStore.runLog.isVisibleToGit()).toBe(true);
    });

    it('is visible to git when a later rule includes it again', () => {
      // Arrange
      write('RECURRING.md', BOARD_WITHOUT_RUNS);
      write('.gitignore', `local/*\n!${RUN_LOG_FILE}\n`);

      // Act
      openStore().recordRun('TASK-001', 'ok', NOW);

      // Assert
      expect(openBoard(tasksDir).fileStore.runLog.isVisibleToGit()).toBe(true);
    });
  });

  it('is not reported as visible to git outside a repository', () => {
    expect(openBoard(tasksDir).fileStore.runLog.isVisibleToGit()).toBe(false);
  });

  function openStore() {
    return openBoard(tasksDir).taskStore;
  }

  function found(taskId: string) {
    const hit = openStore().findTask(taskId);
    expect(hit, `${taskId} is not on the board`).not.toBeNull();
    return hit!;
  }

  function read(name: string) {
    return fs.readFileSync(path.join(tasksDir, name), 'utf8');
  }

  function write(name: string, content: string) {
    fs.writeFileSync(path.join(tasksDir, name), content);
  }

  function writeLog(content: string | undefined) {
    if (content === undefined) return;
    fs.mkdirSync(path.join(tasksDir, 'local'), { recursive: true });
    write(RUN_LOG_FILE, content);
  }

  function git(...args: string[]) {
    return execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
  }

  function commitAll() {
    git('add', '--all');
    git(
      ...['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid'],
      ...['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false'],
      ...['commit', '--quiet', '--message', 'Board'],
    );
  }
});
