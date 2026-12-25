import * as fs from 'fs';
import { pause } from './atomicWrite.js';

const STALE_LOCK_MS = 5_000;
const LOCK_WAIT_MS = 10_000;
const LOCK_RETRY_MS = 15;

// WHY: Windows answers EPERM, EACCES or EBUSY, not EEXIST, while another process is deleting the same lock file.
const LOCK_HELD_CODES = new Set(['EEXIST', 'EPERM', 'EACCES', 'EBUSY']);

function isLockHeld(error: unknown): boolean {
  return LOCK_HELD_CODES.has((error as NodeJS.ErrnoException).code ?? '');
}

function release(lockPath: string): void {
  fs.rmSync(lockPath, { force: true, recursive: true, maxRetries: 5 });
}

function releaseIfAbandoned(lockPath: string): void {
  const stat = fs.statSync(lockPath, { throwIfNoEntry: false });
  if (stat && Date.now() - stat.mtimeMs > STALE_LOCK_MS) release(lockPath);
}

function acquire(lockPath: string): void {
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      fs.writeFileSync(lockPath, String(process.pid), { flag: 'wx' });
      return;
    } catch (error) {
      if (!isLockHeld(error) || Date.now() > deadline) throw error;
    }
    releaseIfAbandoned(lockPath);
    pause(LOCK_RETRY_MS);
  }
}

export function withFileLock<T>(lockPath: string, action: () => T): T {
  acquire(lockPath);
  try {
    return action();
  } finally {
    release(lockPath);
  }
}
