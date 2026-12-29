import { Task } from '../model/task.js';
import { daysSince, parseTimestamp } from '../util/time.js';

export interface ArchiveKind {
  filePrefix: string;
  label: string;
}

export const TASK_ARCHIVE: ArchiveKind = { filePrefix: 'DONE', label: 'Done' };
export const WORK_LOG_ARCHIVE: ArchiveKind = { filePrefix: 'WORK_LOG', label: 'Work log' };

export const DEFAULT_WORK_LOG_CONTENT = `# Work Log

Top-level trace of completed work and key decisions. One entry per task moved to Done — newest at top. Keep entries short (3–5 lines); detailed steps stay in each task's \`### Plan\` in \`DONE.md\`.

**Entry template** (insert after this header, before existing entries):

\`\`\`markdown
## TASK-### — YYYY-MM-DD
**What:** One-line summary of what was delivered.
**Decisions:** Key choices made and why (skip if none).
**Outcome:** Result or follow-ups (skip if obvious from What).

---
\`\`\`
`;

const UNDATED_BUCKET = 'undated';
const ARCHIVE_FILE_RE = /^(DONE|WORK_LOG)-(undated|\d{4})\.md$/;

export interface ArchiveResult {
  archived: number;
  files: string[];
}

export function archiveFileName(kind: ArchiveKind, date: string | undefined): string {
  const parsed = parseTimestamp(date);
  const bucket = parsed === null ? UNDATED_BUCKET : String(parsed.getUTCFullYear());
  return `${kind.filePrefix}-${bucket}.md`;
}

export function archiveHeading(fileName: string): string {
  const match = ARCHIVE_FILE_RE.exec(fileName);
  if (!match) return 'Archived';

  const [, filePrefix, bucket] = match;
  const kind = filePrefix === WORK_LOG_ARCHIVE.filePrefix ? WORK_LOG_ARCHIVE : TASK_ARCHIVE;
  return `${kind.label} — ${bucket}`;
}

export function isDateArchivable(
  value: string | undefined,
  afterDays: number,
  now = new Date(),
): boolean {
  if (!(afterDays > 0)) return false;
  const age = daysSince(value, now);
  return age === null || age >= afterDays;
}

export function isArchivable(task: Task, afterDays: number, now = new Date()): boolean {
  return isDateArchivable(task.updatedAt, afterDays, now);
}

export interface ArchivePlan<T> {
  keep: T[];
  byFile: Map<string, T[]>;
}

interface Datable<T> {
  kind: ArchiveKind;
  dateOf: (item: T) => string | undefined;
}

function planByDate<T>(
  items: T[],
  { kind, dateOf }: Datable<T>,
  afterDays: number,
  now: Date,
): ArchivePlan<T> {
  const plan: ArchivePlan<T> = { keep: [], byFile: new Map() };
  for (const item of items) {
    const date = dateOf(item);
    const isMoving = isDateArchivable(date, afterDays, now);
    listFor(plan, isMoving ? archiveFileName(kind, date) : null).push(item);
  }
  return plan;
}

function listFor<T>({ keep, byFile }: ArchivePlan<T>, fileName: string | null): T[] {
  if (fileName === null) return keep;
  const moving = byFile.get(fileName) ?? [];
  byFile.set(fileName, moving);
  return moving;
}

export function planArchive(tasks: Task[], afterDays: number, now = new Date()): ArchivePlan<Task> {
  return planByDate(
    tasks,
    { kind: TASK_ARCHIVE, dateOf: ({ updatedAt }) => updatedAt },
    afterDays,
    now,
  );
}

export function planWorkLogArchive(
  entries: WorkLogEntry[],
  afterDays: number,
  now: Date,
): ArchivePlan<WorkLogEntry> {
  return planByDate(
    entries,
    { kind: WORK_LOG_ARCHIVE, dateOf: ({ date }) => date },
    afterDays,
    now,
  );
}

export interface WorkLogEntry {
  id: string;
  date: string;
  text: string;
}

export interface WorkLogEntryDraft {
  id: string;
  date: string;
  what: string;
  decisions?: string;
  outcome?: string;
}

export function renderWorkLogEntry(draft: WorkLogEntryDraft): string {
  const lines = [`## ${draft.id} — ${draft.date}`, `**What:** ${draft.what}`];
  if (draft.decisions) lines.push(`**Decisions:** ${draft.decisions}`);
  if (draft.outcome) lines.push(`**Outcome:** ${draft.outcome}`);
  lines.push('', '---');
  return lines.join('\n');
}

export function splitWorkLog(content: string): { header: string; entries: WorkLogEntry[] } {
  const lines = content.split('\n');
  const heading = /^## ([A-Z]+-\d+) — (\d{4}-\d{2}-\d{2})\s*$/;

  const starts: number[] = [];
  lines.forEach((line, index) => {
    if (heading.test(line)) starts.push(index);
  });

  if (starts.length === 0) return { header: content, entries: [] };

  const entries: WorkLogEntry[] = [];
  for (const [i, from] of starts.entries()) {
    const to = starts[i + 1] ?? lines.length;
    const [, id, date] = heading.exec(lines[from] ?? '') ?? [];
    if (id === undefined || date === undefined) continue;
    entries.push({ id, date, text: lines.slice(from, to).join('\n').replace(/\s+$/, '') });
  }

  return { header: lines.slice(0, starts[0]).join('\n').replace(/\s+$/, ''), entries };
}

export function joinWorkLog(header: string, entries: WorkLogEntry[]): string {
  const body = entries.map((entry) => entry.text).join('\n\n');
  return `${header}\n\n${body}\n`.replace(/\n{4,}/g, '\n\n\n');
}
