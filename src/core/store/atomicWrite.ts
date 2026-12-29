import * as fs from 'fs';
import { errorCode } from '../util/errors.js';

export type RenameFile = (from: string, to: string) => void;
export type WriteFile = (filePath: string, content: string) => void;

const writeUtf8: WriteFile = (filePath, content) => fs.writeFileSync(filePath, content, 'utf-8');

const BUSY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const BUSY_RETRY_DELAYS_MS = [10, 25, 50, 100, 200];

let tempSequence = 0;

export function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function isBusyError(error: unknown): boolean {
  return BUSY_CODES.has(errorCode(error) ?? '');
}

export function tempPathFor(filePath: string): string {
  tempSequence += 1;
  return `${filePath}.${process.pid}.${tempSequence}.tmp`;
}

// WHY: Windows refuses to rename or delete a file while another handle holds it open (a second writer, an editor, antivirus); it clears within milliseconds.
export function retryWhileBusy<T>(action: () => T, delays = BUSY_RETRY_DELAYS_MS): T {
  const [delay, ...laterDelays] = delays;
  if (delay === undefined) return action();
  try {
    return action();
  } catch (error) {
    if (!isBusyError(error)) throw error;
  }
  pause(delay);
  return retryWhileBusy(action, laterDelays);
}

export function renameWithRetry(
  from: string,
  to: string,
  rename: RenameFile = fs.renameSync,
): void {
  retryWhileBusy(() => rename(from, to));
}

export function writeFileAtomic(
  filePath: string,
  content: string,
  rename: RenameFile = fs.renameSync,
  write: WriteFile = writeUtf8,
): void {
  const tempPath = tempPathFor(filePath);
  try {
    write(tempPath, content);
    renameWithRetry(tempPath, filePath, rename);
  } catch (error) {
    fs.rmSync(tempPath, { force: true });
    throw error;
  }
}
