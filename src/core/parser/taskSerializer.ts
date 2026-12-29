import type { Task } from '../model/task.js';
import type { BoardSegment } from '../model/parseResult.js';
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
    ...(task.plan?.trim()
      ? ['', '### Plan', '', bodyOrThrow('plan', task.plan, keepsRunHistory)]
      : []),
    ...(runLinesOrThrow(task.runs, keepsRunHistory).length > 0
      ? [
          '',
          '### Runs',
          '',
          ...runLinesOrThrow(task.runs, keepsRunHistory).map((run) => `- ${run}`),
        ]
      : []),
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
  tags: (a, b) =>
    a.tags.length === b.tags.length && a.tags.every((line, index) => line === b.tags[index]),
  runs: (a, b) => {
    const left = a.runs ?? [];
    const right = b.runs ?? [];
    return left.length === right.length && left.every((line, index) => line === right[index]);
  },
  attributes: (a, b) => {
    const left = a.attributes ?? {};
    const right = b.attributes ?? {};
    const keys = Object.keys(left);
    return (
      keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key])
    );
  },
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

function appendSection(out: string, task: Task, lineEnding: string): string {
  let next = out;
  if (next.length > 0 && !next.endsWith(lineEnding + lineEnding)) {
    next += next.endsWith(lineEnding) ? lineEnding : lineEnding + lineEnding;
  }
  const body = serializeTask(task).replace(/\n/g, lineEnding);
  return `${next}${body}${lineEnding}${lineEnding}---${lineEnding}`;
}

export function serializeBoard(segments: BoardSegment[], tasks: Task[]): string {
  const whole = segments.map((segment) => segment.raw).join('');
  const lineEnding = whole.includes('\r\n') ? '\r\n' : '\n';
  const taskIndexes = segments.flatMap((segment, i) => (segment.kind === 'task' ? [i] : []));
  const firstTaskAt = taskIndexes[0];
  const lastTaskAt = taskIndexes[taskIndexes.length - 1];

  if (firstTaskAt === undefined || lastTaskAt === undefined) {
    let out = whole;
    for (const task of tasks) out = appendSection(out, task, lineEnding);
    return out;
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
      out = appendSection(out, task, lineEnding);
      continue;
    }
    out += original.leading;
    if (sameTask(original.task, task)) out += original.raw;
    else {
      const body = serializeTask(task).replace(/\n/g, lineEnding);
      out += `${body}${lineEnding}${lineEnding}---${lineEnding}`;
    }
  }
  return out + join(lastTaskAt + 1, segments.length);
}
