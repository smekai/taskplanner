import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ConfigManager } from '../../src/core/config/configManager.js';
import { FileStore } from '../../src/core/store/fileStore.js';
import { TaskStore } from '../../src/core/store/taskStore.js';
import {
  TASK_ARCHIVE,
  WORK_LOG_ARCHIVE,
  archiveFileName,
  isDateArchivable,
  splitWorkLog,
} from '../../src/core/store/archive.js';
import { Priority } from '../../src/core/model/task.js';
import { present } from '../present.js';

const NOW = new Date('2026-08-27T12:00:00Z');

describe('archiveFileName', () => {
  it('buckets by year', () => {
    expect(archiveFileName(TASK_ARCHIVE, '2026-03-16 10:00')).toBe('DONE-2026.md');
    expect(archiveFileName(TASK_ARCHIVE, '2026-08-27 10:00')).toBe('DONE-2026.md');
    expect(archiveFileName(TASK_ARCHIVE, '2025-06-30')).toBe('DONE-2025.md');
  });

  it('names both archive kinds the same way', () => {
    expect(archiveFileName(WORK_LOG_ARCHIVE, '2026-03-01')).toBe('WORK_LOG-2026.md');
    expect(archiveFileName(WORK_LOG_ARCHIVE, undefined)).toBe('WORK_LOG-undated.md');
  });

  it('gives undated entries their own bucket rather than inventing a date', () => {
    expect(archiveFileName(TASK_ARCHIVE, undefined)).toBe('DONE-undated.md');
    expect(archiveFileName(TASK_ARCHIVE, 'sometime last year')).toBe('DONE-undated.md');
  });
});

describe('isDateArchivable', () => {
  it('is disabled when no threshold is configured', () => {
    // The upgrade-safety property: an unset config must never move anything.
    expect(isDateArchivable('2020-01-01', 0, NOW)).toBe(false);
    expect(isDateArchivable(undefined, 0, NOW)).toBe(false);
  });

  it('compares age against the threshold', () => {
    expect(isDateArchivable('2026-01-01', 90, NOW)).toBe(true);
    expect(isDateArchivable('2026-08-20', 90, NOW)).toBe(false);
  });

  it('treats an unusable date as archivable', () => {
    expect(isDateArchivable(undefined, 90, NOW)).toBe(true);
    expect(isDateArchivable('whenever', 90, NOW)).toBe(true);
  });
});

