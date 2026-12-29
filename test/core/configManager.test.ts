import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ConfigManager } from '../../src/core/config/configManager.js';
import { createDefaultConfig } from '../../src/core/model/config.js';
import { present } from '../present.js';

describe('ConfigManager', () => {
  let tmpDir: string;
  let configManager: ConfigManager;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-test-'));
    configManager = new ConfigManager(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns default config when no file exists', () => {
    // Arrange
    // beforeEach left the folder without config.json.

    // Act
    const config = configManager.load();

    // Assert
    expect(config.version).toBe(4);
    expect(config.idPrefix).toBe('TASK');
    expect(config.nextId).toBe(1);
    expect(config.states).toHaveLength(6);
    expect(config.taskplannerVersion).toBe('');
    expect(config.aiPlanRequired).toBe(true);
    expect(config.readmeAttribution).toBe(true);
  });

  it('strips the legacy sortBy field and bumps to the current schema', () => {
    // Arrange
    fs.writeFileSync(
      path.join(tmpDir, 'config.json'),
      JSON.stringify({ version: 2, idPrefix: 'ACME', nextId: 42, sortBy: 'priority' }),
    );

    // Act
    const config = configManager.load();

    // Assert
    expect(config).not.toHaveProperty('sortBy');
    expect(config.version).toBe(4);
    expect(config.idPrefix).toBe('ACME');
    expect(config.nextId).toBe(42);
    const onDisk = JSON.parse(fs.readFileSync(path.join(tmpDir, 'config.json'), 'utf-8'));
    expect('sortBy' in onDisk).toBe(false);
  });

  it('records the current schema even when there was nothing to change', () => {
    // Arrange
    // A v2 file that already lacks sortBy and already has Rejected and Recurring: the migration
    // finds nothing to change, but the file must still be marked as having reached the current schema.
    const states = [
      { name: 'Backlog', fileName: 'BACKLOG.md', order: 0 },
      { name: 'Next', fileName: 'NEXT.md', order: 1 },
      { name: 'In Progress', fileName: 'IN_PROGRESS.md', order: 2 },
      { name: 'Done', fileName: 'DONE.md', order: 3 },
      { name: 'Rejected', fileName: 'REJECTED.md', order: 4 },
      { name: 'Recurring', fileName: 'RECURRING.md', order: 5 },
    ];
    fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify({ version: 2, states }));

    // Act
    const version = configManager.load().version;

    // Assert
    expect(version).toBe(4);
    const onDisk = JSON.parse(fs.readFileSync(path.join(tmpDir, 'config.json'), 'utf-8'));
    expect(onDisk.version).toBe(4);
  });

  describe('the Recurring state', () => {
    const write = (config: object) =>
      fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify(config));
    const CUSTOM = [
      { name: 'Todo', fileName: 'TODO.md', order: 0 },
      { name: 'Doing', fileName: 'DOING.md', order: 7 },
      { name: 'Rejected', fileName: 'REJECTED.md', order: 8 },
    ];

    it('is added after the last state of an existing board, leaving the others alone', () => {
      // Arrange
      write({ version: 3, states: CUSTOM });

      // Act
      const states = configManager.load().states;

      // Assert
      expect(states.slice(0, 3)).toEqual(CUSTOM);
      expect(present(states[3])).toEqual({ name: 'Recurring', fileName: 'RECURRING.md', order: 9 });
      const onDisk = JSON.parse(fs.readFileSync(path.join(tmpDir, 'config.json'), 'utf-8'));
      expect(onDisk.states).toHaveLength(4);
      expect(onDisk.version).toBe(4);
    });

    it('is added to a config written before versions existed', () => {
      // Arrange
      write({ idPrefix: 'OLD', states: CUSTOM });

      // Act
      const names = configManager.load().states.map((s) => s.name);

      // Assert
      expect(names).toContain('Recurring');
    });

    // An unreadable version must not look like an up-to-date one and skip the migration.
    it('is added when the version is not a number', () => {
      // Arrange
      write({ version: '3', states: CUSTOM });

      // Act
      const names = configManager.load().states.map((s) => s.name);

      // Assert
      expect(names).toContain('Recurring');
    });

    it('stays removed once a migrated board drops it', () => {
      // Arrange
      write({ version: 4, states: CUSTOM });

      // Act
      const names = configManager.load().states.map((s) => s.name);

      // Assert
      expect(names).not.toContain('Recurring');
    });

    // On Windows and macOS RECURRING.md would be the same file as an existing recurring.md.
    it.each([
      { name: 'Routines', fileName: 'recurring.md', order: 2 },
      { name: 'recurring', fileName: 'ROUTINES.md', order: 2 },
    ])('is not added when the board already has $name in $fileName', (existing) => {
      // Arrange
      const own = [...CUSTOM, existing];
      write({ version: 3, states: own });

      // Act
      const states = configManager.load().states;

      // Assert
      expect(states).toEqual(own);
    });

    it('is not added twice when a board already has one', () => {
      // Arrange
      const own = [...CUSTOM, { name: 'Recurring', fileName: 'ROUTINES.md', order: 2 }];
      write({ version: 3, states: own });

      // Act
      const states = configManager.load().states;

      // Assert
      expect(states).toEqual(own);
    });
  });

  // The MCP server runs every tool through load(), so migrating-and-saving there
  // means a *read* tool rewrites the caller's board. A host that validates its own
  // config strictly then rejects what the read produced.
  describe('a load that may not write', () => {
    const UNMIGRATED = {
      idPrefix: 'TASK',
      nextId: 1,
      states: [
        { name: 'Backlog', fileName: 'BACKLOG.md' },
        { name: 'Done', fileName: 'DONE.md' },
      ],
      insertPosition: 'top',
    };
    const writeUnmigrated = () =>
      fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify(UNMIGRATED, null, 2) + '\n');

    it('leaves config.json byte-identical when migration may not be persisted', () => {
      // Arrange
      writeUnmigrated();
      const before = fs.readFileSync(path.join(tmpDir, 'config.json'), 'utf-8');

      // Act
      configManager.load({ persistMigration: false });

      // Assert
      expect(fs.readFileSync(path.join(tmpDir, 'config.json'), 'utf-8')).toBe(before);
    });

    it('still migrates in memory, so the caller reads a usable board', () => {
      // Arrange
      writeUnmigrated();

      // Act
      const config = configManager.load({ persistMigration: false });

      // Assert
      expect(config.version).toBe(4);
      expect(config.states.some((state) => state.name === 'Rejected')).toBe(true);
    });

    it('persists the migration on the next write, which is where a write belongs', () => {
      // Arrange
      writeUnmigrated();
      configManager.load({ persistMigration: false });

      // Act
      configManager.save();

      // Assert
      const onDisk = JSON.parse(fs.readFileSync(path.join(tmpDir, 'config.json'), 'utf-8'));
      expect(onDisk.version).toBe(4);
    });

    it('persists by default, because the extension migrates a project when it opens it', () => {
      // Arrange
      writeUnmigrated();

      // Act
      configManager.load();

      // Assert
      const onDisk = JSON.parse(fs.readFileSync(path.join(tmpDir, 'config.json'), 'utf-8'));
      expect(onDisk.version).toBe(4);
    });
  });

  it('never downgrades a config written by a newer TaskPlanner', () => {
    // Arrange
    fs.writeFileSync(
      path.join(tmpDir, 'config.json'),
      JSON.stringify({ version: 99, idPrefix: 'FUTURE' }),
    );

    // Act
    const version = configManager.load().version;

    // Assert
    expect(version).toBe(99);
  });

  describe('malformed config.json', () => {
    // The failure mode: a bad `states` entry reaches path.join(tasksDir, state.fileName) in
    // FileStore and throws on undefined. Loading must degrade to a usable board instead.
    const write = (content: string) => fs.writeFileSync(path.join(tmpDir, 'config.json'), content);

    it('repairs states given as bare strings', () => {
      // Arrange
      write(JSON.stringify({ states: ['Backlog', 'Next', 'Done'] }));

      // Act
      const config = configManager.load();

      // Assert
      expect(config.states.every((s) => typeof s.fileName === 'string')).toBe(true);
      expect(config.states.map((s) => s.name)).toContain('Backlog');
      expect(configManager.getDiagnostics().length).toBeGreaterThan(0);
    });

    it('repairs a known state that is missing a field', () => {
      // Arrange
      write(JSON.stringify({ states: [{ name: 'Backlog', order: 0 }] }));

      // Act
      const config = configManager.load();

      // Assert
      expect(config.states.find((s) => s.name === 'Backlog')?.fileName).toBe('BACKLOG.md');
      expect(configManager.getDiagnostics().length).toBeGreaterThan(0);
    });

    it('falls back to the default board for an unrecognisable entry', () => {
      // Arrange
      write(JSON.stringify({ states: [{ nonsense: true }] }));

      // Act
      const config = configManager.load();

      // Assert
      expect(config.states).toHaveLength(6);
      expect(configManager.getDiagnostics().length).toBeGreaterThan(0);
    });

    it.each([
      ['truncated JSON', '{ "idPrefix": "X", '],
      ['an empty file', ''],
      ['a JSON array', '[1,2,3]'],
      ['a non-array states', JSON.stringify({ states: 'nope' })],
    ])('does not throw on %s', (_label, content) => {
      // Arrange
      write(content);

      // Act
      const load = () => configManager.load();

      // Assert
      expect(load).not.toThrow();
      expect(configManager.get().states).toHaveLength(6);
    });

    it('reports the real problem once, without a spurious states complaint', () => {
      // Arrange
      write('{ broken');

      // Act
      configManager.load();

      // Assert
      const messages = configManager.getDiagnostics().map((d) => d.message);
      expect(messages).toHaveLength(1);
      expect(present(messages[0])).toContain('could not be parsed');
    });

    it('reports nothing for a clean config', () => {
      // Arrange
      write(JSON.stringify({ version: 3, idPrefix: 'OK' }));

      // Act
      configManager.load();

      // Assert
      expect(configManager.getDiagnostics()).toEqual([]);
    });
  });

  it('changes one setting without putting back an old copy of the others', () => {
    // Arrange
    configManager.load();
    const agent = new ConfigManager(tmpDir);
    agent.load();
    agent.update({ nextId: 77 });
    agent.save();

    // Act
    configManager.change({ aiPlanRequired: false });

    // Assert
    const onDisk = new ConfigManager(tmpDir).load();
    expect(onDisk.nextId).toBe(77);
    expect(onDisk.aiPlanRequired).toBe(false);
  });

  // Windows PowerShell 5 and some editors put a byte order mark at the start of a UTF-8 file.
  it('reads a config that starts with a byte order mark', () => {
    // Arrange
    fs.writeFileSync(path.join(tmpDir, 'config.json'), '\uFEFF{"version":4,"idPrefix":"ISO"}');

    // Act
    const loaded = configManager.load();

    // Assert
    expect(loaded.idPrefix).toBe('ISO');
    expect(configManager.getDiagnostics()).toEqual([]);
  });

  it('writes a changed prefix so a new manager reads it back', () => {
    // Arrange
    configManager.load();
    configManager.update({ idPrefix: 'BUG' });

    // Act
    configManager.save();

    // Assert
    const loaded = new ConfigManager(tmpDir).load();
    expect(loaded.idPrefix).toBe('BUG');
  });

  it('hands out the next ID', () => {
    // Arrange
    configManager.load();

    // Act
    const first = configManager.getNextId();

    // Assert
    expect(first).toBe('TASK-001');
  });

  it('advances the counter after handing out an ID', () => {
    // Arrange
    configManager.load();
    configManager.getNextId();

    // Act
    const second = configManager.getNextId();

    // Assert
    expect(second).toBe('TASK-002');
  });

  it('creates the tasks directory when save finds it missing', () => {
    // Arrange
    const nestedDir = path.join(tmpDir, 'nested', '.tasks');
    const manager = new ConfigManager(nestedDir);
    manager.load();

    // Act
    manager.save();

    // Assert
    expect(fs.existsSync(path.join(nestedDir, 'config.json'))).toBe(true);
  });

  it('raises nextId to the floor and writes it', () => {
    // Arrange
    configManager.load();
    expect(configManager.get().nextId).toBe(1);

    // Act
    const changed = configManager.reconcileNextId(42);

    // Assert
    expect(changed).toBe(true);
    expect(configManager.get().nextId).toBe(42);
    expect(new ConfigManager(tmpDir).load().nextId).toBe(42);
  });

  it('leaves nextId alone when the floor is lower', () => {
    // Arrange
    configManager.load();
    configManager.update({ nextId: 100 });
    configManager.save();

    // Act
    const lowered = configManager.reconcileNextId(50);

    // Assert
    expect(lowered).toBe(false);
    expect(configManager.get().nextId).toBe(100);
  });

  it('leaves nextId alone when the floor is the same', () => {
    // Arrange
    configManager.load();
    configManager.update({ nextId: 100 });
    configManager.save();

    // Act
    const same = configManager.reconcileNextId(100);

    // Assert
    expect(same).toBe(false);
    expect(configManager.get().nextId).toBe(100);
  });

  it('picks up a nextId another process wrote', () => {
    // Arrange
    configManager.load();
    const other = new ConfigManager(tmpDir);
    other.load();
    other.update({ nextId: 77 });
    other.save();

    // Act
    configManager.reloadFromDisk();

    // Assert
    expect(configManager.get().nextId).toBe(77);
  });

  it('keeps the fields a config file names and fills in the rest', () => {
    // Arrange
    fs.writeFileSync(
      path.join(tmpDir, 'config.json'),
      JSON.stringify({ version: 1, idPrefix: 'CUSTOM', nextId: 50 }),
    );

    // Act
    const config = configManager.load();

    // Assert
    expect(config.idPrefix).toBe('CUSTOM');
    expect(config.nextId).toBe(50);
    expect(config.states).toHaveLength(6);
  });

  describe('config field validation', () => {
    const write = (value: unknown) =>
      fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify(value));

    it('rejects a non-array priorities instead of handing consumers something that throws', () => {
      // Arrange
      // createTask does config.priorities.map(...); an object here used to crash at use.
      write({ version: 3, priorities: {} });

      // Act
      const config = configManager.load();

      // Assert
      expect(Array.isArray(config.priorities)).toBe(true);
      expect(config.priorities.length).toBeGreaterThan(0);
      expect(configManager.getDiagnostics().length).toBeGreaterThan(0);
    });

    it('repairs every scalar field independently', () => {
      // Arrange
      write({
        version: 'three',
        idPrefix: 42,
        nextId: -5,
        tags: [1, 2],
        insertPosition: 'sideways',
        aiPlanRequired: 'yes',
      });

      // Act
      const config = configManager.load();

      // Assert
      expect(typeof config.idPrefix).toBe('string');
      expect(config.nextId).toBeGreaterThan(0);
      expect(config.tags).toEqual([]);
      expect(config.insertPosition).toBe('top');
      expect(config.aiPlanRequired).toBe(true);
      expect(configManager.getDiagnostics().length).toBeGreaterThanOrEqual(6);
    });

    it('passes unknown keys through so a newer version does not lose settings', () => {
      // Arrange
      write({ version: 3, somethingNew: { nested: true } });
      configManager.load();

      // Act
      configManager.save();

      // Assert
      const onDisk = JSON.parse(fs.readFileSync(path.join(tmpDir, 'config.json'), 'utf-8'));
      expect(onDisk.somethingNew).toEqual({ nested: true });
    });

    it('preserves an unreadable config before defaults overwrite it', () => {
      // Arrange
      // Fail-open loading must not become silent data loss: allocating a task ID saves the config,
      // so the first create used to erase a file the user could still have repaired.
      fs.writeFileSync(path.join(tmpDir, 'config.json'), '{ broken but precious');
      configManager.load();

      // Act
      configManager.save();

      // Assert
      const backups = fs.readdirSync(tmpDir).filter((f) => f.startsWith('config.invalid-'));
      expect(backups).toHaveLength(1);
      expect(fs.readFileSync(path.join(tmpDir, present(backups[0])), 'utf-8')).toBe(
        '{ broken but precious',
      );
      expect(configManager.getDiagnostics().some((d) => d.message.includes('preserved'))).toBe(true);
    });

    it('does not leave a backup for a config it could read', () => {
      // Arrange
      write({ version: 3, idPrefix: 'OK' });
      configManager.load();

      // Act
      configManager.save();

      // Assert
      expect(fs.readdirSync(tmpDir).filter((f) => f.startsWith('config.invalid-'))).toHaveLength(0);
    });

    // A writer gating on the flag would otherwise refuse forever, because the only path
    // that cleared it was save() -> quarantineUnreadable().
    it('stops reporting a config as unreadable once the file it could not read is gone', () => {
      // Arrange
      fs.writeFileSync(path.join(tmpDir, 'config.json'), '{ broken but precious');
      configManager.load({ persistMigration: false });
      expect(configManager.isConfigUnreadable()).toBe(true);
      fs.rmSync(path.join(tmpDir, 'config.json'));

      // Act
      configManager.reloadFromDisk();

      // Assert
      expect(configManager.isConfigUnreadable()).toBe(false);
      expect(configManager.getDiagnostics()).toEqual([]);
      expect(configManager.get().idPrefix).toBe(createDefaultConfig().idPrefix);
    });

    // A caller that writes to the board needs to refuse before it puts a default config
    // where a broken one was, and a diagnostic message is not something to match on.
    it('counts an empty file as unreadable, not as a config without settings', () => {
      // Arrange
      fs.writeFileSync(path.join(tmpDir, 'config.json'), '');

      // Act
      configManager.load({ persistMigration: false });

      // Assert
      expect(configManager.isConfigUnreadable()).toBe(true);
      expect(configManager.getDiagnostics()).toHaveLength(1);
    });

    it('reports a config nobody could read apart from one it merely migrated', () => {
      // Arrange
      fs.writeFileSync(path.join(tmpDir, 'config.json'), '{ broken but precious');
      configManager.load({ persistMigration: false });
      expect(configManager.isConfigUnreadable()).toBe(true);
      write({ version: 1, idPrefix: 'OK' });

      // Act
      configManager.load({ persistMigration: false });

      // Assert
      expect(configManager.isConfigUnreadable()).toBe(false);
    });
  });
});
