import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import type { RunEntry, RunLogParse } from '../parser/runLog.js';
import { errorMessage } from '../util/errors.js';
import {
  RUN_LOG_FILE,
  RUN_LOG_HEADING,
  parseRunLog,
  runLogLines,
  runsMissingFrom,
} from '../parser/runLog.js';
import { writeFileAtomic } from './atomicWrite.js';

const IGNORED_FOLDER_LINE = 'local/';
const IGNORES_LOCAL_FOLDER_RE = /^\/?local(\/\*{0,2})?$/;
const GIT_NOT_IGNORED_STATUS = 1;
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
      const message = `The run history could not be read (${errorMessage(error)}); recurring tasks show as never run.`;
      return { log: new Map(), warnings: [{ line: 1, message }] };
    }
  }

  record(run: RunEntry): void {
    this.append([run]);
  }

  addMissing(entries: readonly RunEntry[]): void {
    this.append(runsMissingFrom(parseRunLog(this.readText()).log, entries));
  }

  keepOutOfGit(): void {
    const ignorePath = path.join(this.tasksDir, '.gitignore');
    const current = fs.existsSync(ignorePath) ? fs.readFileSync(ignorePath, 'utf-8') : '';
    if (current.split(/\r?\n/).some((line) => IGNORES_LOCAL_FOLDER_RE.test(line.trim()))) return;
    const lineEnding = current.includes('\r\n') ? '\r\n' : '\n';
    const gap = current === '' || current.endsWith('\n') ? '' : lineEnding;
    writeFileAtomic(ignorePath, `${current}${gap}${IGNORED_FOLDER_LINE}${lineEnding}`);
  }

  isVisibleToGit(): boolean {
    const { status } = spawnSync('git', ['check-ignore', '--quiet', '--', RUN_LOG_FILE], {
      cwd: this.tasksDir,
      stdio: 'ignore',
      timeout: GIT_TIMEOUT_MS,
      windowsHide: true,
    });
    return status === GIT_NOT_IGNORED_STATUS;
  }

  // WHY: one append per call and no rewrite, so agents recording at the same time need no lock and a line nobody can read stays in the file.
  private append(entries: readonly RunEntry[]): void {
    if (entries.length === 0) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    this.keepOutOfGit();
    const current = this.readText();
    let lead = '';
    if (current === '') lead = RUN_LOG_HEADING;
    else if (!current.endsWith('\n')) lead = '\n';
    fs.appendFileSync(this.filePath, `${lead}${runLogLines(entries)}`, 'utf-8');
  }

  private readText(): string {
    return fs.existsSync(this.filePath) ? fs.readFileSync(this.filePath, 'utf-8') : '';
  }
}
