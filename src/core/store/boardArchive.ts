import { Task } from '../model/task.js';
import { parseTasks } from '../parser/taskParser.js';
import { serializeTask } from '../parser/taskSerializer.js';
import {
  WorkLogEntry,
  archiveHeading,
  joinWorkLog,
  planArchive,
  planWorkLogArchive,
  splitWorkLog,
} from './archive.js';
import { FileStore } from './fileStore.js';

export interface ArchivedTasks {
  keep: Task[];
  archived: number;
  files: string[];
}

function itemsNotIn<T>(archived: T[], moving: T[], textOf: (item: T) => string): T[] {
  const known = new Set(archived.map(textOf));
  return moving.filter((item) => !known.has(textOf(item)));
}

function appendTasks(fileStore: FileStore, fileName: string, moving: Task[]): number {
  const { tasks } = parseTasks(fileStore.readArchiveRaw(fileName));
  const fresh = itemsNotIn(tasks, moving, serializeTask);
  if (fresh.length > 0) fileStore.appendArchive(fileName, archiveHeading(fileName), fresh);
  return fresh.length;
}

export function archiveTasks(
  fileStore: FileStore,
  tasks: Task[],
  afterDays: number,
  now: Date,
): ArchivedTasks {
  const { keep, byFile } = planArchive(tasks, afterDays, now);
  const counts = [...byFile].map(([fileName, moving]) => appendTasks(fileStore, fileName, moving));
  return {
    keep,
    archived: counts.reduce((sum, count) => sum + count, 0),
    files: [...byFile.keys()],
  };
}

function appendEntries(fileStore: FileStore, fileName: string, moving: WorkLogEntry[]): void {
  const { header, entries } = splitWorkLog(fileStore.readArchiveRaw(fileName));
  const fresh = itemsNotIn(entries, moving, ({ text }) => text);
  if (fresh.length === 0) return;
  const heading = header || `# ${archiveHeading(fileName)}`;
  fileStore.writeArchiveRaw(fileName, joinWorkLog(heading, [...entries, ...fresh]));
}

export function archiveWorkLog(fileStore: FileStore, afterDays: number, now: Date): string[] {
  const content = fileStore.readWorkLog();
  const { header, entries } = splitWorkLog(content);
  const { keep, byFile } = planWorkLogArchive(entries, afterDays, now);
  if (byFile.size === 0) return [];

  for (const [fileName, moving] of byFile) appendEntries(fileStore, fileName, moving);
  fileStore.replaceWorkLog(content, joinWorkLog(header, keep));
  return [...byFile.keys()];
}
