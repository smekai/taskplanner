import * as fs from 'fs';
import { promises as fsPromises } from 'fs';
import * as path from 'path';
import { Task } from '../model/task.js';
import { TaskState } from '../model/state.js';
import { TaskPlannerConfig } from '../model/config.js';
import { ParseResult } from '../model/parseResult.js';
import { parseTasks } from '../parser/taskParser.js';
import { serializeBoard, serializeStateFile, serializeTask } from '../parser/taskSerializer.js';
import {
  DEFAULT_WORK_LOG_CONTENT,
  joinWorkLog,
  renderWorkLogEntry,
  splitWorkLog,
  type WorkLogEntryDraft,
} from './archive.js';
import { writeFileAtomic } from './atomicWrite.js';
import { RunLogFile } from './runLogFile.js';

export interface PreparedWrite {
  filePath: string;
  content: string;
  isUnchanged: boolean;
}

export class FileStore {
  readonly runLog: RunLogFile;

  constructor(private tasksDir: string) {
    this.runLog = new RunLogFile(tasksDir);
  }

  readState(state: TaskState): ParseResult {
    const filePath = path.join(this.tasksDir, state.fileName);
    if (!fs.existsSync(filePath)) {
      return { tasks: [], errors: [], warnings: [], segments: [] };
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    return parseTasks(content);
  }

  prepareState(state: TaskState, tasks: Task[]): PreparedWrite {
    const filePath = path.join(this.tasksDir, state.fileName);
    const exists = fs.existsSync(filePath);
    const original = exists ? fs.readFileSync(filePath, 'utf-8') : '';
    const content =
      original.trim().length > 0
        ? serializeBoard(parseTasks(original).segments, tasks)
        : serializeStateFile(state.name, tasks);
    return { filePath, content, isUnchanged: exists && content === original };
  }

  replaceIfUnchanged(state: TaskState, original: string, tasks: Task[]): boolean {
    const content = serializeBoard(parseTasks(original).segments, tasks);
    if (this.readRawContent(state) !== original) return false;
    writeFileAtomic(this.getStateFilePath(state), content);
    return true;
  }

  commitWrites(writes: PreparedWrite[]): void {
    for (const write of writes) {
      if (!write.isUnchanged) writeFileAtomic(write.filePath, write.content);
    }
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
    const filePath = path.join(this.tasksDir, state.fileName);
    try {
      const content = await fsPromises.readFile(filePath, 'utf-8');
      return parseTasks(content);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        return { tasks: [], errors: [], warnings: [], segments: [] };
      }
      throw e;
    }
  }

  async readRawContentAsync(state: TaskState): Promise<string> {
    const filePath = path.join(this.tasksDir, state.fileName);
    try {
      return await fsPromises.readFile(filePath, 'utf-8');
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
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
    const workLogPath = path.join(this.tasksDir, 'WORK_LOG.md');
    if (!fs.existsSync(workLogPath)) {
      fs.writeFileSync(workLogPath, DEFAULT_WORK_LOG_CONTENT, 'utf-8');
    }
    this.runLog.keepOutOfGit();
  }

  getStateFilePath(state: TaskState): string {
    return path.join(this.tasksDir, state.fileName);
  }

  readRawContent(state: TaskState): string {
    const filePath = path.join(this.tasksDir, state.fileName);
    if (!fs.existsSync(filePath)) {
      return '';
    }
    return fs.readFileSync(filePath, 'utf-8');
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
    const filePath = path.join(this.archiveDir(), fileName);
    return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
  }

  readWorkLog(): string {
    const filePath = path.join(this.tasksDir, 'WORK_LOG.md');
    return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
  }

  prependWorkLogEntry(draft: WorkLogEntryDraft): boolean {
    const current = this.readWorkLog();
    if (!current) return false;

    const { header, entries } = splitWorkLog(current);
    const entry = { id: draft.id, date: draft.date, text: renderWorkLogEntry(draft) };
    this.writeWorkLog(joinWorkLog(header, [entry, ...entries]));
    return true;
  }

  writeWorkLog(content: string): void {
    writeFileAtomic(path.join(this.tasksDir, 'WORK_LOG.md'), content);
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
