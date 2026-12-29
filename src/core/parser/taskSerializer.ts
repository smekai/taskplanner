import { Task } from '../model/task.js';
import { BoardSegment } from '../model/parseResult.js';
import {
  containsPlanHeading,
  containsRunsHeading,
  endsTaskSection,
  isReservedAttributeKey,
} from './grammar.js';

const GROUP_JOIN = ' | ';
const UNUSABLE_KEY_CHARACTERS = /[|:*]/;

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function bodyOrThrow(
  field: 'description' | 'plan',
  value: string,
  keepsRunHistory: boolean,
): string {
  const body = value.trim();
  if (endsTaskSection(body)) {
    throw new Error(
      `Task ${field} contains a line that would end the task section; remove the separator or heading before serializing.`,
    );
  }
  if (keepsRunHistory && containsRunsHeading(body)) {
    throw new Error(
      `Task ${field} contains a "### Runs" heading, which is reserved for the run history; rename the heading before serializing.`,
    );
  }
  return body;
}

function runLinesOrThrow(runs: string[] | undefined, keepsRunHistory: boolean): string[] {
  const lines = (runs ?? []).map(oneLine).filter(Boolean);
  if (lines.length > 0 && !keepsRunHistory) {
    throw new Error(
      'Task runs need a **Repeats:** or **Last run:** line to be read back as run history; set lastRun before serializing.',
    );
  }
  return lines;
}

function attributeLineOrThrow(rawKey: string, rawValue: string): string {
  const key = oneLine(rawKey);
  const value = oneLine(rawValue);

  if (key.length === 0) {
    throw new Error('Task attribute name is empty; every attribute needs a name.');
  }
  if (UNUSABLE_KEY_CHARACTERS.test(key)) {
    throw new Error(
      `Task attribute name "${key}" contains one of | : *, which the metadata line cannot represent; rename the attribute before serializing.`,
    );
  }
  if (isReservedAttributeKey(key)) {
    throw new Error(
      `Task attribute "${key}" is the name of a built-in field and would overwrite it when read back; rename the attribute before serializing.`,
    );
  }

  return `**${key}:** ${value}`;
}

function optionalLine(name: string, value: string | undefined): string[] {
  return value ? [`**${name}:** ${oneLine(value)}`] : [];
}

function headingGroup(task: Task): string {
  return [
    `**Priority:** ${task.priority}`,
    ...(task.tags.length > 0 ? [`**Tags:** ${task.tags.map(oneLine).join(', ')}`] : []),
    ...optionalLine('Epic', task.epic),
    ...optionalLine('Assignee', task.assignee),
  ].join(GROUP_JOIN);
}

function descriptionLines(task: Task, keepsRunHistory: boolean): string[] {
  if (!task.description.trim()) return [];
  const description = bodyOrThrow('description', task.description, keepsRunHistory);
  if (task.plan?.trim() && containsPlanHeading(description)) {
    throw new Error(
      'Task description contains a "### Plan" heading, but the task already has a plan; put the text into the plan, or rename the heading before serializing.',
    );
  }
  return ['', description];
}

function planLines(task: Task, keepsRunHistory: boolean): string[] {
  if (!task.plan?.trim()) return [];
  return ['', '### Plan', '', bodyOrThrow('plan', task.plan, keepsRunHistory)];
}

function runSectionLines(task: Task, keepsRunHistory: boolean): string[] {
  const runs = runLinesOrThrow(task.runs, keepsRunHistory);
  return runs.length > 0 ? ['', '### Runs', '', ...runs.map((run) => `- ${run}`)] : [];
}

export function serializeTask(task: Task): string {
  const schedule = [
    ...optionalLine('Repeats', task.repeats?.trim()),
    ...optionalLine('Last run', task.lastRun?.trim()),
  ];
  const keepsRunHistory = schedule.length > 0;
  return [
    `## ${oneLine(task.id)}: ${oneLine(task.title)}`,
    headingGroup(task),
    ...optionalLine('Updated', task.updatedAt),
    ...optionalLine('Waiting until', task.waitingUntil),
    ...schedule,
    ...Object.entries(task.attributes ?? {}).map(([key, value]) =>
      attributeLineOrThrow(key, value),
    ),
    ...descriptionLines(task, keepsRunHistory),
    ...planLines(task, keepsRunHistory),
    ...runSectionLines(task, keepsRunHistory),
  ].join('\n');
}

