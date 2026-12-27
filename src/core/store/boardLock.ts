import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { isBusyError, pause, retryWhileBusy } from './atomicWrite.js';

export const LOCK_FILE = '.write-lock';

const LOCK_TIMEOUT_MS = 5_000;
const POLL_MS = 5;

interface LockOwner {
  pid: number;
  host: string;
  token: string;
}

const heldByThisProcess = new Set<string>();

export function withBoardLock<T>(
  tasksDir: string,
  action: () => T,
  timeoutMs = LOCK_TIMEOUT_MS,
): T {
  const lockPath = path.resolve(tasksDir, LOCK_FILE);
  if (heldByThisProcess.has(lockPath)) return action();

  const owner: LockOwner = { pid: process.pid, host: hostName(), token: randomUUID() };
  acquire(lockPath, owner, timeoutMs);
  heldByThisProcess.add(lockPath);
  try {
    return action();
  } finally {
    heldByThisProcess.delete(lockPath);
    release(lockPath, owner);
  }
}

function hostName(): string {
  return `${process.platform}:${os.hostname()}`;
}

function acquire(lockPath: string, owner: LockOwner, timeoutMs: number): void {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  while (!tryCreate(lockPath, owner)) {
    removeLockOfDeadOwner(lockPath, owner);
    if (Date.now() >= deadline) {
      throw new Error(
        `Another TaskPlanner process is writing to this board, so nothing was changed. Try again; if no other process is running, delete ${lockPath}.`,
      );
    }
    pause(POLL_MS * (1 + Math.random()));
  }
}

function release(lockPath: string, owner: LockOwner): void {
  if (readOwner(lockPath)?.token === owner.token) removeFile(lockPath);
}

function tryCreate(filePath: string, owner: LockOwner): boolean {
  try {
    fs.writeFileSync(filePath, JSON.stringify(owner), { flag: 'wx' });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST' || isBusyError(error)) return false;
    fs.rmSync(filePath, { force: true });
    throw error;
  }
}

// WHY: two waiters can both see the dead owner; without the second file the slower one would delete the lock the faster one has just taken.
function removeLockOfDeadOwner(lockPath: string, self: LockOwner): void {
  const owner = readOwner(lockPath);
  if (!owner || owner.host !== self.host || isAlive(owner.pid)) return;

  const breakerPath = `${lockPath}.break`;
  if (!tryCreate(breakerPath, self)) return;
  try {
    if (readOwner(lockPath)?.token === owner.token) removeFile(lockPath);
  } finally {
    removeFile(breakerPath);
  }
}

function removeFile(filePath: string): void {
  retryWhileBusy(() => fs.rmSync(filePath, { force: true }));
}

function readOwner(lockPath: string): LockOwner | null {
  try {
    const owner = JSON.parse(fs.readFileSync(lockPath, 'utf-8')) as Partial<LockOwner> | null;
    return typeof owner?.pid === 'number' && owner.host && owner.token
      ? { pid: owner.pid, host: owner.host, token: owner.token }
      : null;
  } catch {
    return null;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}
