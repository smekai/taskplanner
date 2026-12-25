import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import {
  RUN_LOG_FILE,
  RunEntry,
  RunLog,
  RunLogParse,
  addRun,
  parseRunLog,
  serializeRunLog,
} from '../parser/runLog.js';
import { writeFileAtomic } from './atomicWrite.js';
import { withFileLock } from './fileLock.js';

const IGNORED_FOLDER_LINE = 'local/';
const IGNORES_LOCAL_FOLDER_RE = /^\/?local(\/\*{0,2})?$/;
const GIT_TIMEOUT_MS = 5_000;

export class RunLogFile {
  private readonly filePath: string;

  constructor(private readonly tasksDir: string) {
    this.filePath = path.join(tasksDir, RUN_LOG_FILE);
  }

  read(): RunLogParse {
    try {
      return parseRunLog(this.readText());
    } catch (error) {
      const message = `The run history could not be read (${(error as Error).message}); recurring tasks show as never run.`;
      return { log: new Map(), warnings: [{ line: 1, message }] };
    }
  }

  record(run: RunEntry, moved: readonly RunEntry[]): RunLog {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    this.keepOutOfGit();
    return withFileLock(`${this.filePath}.lock`, () => {
      const log = addRun(parseRunLog(this.readText()).log, moved, run);
      writeFileAtomic(this.filePath, serializeRunLog(log));
      return log;
    });
  }

  keepOutOfGit(): void {
    const ignorePath = path.join(this.tasksDir, '.gitignore');
    const current = fs.existsSync(ignorePath) ? fs.readFileSync(ignorePath, 'utf-8') : '';
    if (current.split(/\r?\n/).some((line) => IGNORES_LOCAL_FOLDER_RE.test(line.trim()))) return;
    const lineEnding = current.includes('\r\n') ? '\r\n' : '\n';
    const gap = current === '' || current.endsWith('\n') ? '' : lineEnding;
    writeFileAtomic(ignorePath, `${current}${gap}${IGNORED_FOLDER_LINE}${lineEnding}`);
  }

  isTrackedByGit(): boolean {
    try {
      const tracked = execFileSync('git', ['ls-files', '--', RUN_LOG_FILE], {
        cwd: this.tasksDir,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: GIT_TIMEOUT_MS,
        windowsHide: true,
      });
      return tracked.trim().length > 0;
    } catch {
      return false;
    }
  }

  private readText(): string {
    return fs.existsSync(this.filePath) ? fs.readFileSync(this.filePath, 'utf-8') : '';
  }
}