export function serializeStateFile(stateName: string, tasks: Task[]): string {
  const lines: string[] = [`# ${stateName}`, ''];
  if (tasks.length === 0) return lines.join('\n');

  for (const task of tasks) {
    lines.push(serializeTask(task), '', '---', '');
  }
  return lines.join('\n');
}

function lineEndingOf(content: string): '\r\n' | '\n' {
  return content.includes('\r\n') ? '\r\n' : '\n';
}

function freshSection(task: Task, lineEnding: string): string {
  const body = serializeTask(task).replace(/\n/g, lineEnding);
  return `${body}${lineEnding}${lineEnding}---${lineEnding}`;
}

function afterBlankLine(content: string, lineEnding: string): string {
  if (content.length === 0 || content.endsWith(lineEnding + lineEnding)) return content;
  return content.endsWith(lineEnding) ? content + lineEnding : content + lineEnding + lineEnding;
}

function sameLines(a: string[] = [], b: string[] = []): boolean {
  return a.length === b.length && a.every((line, index) => line === b[index]);
}

function sameAttributes(a: Record<string, string> = {}, b: Record<string, string> = {}): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

const IS_SAME_FIELD: Record<keyof Task, (a: Task, b: Task) => boolean> = {
  id: (a, b) => a.id === b.id,
  title: (a, b) => a.title === b.title,
  description: (a, b) => a.description === b.description,
  priority: (a, b) => a.priority === b.priority,
  epic: (a, b) => a.epic === b.epic,
  assignee: (a, b) => a.assignee === b.assignee,
  updatedAt: (a, b) => a.updatedAt === b.updatedAt,
  waitingUntil: (a, b) => a.waitingUntil === b.waitingUntil,
  repeats: (a, b) => a.repeats === b.repeats,
  lastRun: (a, b) => a.lastRun === b.lastRun,
  plan: (a, b) => (a.plan ?? '') === (b.plan ?? ''),
  tags: (a, b) => sameLines(a.tags, b.tags),
  runs: (a, b) => sameLines(a.runs, b.runs),
  attributes: (a, b) => sameAttributes(a.attributes, b.attributes),
};

export function sameTask(a: Task, b: Task): boolean {
  return Object.values(IS_SAME_FIELD).every((isSame) => isSame(a, b));
}

interface OriginalSection {
  raw: string;
  task: Task;
  leading: string;
}

function originalSections(
  segments: BoardSegment[],
  firstTaskAt: number,
): Map<string, OriginalSection> {
  const originals = new Map<string, OriginalSection>();
  for (let i = firstTaskAt; i < segments.length; i++) {
    const segment = segments[i];
    if (segment?.kind !== 'task') continue;
    const before = segments[i - 1];
    const leading = i > firstTaskAt && before?.kind === 'text' ? before.raw : '';
    if (!originals.has(segment.task.id)) {
      originals.set(segment.task.id, { raw: segment.raw, task: segment.task, leading });
    }
  }
  return originals;
}

export function serializeBoard(segments: BoardSegment[], tasks: Task[]): string {
  const whole = segments.map((segment) => segment.raw).join('');
  const lineEnding = lineEndingOf(whole);
  const taskIndexes = segments.flatMap((segment, i) => (segment.kind === 'task' ? [i] : []));
  const firstTaskAt = taskIndexes[0];
  const lastTaskAt = taskIndexes[taskIndexes.length - 1];

  if (firstTaskAt === undefined || lastTaskAt === undefined) {
    return tasks.reduce(
      (acc, task) => afterBlankLine(acc, lineEnding) + freshSection(task, lineEnding),
      whole,
    );
  }

  const join = (from: number, to: number) =>
    segments
      .slice(from, to)
      .map((segment) => segment.raw)
      .join('');
  const originals = originalSections(segments, firstTaskAt);

  let out = join(0, firstTaskAt);
  for (const task of tasks) {
    const original = originals.get(task.id);
    if (!original) {
      out = afterBlankLine(out, lineEnding) + freshSection(task, lineEnding);
      continue;
    }
    out += original.leading;
    out += sameTask(original.task, task) ? original.raw : freshSection(task, lineEnding);
  }
  return out + join(lastTaskAt + 1, segments.length);
}
