import type { ParseIssue } from '../model/parseResult.js';
import type { Task } from '../model/task.js';
import { withoutBom } from '../util/text.js';
import { parseTimestamp } from '../util/time.js';

export const RUN_LOG_FILE = 'local/RUNS.md';
export const MAX_RUNS = 50;

const RUN_SEPARATOR = ' — ';
export const RUN_LOG_HEADING = '# Runs\n\n';
const LOG_LINE_RE = /^[-*] +(\S+) — (.*\S)\s*$/;

export interface RunEntry {
  task: string;
  at?: string;
  result?: string;
}

export type RunLog = ReadonlyMap<string, readonly RunEntry[]>;

export interface RunLogParse {
  log: RunLog;
  warnings: ParseIssue[];
}

function groupByTask(entries: readonly RunEntry[]): Map<string, RunEntry[]> {
  const log = new Map<string, RunEntry[]>();
  for (const entry of entries) {
    const runs = log.get(entry.task);
    if (runs) runs.push(entry);
    else log.set(entry.task, [entry]);
  }
  return log;
}

function runEntryOrNull(line: string): RunEntry | null {
  const [, task, run] = line.match(LOG_LINE_RE) ?? [];
  return task && run ? entryFromRunLine(task, run) : null;
}

export function parseRunLog(text: string): RunLogParse {
  const entries: RunEntry[] = [];
  const brokenLines: number[] = [];
  for (const [index, line] of withoutBom(text).split(/\r?\n/).entries()) {
    if (!line.trim() || line.startsWith('#')) continue;
    const entry = runEntryOrNull(line);
    if (entry) entries.push(entry);
    else brokenLines.push(index + 1);
  }
  const [firstBroken] = brokenLines;
  const warnings =
    firstBroken === undefined
      ? []
      : [
          {
            line: firstBroken,
            message: `${brokenLines.length} line(s) are not run records and are ignored; expected "- TASK-001 — YYYY-MM-DD HH:mm — result".`,
          },
        ];
  return { log: groupByTask(entries), warnings };
}

export function runLogLines(entries: readonly RunEntry[]): string {
  return entries.map((entry) => `- ${entry.task}${RUN_SEPARATOR}${runLineOf(entry)}\n`).join('');
}

function runLineOf({ at, result }: RunEntry): string {
  return [at, result].filter(Boolean).join(RUN_SEPARATOR);
}

function entryFromRunLine(task: string, line: string): RunEntry {
  const [at = '', ...result] = line.split(RUN_SEPARATOR);
  if (!parseTimestamp(at)) return { task, result: line };
  return result.length > 0 ? { task, at, result: result.join(RUN_SEPARATOR) } : { task, at };
}

export function hasMarkdownRuns(task: Task): boolean {
  return task.lastRun !== undefined || (task.runs ?? []).length > 0;
}

export function markdownRuns(task: Task): RunEntry[] {
  const entries = [...(task.runs ?? [])].reverse().map((line) => entryFromRunLine(task.id, line));
  const { lastRun } = task;
  if (!lastRun || entries.some(({ at }) => at === lastRun)) return entries;
  return [...entries, entryFromRunLine(task.id, lastRun)];
}

export function withoutMarkdownRuns(task: Task): Task {
  if (!hasMarkdownRuns(task)) return task;
  const stripped = { ...task };
  delete stripped.lastRun;
  delete stripped.runs;
  return stripped;
}

function timeOf(entry: RunEntry): number {
  return parseTimestamp(entry.at)?.getTime() ?? 0;
}

export function runsMissingFrom(log: RunLog, entries: readonly RunEntry[]): RunEntry[] {
  return entries.filter(
    (entry) => !log.get(entry.task)?.some((logged) => runLineOf(logged) === runLineOf(entry)),
  );
}

export function withLoggedRuns(task: Task, log: RunLog): Task {
  const logged = log.get(task.id);
  if (!logged) return task;
  const newestFirst = [...runsMissingFrom(log, markdownRuns(task)), ...logged]
    .sort((a, b) => timeOf(a) - timeOf(b))
    .slice(-MAX_RUNS)
    .reverse();
  return {
    ...task,
    lastRun: newestFirst.find((entry) => entry.at)?.at,
    runs: newestFirst.map(runLineOf),
  };
}
