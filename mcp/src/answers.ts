import type { ParseIssue } from '../../src/core/model/parseResult.js';
import { isDueWork } from '../../src/core/model/state.js';
import type { Task } from '../../src/core/model/task.js';
import type { TaskStore } from '../../src/core/store/taskStore.js';
import { isWaiting } from '../../src/core/util/time.js';

const RECENT_RUNS = 7;

interface BoardIssue extends ParseIssue {
  file: string;
}

export interface BoardIssues {
  errors: BoardIssue[];
  warnings: BoardIssue[];
}

export function answer(text: string, structuredContent: Record<string, unknown>) {
  return { content: [{ type: 'text' as const, text }], structuredContent };
}

export function refusal(text: string) {
  return { content: [{ type: 'text' as const, text }], isError: true };
}

export function taskNotFound(taskId: string) {
  return refusal(`Task "${taskId}" not found.`);
}

export function boardIssues(taskStore: TaskStore): BoardIssues {
  return {
    errors: taskStore
      .getErrors()
      .flatMap(({ fileName, errors }) => errors.map((issue) => ({ file: fileName, ...issue }))),
    warnings: taskStore
      .getWarnings()
      .flatMap(({ fileName, warnings }) => warnings.map((issue) => ({ file: fileName, ...issue }))),
  };
}

export function issueReport({ errors, warnings }: BoardIssues): string {
  const lines = [
    ...errors.flatMap(({ file, line, message, raw }) => [
      `ERROR ${file}:${line} ${message}`,
      ...(raw ? [raw] : []),
    ]),
    ...warnings.map(({ file, line, message }) => `WARNING ${file}:${line} ${message}`),
  ];
  return lines.length === 0 ? '' : `\n\nThe board did not read cleanly:\n${lines.join('\n')}`;
}

function labelled(label: string, value: string | undefined, note = ''): string[] {
  return value ? [`${label}: ${value}${note}`] : [];
}

export function formatTask(task: Task, stateName: string): string {
  const notStartable = isWaiting(task.waitingUntil) ? ' (not startable yet)' : '';
  const due = isDueWork(task, stateName) ? ' (due)' : '';
  const metadata = [
    `Priority: ${task.priority}`,
    `Status: ${stateName}`,
    ...labelled('Tags', task.tags.join(', ')),
    ...labelled('Epic', task.epic),
    ...labelled('Assignee', task.assignee),
    ...labelled('Waiting until', task.waitingUntil, notStartable),
    ...labelled('Repeats', task.repeats, ` UTC${due}`),
    ...labelled('Last run', task.lastRun),
    ...labelled('Updated', task.updatedAt),
  ];
  return [`## ${task.id}: ${task.title}`, metadata.join(' | '), ...bodyLines(task)].join('\n');
}

function bodyLines({ description, plan, runs = [] }: Task): string[] {
  return [
    ...(description.trim() ? ['', description.trim()] : []),
    ...(plan?.trim() ? ['', '### Plan', plan.trim()] : []),
    ...(runs.length > 0 ? ['', '### Runs', ...runs.map((run) => `- ${run}`)] : []),
  ];
}

export function structuredTask(task: Task, stateName: string): Record<string, unknown> {
  return {
    ...task,
    state: stateName,
    waiting: isWaiting(task.waitingUntil),
    ...(task.repeats ? { due: isDueWork(task, stateName) } : {}),
  };
}

export function withRecentRuns(task: Task): Task {
  return task.runs ? { ...task, runs: task.runs.slice(0, RECENT_RUNS) } : task;
}
