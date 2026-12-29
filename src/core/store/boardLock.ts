import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { errorCode } from '../util/errors.js';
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

  const owner: LockOwner = {
    pid: process.pid,
    host: `${process.platform}:${os.hostname()}`,
    token: randomUUID(),
  };
  acquire(lockPath, owner, timeoutMs, link);
  heldByThisProcess.add(lockPath);
  try {
    return action();
  } finally {
    heldByThisProcess.delete(lockPath);
    if (readOwner(lockPath)?.token === owner.token) removeFile(lockPath);
  }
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

// WHY: a link puts the lock in place with its owner already inside; a process killed between creating and writing a file would leave a lock nobody can attribute. Some file systems have no links, so a copy is the fallback.
function tryClaim(targetPath: string, owner: LockOwner, link: LinkFile): boolean {
  if (fs.existsSync(targetPath)) return false;
  const signedPath = tempPathFor(targetPath);
  try {
    fs.writeFileSync(signedPath, JSON.stringify(owner));
    linkOrCopy(signedPath, targetPath, link);
    return true;
  } catch (error) {
    if (errorCode(error) === 'EEXIST' || isBusyError(error)) return false;
    throw error;
  } finally {
    discard(signedPath);
  }
}

function linkOrCopy(signedPath: string, targetPath: string, link: LinkFile): void {
  try {
    link(signedPath, targetPath);
  } catch (error) {
    if (errorCode(error) === 'EEXIST') throw error;
    fs.copyFileSync(signedPath, targetPath, fs.constants.COPYFILE_EXCL);
  }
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

function lockOwner(value: unknown): LockOwner | null {
  if (typeof value !== 'object' || value === null) return null;
  if (!('pid' in value) || !('host' in value) || !('token' in value)) return null;
  if (
    typeof value.pid !== 'number' ||
    typeof value.host !== 'string' ||
    typeof value.token !== 'string'
  ) {
    return null;
  }
  return { pid: value.pid, host: value.host, token: value.token };
}

function readOwner(lockPath: string): LockOwner | null {
  try {
    return lockOwner(JSON.parse(fs.readFileSync(lockPath, 'utf-8')));
  } catch {
    return null;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return errorCode(error) !== 'ESRCH';
  }
}
