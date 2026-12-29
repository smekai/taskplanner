import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCK_FILE, withBoardLock } from '../../src/core/store/boardLock.js';

const SHORT_WAIT_MS = 40;
const THIS_HOST = `${process.platform}:${os.hostname()}`;

describe('withBoardLock', () => {
  let tasksDir: string;
  let lockPath: string;

  beforeEach(() => {
    tasksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-lock-'));
    lockPath = path.join(tasksDir, LOCK_FILE);
  });

  afterEach(() => {
    fs.rmSync(tasksDir, { recursive: true, force: true, maxRetries: 5 });
  });

  it('holds the lock while the change runs and leaves nothing behind', () => {
    const isHeld = withBoardLock(tasksDir, () => fs.existsSync(lockPath));

    expect(isHeld).toBe(true);
    expect(fs.readdirSync(tasksDir)).toEqual([]);
  });

  // exFAT and some network drives.
  it('works on a file system without hard links', () => {
    // Arrange
    const link = () => {
      throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
    };
    const readOwner = () => JSON.parse(fs.readFileSync(lockPath, 'utf8'));

    // Act
    const owner = withBoardLock(tasksDir, readOwner, { link });

    // Assert
    expect(owner.pid).toBe(process.pid);
    expect(fs.readdirSync(tasksDir)).toEqual([]);
  });

  it('gives the lock back when the change fails', () => {
    const failing = () =>
      withBoardLock(tasksDir, () => {
        throw new Error('disk full');
      });

    expect(failing).toThrow('disk full');
    expect(fs.existsSync(lockPath)).toBe(false);
  });

  it('lets a change make another one, and stays held until the outer one ends', () => {
    const isHeldAfterInner = withBoardLock(tasksDir, () => {
      withBoardLock(tasksDir, () => undefined);
      return fs.existsSync(lockPath);
    });

    expect(isHeldAfterInner).toBe(true);
  });

  // A slow or suspended owner still finishes its write later, so its lock is never taken by age.
  it.each([
    ['a running process, however old the lock is', { pid: process.pid, host: THIS_HOST }],
    ['a process on another machine or in a container', { pid: 1, host: 'linux:elsewhere' }],
  ])('refuses to write while the lock belongs to %s', (_case, owner) => {
    // Arrange
    const lock = JSON.stringify({ ...owner, token: 'theirs' });
    fs.writeFileSync(lockPath, lock);
    fs.utimesSync(lockPath, new Date(0), new Date(0));

    // Act
    const change = () => withBoardLock(tasksDir, () => 'written', { timeoutMs: SHORT_WAIT_MS });

    // Assert
    expect(change).toThrow(LOCK_FILE);
    expect(fs.readFileSync(lockPath, 'utf8')).toBe(lock);
  });

  it('refuses to write when the lock does not say whose it is', () => {
    fs.writeFileSync(lockPath, '');

    expect(() => withBoardLock(tasksDir, () => 'written', { timeoutMs: SHORT_WAIT_MS })).toThrow(
      LOCK_FILE,
    );
    expect(fs.existsSync(lockPath)).toBe(true);
  });

  it('takes over the lock of a process that died', () => {
    // Arrange
    const { pid } = spawnSync(process.execPath, ['--version']);
    fs.writeFileSync(lockPath, JSON.stringify({ pid, host: THIS_HOST, token: 'dead' }));

    // Act
    const result = withBoardLock(tasksDir, () => 'written', { timeoutMs: SHORT_WAIT_MS });

    // Assert
    expect(result).toBe('written');
    expect(fs.readdirSync(tasksDir)).toEqual([]);
  });

  // Both died: the writer with the lock, then a waiter that was just removing it.
  it.each([1, 2])('takes over when %i waiters died while removing a dead lock', (waiters) => {
    // Arrange
    const { pid } = spawnSync(process.execPath, ['--version']);
    leaveLocks(pid, waiters);

    // Act
    const result = withBoardLock(tasksDir, () => 'written');

    // Assert
    expect(result).toBe('written');
    expect(fs.readdirSync(tasksDir)).toEqual([]);
  });

  it('waits for a living process that is removing a dead lock', () => {
    // Arrange
    const { pid } = spawnSync(process.execPath, ['--version']);
    leaveLocks(pid, 0);
    const breaker = JSON.stringify({ pid: process.pid, host: THIS_HOST, token: 'removing' });
    fs.writeFileSync(`${lockPath}.break`, breaker);

    // Act
    const change = () => withBoardLock(tasksDir, () => 'written', { timeoutMs: SHORT_WAIT_MS });

    // Assert
    expect(change).toThrow(LOCK_FILE);
    expect(fs.readFileSync(`${lockPath}.break`, 'utf8')).toBe(breaker);
    expect(fs.existsSync(lockPath)).toBe(true);
  });

  function leaveLocks(pid: number, breakers: number) {
    for (let level = 0; level <= breakers; level++) {
      const lock = JSON.stringify({ pid, host: THIS_HOST, token: `dead-${level}` });
      fs.writeFileSync(`${lockPath}${'.break'.repeat(level)}`, lock);
    }
  }

  // The other process claims the lock after this one saw it free and before it could link its own.
  it('never overwrites a lock that another process has just taken', () => {
    // Arrange
    const theirs = JSON.stringify({ pid: process.ppid, host: THIS_HOST, token: 'theirs' });
    const link = () => {
      fs.writeFileSync(lockPath, theirs);
      throw Object.assign(new Error('EEXIST'), { code: 'EEXIST' });
    };

    // Act
    const attempt = () =>
      withBoardLock(tasksDir, () => undefined, { timeoutMs: SHORT_WAIT_MS, link });

    // Assert
    expect(attempt).toThrow(/Another TaskPlanner process/);
    expect(fs.readFileSync(lockPath, 'utf8')).toBe(theirs);
  });

  it('leaves a lock that is no longer its own', () => {
    withBoardLock(tasksDir, () => {
      fs.writeFileSync(lockPath, JSON.stringify({ pid: 1, host: 'x', token: 'someone else' }));
    });

    expect(fs.readFileSync(lockPath, 'utf8')).toContain('someone else');
  });
});
