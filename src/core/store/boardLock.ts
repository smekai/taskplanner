import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { isBusyError, pause, retryWhileBusy, tempPathFor } from './atomicWrite.js';

export const LOCK_FILE = '.write-lock';

const LOCK_TIMEOUT_MS = 5_000;
const POLL_MS = 5;

interface LockOwner {
  pid: number;
  host: string;
  token: string;
}

type LinkFile = (existingPath: string, newPath: string) => void;

interface LockOptions {
  timeoutMs?: number;
  link?: LinkFile;
}

const heldByThisProcess = new Set<string>();

export function withBoardLock<T>(
  tasksDir: string,
  action: () => T,
  { timeoutMs = LOCK_TIMEOUT_MS, link = fs.linkSync }: LockOptions = {},
): T {
  const lockPath = path.resolve(tasksDir, LOCK_FILE);
  if (heldByThisProcess.has(lockPath)) return action();

  const owner: LockOwner = { pid: process.pid, host: hostName(), token: randomUUID() };
  acquire(lockPath, owner, timeoutMs, link);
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

function acquire(lockPath: string, owner: LockOwner, timeoutMs: number, link: LinkFile): void {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  while (!tryClaim(lockPath, owner, link)) {
    removeLockOfDeadOwner(lockPath, owner, link);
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

// WHY: a link puts the lock in place with its owner already inside; a process killed between creating and writing a file would leave a lock nobody can attribute. Some file systems have no links, so a copy is the fallback.
function tryClaim(targetPath: string, owner: LockOwner, link: LinkFile): boolean {
  if (fs.existsSync(targetPath)) return false;
  const signedPath = tempPathFor(targetPath);
  try {
    fs.writeFileSync(signedPath, JSON.stringify(owner));
    linkOrCopy(signedPath, targetPath, link);
    return true;
  } catch (error) {
    if (isTaken(error) || isBusyError(error)) return false;
    throw error;
  } finally {
    discard(signedPath);
  }
}

function linkOrCopy(signedPath: string, targetPath: string, link: LinkFile): void {
  try {
    link(signedPath, targetPath);
  } catch (error) {
    if (isTaken(error)) throw error;
    fs.copyFileSync(signedPath, targetPath, fs.constants.COPYFILE_EXCL);
  }
}

function isTaken(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'EEXIST';
}

// WHY: two waiters can both see the dead owner; without the second file the slower one would delete the lock the faster one has just taken. That file is a lock too, so its owner can die as well and is handled the same way.
function removeLockOfDeadOwner(lockPath: string, self: LockOwner, link: LinkFile): void {
  const owner = readOwner(lockPath);
  if (!owner || owner.host !== self.host || isAlive(owner.pid)) return;

  const breakerPath = `${lockPath}.break`;
  if (!tryClaim(breakerPath, self, link)) {
    removeLockOfDeadOwner(breakerPath, self, link);
    return;
  }
  try {
    if (readOwner(lockPath)?.token === owner.token) removeFile(lockPath);
  } finally {
    removeFile(breakerPath);
  }
}

function discard(filePath: string): void {
  try {
    removeFile(filePath);
  } catch {
    return;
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
