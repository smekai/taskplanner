import * as fs from 'fs';
import { promises as fsPromises } from 'fs';
import * as path from 'path';
import type { Task } from '../model/task.js';
import type { TaskState } from '../model/state.js';
import type { TaskPlannerConfig } from '../model/config.js';
import type { BoardSegment, ParseResult } from '../model/parseResult.js';
import { parseTasks } from '../parser/taskParser.js';
import { errorCode } from '../util/errors.js';
import { serializeBoard, serializeStateFile, serializeTask } from '../parser/taskSerializer.js';
import {
  DEFAULT_WORK_LOG_CONTENT,
  joinWorkLog,
  renderWorkLogEntry,
  splitWorkLog,
  type WorkLogEntryDraft,
} from './archive.js';
import { retryWhileBusy, writeFileAtomic } from './atomicWrite.js';
import { withBoardLock } from './boardLock.js';
import { RunLogFile } from './runLogFile.js';

export interface PreparedWrite {
  filePath: string;
  original: string;
  content: string;
  isUnchanged: boolean;
}

export class BoardChangedError extends Error {
  constructor(fileName: string) {
    super(`${fileName} was changed by someone else at the same moment; try again.`);
  }
}

export class PartlyWrittenError extends BoardChangedError {}

const WORK_LOG_FILE = 'WORK_LOG.md';

function readTextOrEmpty(filePath: string): string {
  return retryWhileBusy(() => (fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : ''));
}

export class FileStore {
  readonly runLog: RunLogFile;

  constructor(private readonly tasksDir: string) {
    this.runLog = new RunLogFile(tasksDir);
  }

  readState(state: TaskState): ParseResult {
    return parseTasks(this.readRawContent(state));
  }

  prepareState(
    state: TaskState,
    tasks: Task[],
    segments: BoardSegment[] = this.readState(state).segments,
  ): PreparedWrite {
    const filePath = path.join(this.tasksDir, state.fileName);
    const original = segments.map((segment) => segment.raw).join('');
    const content =
      original.trim().length > 0
        ? serializeBoard(segments, tasks)
        : serializeStateFile(state.name, tasks);
    const isUnchanged = content === original && fs.existsSync(filePath);
    return { filePath, original, content, isUnchanged };
  }

  commitWrites(writes: PreparedWrite[]): void {
    for (const { filePath, original } of writes) {
      if (readTextOrEmpty(filePath) !== original)
        throw new BoardChangedError(path.basename(filePath));
    }
    const [first, ...later] = writes.filter(({ isUnchanged }) => !isUnchanged);
    if (first) this.replaceFile(first);
    for (const write of later) this.replaceLaterFile(write);
  }

  private replaceLaterFile(write: PreparedWrite): void {
    try {
      this.replaceFile(write);
    } catch (error) {
      const isEdited = error instanceof BoardChangedError;
      throw isEdited ? new PartlyWrittenError(path.basename(write.filePath)) : error;
    }
  }

  replaceFile({ filePath, original, content }: Omit<PreparedWrite, 'isUnchanged'>): void {
    writeFileAtomic(filePath, content, (from, to) => {
      if (readTextOrEmpty(to) !== original) throw new BoardChangedError(path.basename(to));
      fs.renameSync(from, to);
    });
  }

  writeState(state: TaskState, tasks: Task[]): void {
    this.commitWrites([this.prepareState(state, tasks)]);
  }

  readAllStates(config: TaskPlannerConfig): Map<string, ParseResult> {
    const result = new Map<string, ParseResult>();
    for (const state of config.states) {
      result.set(state.name, this.readState(state));
    }
    return result;
  }

  async readStateAsync(state: TaskState): Promise<ParseResult> {
    return parseTasks(await this.readRawContentAsync(state));
  }

  async readRawContentAsync(state: TaskState): Promise<string> {
    const filePath = path.join(this.tasksDir, state.fileName);
    try {
      return await fsPromises.readFile(filePath, 'utf-8');
    } catch (e) {
      const code = errorCode(e);
      if (code === 'ENOENT') {
        return '';
      }
      throw e;
    }
  }

  async readAllStatesAsync(config: TaskPlannerConfig): Promise<Map<string, ParseResult>> {
    const result = new Map<string, ParseResult>();
    for (const state of config.states) {
      result.set(state.name, await this.readStateAsync(state));
    }
    return result;
  }

  ensureDirectory(): void {
    if (!fs.existsSync(this.tasksDir)) {
      fs.mkdirSync(this.tasksDir, { recursive: true });
    }
  }

  initializeStateFiles(config: TaskPlannerConfig): void {
    this.ensureDirectory();
    for (const state of config.states) {
      const filePath = path.join(this.tasksDir, state.fileName);
      if (!fs.existsSync(filePath)) {
        const content = serializeStateFile(state.name, []);
        fs.writeFileSync(filePath, content, 'utf-8');
      }
    }
    const workLogPath = path.join(this.tasksDir, WORK_LOG_FILE);
    if (!fs.existsSync(workLogPath)) {
      fs.writeFileSync(workLogPath, DEFAULT_WORK_LOG_CONTENT, 'utf-8');
    }
    this.runLog.keepOutOfGit();
  }

  getStateFilePath(state: TaskState): string {
    return path.join(this.tasksDir, state.fileName);
  }

  readRawContent(state: TaskState): string {
    return readTextOrEmpty(this.getStateFilePath(state));
  }

  archiveDir(): string {
    return path.join(this.tasksDir, 'archive');
  }

  listArchiveFiles(): string[] {
    const dir = this.archiveDir();
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.md'))
      .sort();
  }

  readArchiveRaw(fileName: string): string {
    return readTextOrEmpty(path.join(this.archiveDir(), fileName));
  }

  readWorkLog(): string {
    return readTextOrEmpty(path.join(this.tasksDir, WORK_LOG_FILE));
  }

  prependWorkLogEntry(draft: WorkLogEntryDraft): boolean {
    return withBoardLock(this.tasksDir, () => {
      const current = this.readWorkLog();
      if (!current) return false;

      const { header, entries } = splitWorkLog(current);
      const entry = { id: draft.id, date: draft.date, text: renderWorkLogEntry(draft) };
      this.writeWorkLog(joinWorkLog(header, [entry, ...entries]));
      return true;
    });
  }

  replaceWorkLog(original: string, content: string): void {
    this.replaceFile({ filePath: path.join(this.tasksDir, WORK_LOG_FILE), original, content });
  }

  writeWorkLog(content: string): void {
    writeFileAtomic(path.join(this.tasksDir, WORK_LOG_FILE), content);
  }

  writeArchiveRaw(fileName: string, content: string): void {
    const dir = this.archiveDir();
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(path.join(dir, fileName), content);
  }

  writeArchive(fileName: string, header: string, tasks: Task[]): void {
    this.writeArchiveRaw(fileName, serializeStateFile(header, tasks));
  }

  appendArchive(fileName: string, header: string, tasks: Task[]): void {
    const existing = this.readArchiveRaw(fileName);
    if (!existing.trim()) {
      this.writeArchive(fileName, header, tasks);
      return;
    }
    const sections = tasks.map((task) => `${serializeTask(task)}\n\n---\n`).join('\n');
    this.writeArchiveRaw(fileName, `${existing.replace(/\s+$/, '')}\n\n${sections}`);
  }
}