describe('TaskStore.archiveCompleted', () => {
  let tmpDir: string;
  let store: TaskStore;
  let configManager: ConfigManager;
  let fileStore: FileStore;

  const setup = (archiveDoneAfterDays?: number) => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-test-'));
    fs.writeFileSync(
      path.join(tmpDir, 'config.json'),
      JSON.stringify({ version: 3, idPrefix: 'T', nextId: 1, archiveDoneAfterDays }),
    );
    configManager = new ConfigManager(tmpDir);
    configManager.load();
    fileStore = new FileStore(tmpDir);
    fileStore.initializeStateFiles(configManager.get());
    store = new TaskStore(configManager, fileStore);
    store.reload();
  };

  const writeDone = (body: string) => {
    fs.writeFileSync(path.join(tmpDir, 'DONE.md'), body);
    store.reload();
  };

  const writeWorkLog = (entries: string) =>
    fs.writeFileSync(path.join(tmpDir, 'WORK_LOG.md'), `# Work Log\n\n${entries}\n`);

  const done = (id: string, date: string, extra = '') =>
    `## ${id}: Task ${id}\n**Priority:** P2\n**Updated:** ${date}\n${extra}\nbody for ${id}\n\n---\n`;

  afterEach(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  it('does nothing when the setting is absent', () => {
    // Arrange
    setup(undefined);
    writeDone(`# Done\n\n${done('T-001', '2020-01-01')}`);

    // Act
    const result = store.archiveCompleted(NOW);

    // Assert
    expect(result.archived).toBe(0);
    expect(fs.existsSync(path.join(tmpDir, 'archive'))).toBe(false);
    expect(fs.readFileSync(path.join(tmpDir, 'DONE.md'), 'utf-8')).toContain('T-001');
  });

  it('moves old tasks out and keeps recent ones', () => {
    // Arrange
    setup(90);
    writeDone(`# Done\n\n${done('T-001', '2026-01-15')}\n${done('T-002', '2026-08-20')}`);

    // Act
    const result = store.archiveCompleted(NOW);

    // Assert
    expect(result.archived).toBe(1);
    expect(result.files).toEqual(['DONE-2026.md']);
    const doneMd = fs.readFileSync(path.join(tmpDir, 'DONE.md'), 'utf-8');
    expect(doneMd).not.toContain('T-001');
    expect(doneMd).toContain('T-002');
    expect(fs.readFileSync(path.join(tmpDir, 'archive', 'DONE-2026.md'), 'utf-8')).toContain(
      'body for T-001',
    );
  });

  it('leaves the archive unchanged when nothing new is old enough', () => {
    // Arrange
    setup(90);
    writeDone(`# Done\n\n${done('T-001', '2026-01-15')}`);
    store.archiveCompleted(NOW);
    const after = fs.readFileSync(path.join(tmpDir, 'archive', 'DONE-2026.md'), 'utf-8');

    // Act
    const again = store.archiveCompleted(NOW);

    // Assert
    expect(again.archived).toBe(0);
    expect(fs.readFileSync(path.join(tmpDir, 'archive', 'DONE-2026.md'), 'utf-8')).toBe(after);
  });

  it('appends to an archive file rather than replacing it', () => {
    // Arrange
    setup(90);
    writeDone(`# Done\n\n${done('T-001', '2026-01-15')}`);
    store.archiveCompleted(NOW);
    writeDone(`# Done\n\n${done('T-002', '2026-02-20')}`);

    // Act
    store.archiveCompleted(NOW);

    // Assert
    const archive = fs.readFileSync(path.join(tmpDir, 'archive', 'DONE-2026.md'), 'utf-8');
    expect(archive).toContain('T-001');
    expect(archive).toContain('T-002');
  });

  it('never reissues an archived task ID', () => {
    // Arrange
    // Persist the observed ID floor before removing completed tasks from the live board.
    setup(90);
    writeDone(`# Done\n\n${done('T-001', '2026-01-15')}\n${done('T-002', '2026-01-16')}`);
    store.archiveCompleted(NOW);
    const freshConfig = new ConfigManager(tmpDir);
    freshConfig.load({ persistMigration: false });
    store = new TaskStore(freshConfig, fileStore);
    store.reloadState('Backlog');

    // Act
    const created = store.createTask(
      { title: 'New work', description: '', priority: Priority.P2, tags: [] },
      'Backlog',
    );

    // Assert
    expect(fs.readFileSync(path.join(tmpDir, 'DONE.md'), 'utf-8')).not.toContain('T-00');
    expect(created.id).toBe('T-003');
  });

  it('never destroys archive content it cannot parse', () => {
    // Arrange
    // Reported on PR #8: the append reparsed and reserialized the archive, so a file holding a
    // malformed heading plus user-authored prose was rewritten with only the new task.
    setup(90);
    const precious =
      '# Done — 2026\n\n## T-001 Missing colon\n\nUser notes that must survive.\n\n---\n';
    fs.mkdirSync(path.join(tmpDir, 'archive'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'archive', 'DONE-2026.md'), precious);
    writeDone(`# Done\n\n${done('T-002', '2026-01-15')}`);

    // Act
    store.archiveCompleted(NOW);

    // Assert
    const archived = fs.readFileSync(path.join(tmpDir, 'archive', 'DONE-2026.md'), 'utf-8');
    expect(archived).toContain('User notes that must survive.');
    expect(archived).toContain('## T-001 Missing colon');
    expect(archived).toContain('## T-002:');
  });

  it('does not duplicate a task when an interrupted run is retried', () => {
    // Arrange
    // Reported on PR #8: the archive is written before DONE.md, so a crash in between left the
    // task in both files and the retry appended it to the archive a second time.
    setup(90);
    writeDone(`# Done\n\n${done('T-002', '2026-01-15')}`);
    const realCommitWrites = fileStore.commitWrites.bind(fileStore);
    fileStore.commitWrites = () => {
      throw new Error('interrupted after the archive was written');
    };
    expect(() => store.archiveCompleted(NOW)).toThrow('interrupted');
    fileStore.commitWrites = realCommitWrites;
    store.reload();

    // Act
    store.archiveCompleted(NOW);

    // Assert
    const archived = fs.readFileSync(path.join(tmpDir, 'archive', 'DONE-2026.md'), 'utf-8');
    expect(archived.match(/^## T-002:/gm)).toHaveLength(1);
  });

  it('archives a task that was reopened and finished again, next to its first version', () => {
    // Arrange
    setup(90);
    writeDone(`# Done\n\n${done('T-001', '2026-01-15')}`);
    store.archiveCompleted(NOW);
    writeDone(`# Done\n\n${done('T-001', '2026-03-20', '**Tags:** reopened\n')}`);

    // Act
    const result = store.archiveCompleted(NOW);

    // Assert
    const archived = fs.readFileSync(path.join(tmpDir, 'archive', 'DONE-2026.md'), 'utf-8');
    expect(result.archived).toBe(1);
    expect(archived).toContain('**Updated:** 2026-01-15');
    expect(archived).toContain('**Tags:** reopened');
  });

  it('archives every work log entry of a task, also when an earlier one is archived already', () => {
    // Arrange
    setup(90);
    const logEntry = (date: string, what: string) => `## T-001 — ${date}\n**What:** ${what}\n\n---`;
    writeWorkLog(logEntry('2026-01-15', 'First delivery.'));
    store.archiveCompleted(NOW);
    writeWorkLog(logEntry('2026-03-20', 'Fixed after review.'));

    // Act
    store.archiveCompleted(NOW);

    // Assert
    const archived = fs.readFileSync(path.join(tmpDir, 'archive', 'WORK_LOG-2026.md'), 'utf-8');
    expect(archived).toContain('First delivery.');
    expect(archived).toContain('Fixed after review.');
  });

  it('preserves the task body through the move', () => {
    // Arrange
    setup(90);
    writeDone(`# Done\n\n${done('T-001', '2026-01-15', '**Tags:** core, ci\n')}`);

    // Act
    store.archiveCompleted(NOW);

    // Assert
    const archived = fs.readFileSync(path.join(tmpDir, 'archive', 'DONE-2026.md'), 'utf-8');
    expect(archived).toContain('body for T-001');
    expect(archived).toContain('**Tags:** core, ci');
    expect(archived).toContain('**Updated:** 2026-01-15');
  });

  it('sends undated tasks to their own file', () => {
    // Arrange
    setup(90);
    fs.writeFileSync(
      path.join(tmpDir, 'DONE.md'),
      '# Done\n\n## T-009: Ancient\n**Priority:** P2\n\nno date here\n\n---\n',
    );
    store.reload();

    // Act
    const result = store.archiveCompleted(NOW);

    // Assert
    expect(result.files).toEqual(['DONE-undated.md']);
    expect(fs.readFileSync(path.join(tmpDir, 'archive', 'DONE-undated.md'), 'utf-8')).toContain(
      'T-009',
    );
  });
});

describe('archiveDoneAfterDays validation', () => {
  it('refuses a nonsensical threshold rather than archiving on it', () => {
    // Arrange
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-cfg-'));
    fs.writeFileSync(
      path.join(dir, 'config.json'),
      JSON.stringify({ version: 3, archiveDoneAfterDays: -1 }),
    );
    const cm = new ConfigManager(dir);

    // Act
    const config = cm.load();

    // Assert
    expect(config.archiveDoneAfterDays).toBeUndefined();
    expect(cm.getDiagnostics().length).toBeGreaterThan(0);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('work log archiving', () => {
  const HEADER = [
    '# Work Log',
    '',
    '**Entry template** (insert after this header, before existing entries):',
    '',
    '```markdown',
    '## TASK-### — YYYY-MM-DD',
    '**What:** One-line summary.',
    '',
    '---',
    '```',
    '',
    '---',
  ].join('\n');

  const entry = (id: string, date: string) =>
    `## ${id} — ${date}\n**What:** did ${id}.\n**Outcome:** fine.\n\n---`;

  it('does not mistake the template in the header for an entry', () => {
    // `## TASK-### — YYYY-MM-DD` sits inside the file's own fenced template block.
    const { header, entries } = splitWorkLog(`${HEADER}\n\n${entry('TASK-001', '2026-01-15')}\n`);

    expect(entries).toHaveLength(1);
    expect(present(entries[0]).id).toBe('TASK-001');
    expect(header).toContain('TASK-### — YYYY-MM-DD');
  });

  it('moves old entries out and leaves the header and recent ones', () => {
    // Arrange
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-'));
    fs.writeFileSync(
      path.join(dir, 'config.json'),
      JSON.stringify({ version: 3, idPrefix: 'T', nextId: 1, archiveDoneAfterDays: 90 }),
    );
    fs.writeFileSync(
      path.join(dir, 'WORK_LOG.md'),
      `${HEADER}\n\n${entry('T-002', '2026-08-20')}\n\n${entry('T-001', '2026-01-15')}\n`,
    );
    const cm = new ConfigManager(dir);
    cm.load();
    const store = new TaskStore(cm, new FileStore(dir));
    (store as unknown as { fileStore: FileStore }).fileStore.initializeStateFiles(cm.get());
    store.reload();

    // Act
    const result = store.archiveCompleted(NOW);

    // Assert
    expect(result.files).toContain('WORK_LOG-2026.md');
    const remaining = fs.readFileSync(path.join(dir, 'WORK_LOG.md'), 'utf-8');
    expect(remaining).toContain('# Work Log');
    expect(remaining).toContain('T-002');
    expect(remaining).not.toContain('did T-001');

    const archived = fs.readFileSync(path.join(dir, 'archive', 'WORK_LOG-2026.md'), 'utf-8');
    expect(archived).toContain('**What:** did T-001.');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
