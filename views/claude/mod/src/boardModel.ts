import type { StateViewData } from '../../../../src/core/model/messages.js';
import type { McpToolResult } from './modApi.js';
import {
  COMPLETED_STATE_NAMES,
  STATE_NAMES,
  placementRefusal,
  takesNewTasks,
} from '../../../../src/core/model/state.js';

export const IN_PROGRESS_STATE = STATE_NAMES.inProgress;
export const NEXT_STATE = STATE_NAMES.next;
export const BACKLOG_STATE = STATE_NAMES.backlog;
export const COMPLETED_STATES = COMPLETED_STATE_NAMES;
export const BOARD_FILE_PATTERN = /^(.+\.md|config\.json)$/;
export const MISSING_BOARD_TEXT = 'No .tasks/ board in this folder or above it.';

const DEFAULT_TAB_ORDER = [IN_PROGRESS_STATE, NEXT_STATE, BACKLOG_STATE];
const TASKPLANNER_WRITE_TOOL = /__taskplanner_(create|move|update|record_run)$/;
const TASK_ID_IN_TEXT = /\b([A-Z][A-Z0-9]*-\d+)\b/;
export const PRIORITIES: readonly string[] = ['P0', 'P1', 'P2', 'P3', 'P4'];
export const DEFAULT_NEW_PRIORITY = 'P2';
const OWN_PLUGIN_ID = /^taskplanner(@[^@\s]+)?$/;
const FILE_EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const TASKS_DIR_SEGMENT = /(^|[\\/])\.tasks[\\/]/;
const PERMISSION_REFUSAL = /refused|permission|classifier|haven't granted/i;

export interface BoardSnapshot {
  states: StateViewData[];
  workspaceRoot: string | null;
  dueCounts: Readonly<Record<string, number>>;
}

export interface TaskDetail {
  id: string;
  title: string;
  state: string;
  priority: string;
  tags: string[];
  repeats?: string;
  text: string;
  body: string;
}

export interface ErrorSummary {
  title: string;
  detail: string;
}

export interface TaskDraft {
  title: string;
  priority: string;
  state: string;
}

export interface BoardFileStat {
  name: string;
  size: number;
  mtimeMs: number;
}

export function resultText(result: McpToolResult): string {
  return result.content
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
    .trim();
}

export function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function taskBody(task: Record<string, unknown>): string {
  const sections: string[] = [];
  const description = stringField(task, 'description');
  if (description) sections.push(description);
  const plan = stringField(task, 'plan');
  if (plan) sections.push(`### Plan\n\n${plan}`);
  const runs = Array.isArray(task['runs'])
    ? task['runs'].filter((run): run is string => typeof run === 'string')
    : [];
  if (runs.length > 0) sections.push(`### Runs\n\n${runs.map((run) => `- ${run}`).join('\n')}`);
  return sections.join('\n\n');
}

export function taskMarkdown(task: Record<string, unknown>): string {
  const meta = [
    `**Priority:** ${stringField(task, 'priority')}`,
    `**State:** ${stringField(task, 'state')}`,
  ];
  const tags = Array.isArray(task['tags'])
    ? task['tags'].filter((tag): tag is string => typeof tag === 'string')
    : [];
  if (tags.length > 0) meta.push(`**Tags:** ${tags.join(', ')}`);
  for (const [key, label] of [
    ['epic', 'Epic'],
    ['assignee', 'Assignee'],
    ['waitingUntil', 'Waiting until'],
    ['repeats', 'Repeats (UTC)'],
    ['lastRun', 'Last run'],
    ['updatedAt', 'Updated'],
  ] as const) {
    const value = stringField(task, key);
    if (value) meta.push(`**${label}:** ${value}`);
  }
  const sections = [
    `## ${stringField(task, 'id')}: ${stringField(task, 'title')}`,
    meta.join(' · '),
  ];
  const body = taskBody(task);
  if (body) sections.push(body);
  return sections.join('\n\n');
}

export function boardDigestText(board: BoardSnapshot): string {
  const counts = board.states.map((state) => `${state.name} ${state.totalCount}`).join(' · ');
  const lines = [counts];
  for (const name of [IN_PROGRESS_STATE, NEXT_STATE]) {
    for (const task of stateNamed(board, name)?.tasks ?? []) {
      lines.push(`- ${name}: ${task.id} ${task.priority} ${task.title}`);
    }
  }
  return lines.join('\n');
}

export function stateNamed(board: BoardSnapshot, name: string | null): StateViewData | undefined {
  return board.states.find((state) => state.name === name);
}

export function pickTab(board: BoardSnapshot, current: string | null): string | null {
  if (current && stateNamed(board, current)) return current;
  const withTasks = DEFAULT_TAB_ORDER.find(
    (name) => (stateNamed(board, name)?.totalCount ?? 0) > 0,
  );
  if (withTasks) return withTasks;
  const present = DEFAULT_TAB_ORDER.find((name) => stateNamed(board, name));
  return present ?? board.states[0]?.name ?? null;
}

export function isCompletedState(name: string | null): boolean {
  return name !== null && COMPLETED_STATES.includes(name);
}

export type OpenTask = Pick<TaskDetail, 'state' | 'repeats'>;

export function moveTargets(board: BoardSnapshot, task: OpenTask): string[] {
  return board.states
    .map((state) => state.name)
    .filter((name) => name !== task.state && !placementRefusal(task, name));
}

function stateKeyPart(board: BoardSnapshot, name: string): string {
  const part = slug(name);
  const sharesSlug = board.states.filter((state) => slug(state.name) === part).length > 1;
  if (part && !sharesSlug) return part;
  return `${part}_${board.states.findIndex((state) => state.name === name)}`;
}

export function moveKey(board: BoardSnapshot, target: string): string {
  return `move-${stateKeyPart(board, target)}`;
}

export const NEW_TITLE_KEY = 'new-title';
export const NEW_PRIORITY_KEY = 'new-priority';
export const NEW_STATE_KEY = 'new-state';

export function tabKey(board: BoardSnapshot, state: string): string {
  return `tab-${stateKeyPart(board, state)}`;
}

export function taskKey(id: string): string {
  return `task-${id}`;
}

export type PressAction =
  | { kind: 'tab'; state: string }
  | { kind: 'open'; id: string; state: string }
  | { kind: 'move'; target: string }
  | { kind: 'showAll' }
  | { kind: 'back' }
  | { kind: 'start' }
  | { kind: 'edit' }
  | { kind: 'refresh' }
  | { kind: 'newTask' }
  | { kind: 'cancelNew' }
  | { kind: 'create' }
  | { kind: 'setUp' }
  | { kind: 'openPane' }
  | { kind: 'startFocus' }
  | { kind: 'askDismiss' }
  | { kind: 'confirmDismiss' }
  | { kind: 'cancelDismiss' };

const FIXED_PRESSES: ReadonlyMap<string, PressAction> = new Map<string, PressAction>([
  ['show-all', { kind: 'showAll' }],
  ['back', { kind: 'back' }],
  ['start', { kind: 'start' }],
  ['edit', { kind: 'edit' }],
  ['refresh', { kind: 'refresh' }],
  ['retry', { kind: 'refresh' }],
  ['new-task', { kind: 'newTask' }],
  ['cancel-new', { kind: 'cancelNew' }],
  ['create-task', { kind: 'create' }],
  ['set-up', { kind: 'setUp' }],
  ['taskplanner-set-up', { kind: 'setUp' }],
  ['taskplanner-board', { kind: 'openPane' }],
  ['taskplanner-start', { kind: 'startFocus' }],
  ['taskplanner-set-up-dismiss', { kind: 'askDismiss' }],
  ['taskplanner-set-up-hide', { kind: 'confirmDismiss' }],
  ['taskplanner-set-up-keep', { kind: 'cancelDismiss' }],
]);

export function pressAction(
  key: string,
  board: BoardSnapshot | null,
  openTask: OpenTask | null,
): PressAction | null {
  const fixed = FIXED_PRESSES.get(key);
  if (fixed) return fixed;
  if (!board) return null;
  const tab = board.states.find((state) => tabKey(board, state.name) === key);
  if (tab) return { kind: 'tab', state: tab.name };
  const holder = board.states.find((state) => state.tasks.some((task) => taskKey(task.id) === key));
  if (holder) return { kind: 'open', id: key.slice(taskKey('').length), state: holder.name };
  const target = openTask ? moveTargetForKey(board, openTask, key) : null;
  return target ? { kind: 'move', target } : null;
}

export function moveTargetForKey(board: BoardSnapshot, task: OpenTask, key: string): string | null {
  return moveTargets(board, task).find((target) => moveKey(board, target) === key) ?? null;
}

export function shouldRefreshAfterTool(tool: string, input: Record<string, unknown>): boolean {
  if (TASKPLANNER_WRITE_TOOL.test(tool)) return true;
  if (!FILE_EDIT_TOOLS.has(tool)) return false;
  const target = input['file_path'] ?? input['notebook_path'];
  return typeof target === 'string' && TASKS_DIR_SEGMENT.test(target);
}

export const TEXT_SCALE_VERSION: readonly number[] = [2, 1, 299];

export function supportsTextScale(version: string): boolean {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) return false;
  const parts = match.slice(1).map(Number);
  for (const [index, wanted] of TEXT_SCALE_VERSION.entries()) {
    const part = parts[index] ?? 0;
    if (part !== wanted) return part > wanted;
  }
  return true;
}

export function isOwnPlugin(name: string): boolean {
  return OWN_PLUGIN_ID.test(name);
}

export function ancestorDirs(start: string): string[] {
  const dirs: string[] = [];
  let current = start.replace(/[\\/]+$/, '') || start;
  for (;;) {
    dirs.push(current);
    const cut = current.search(/[\\/][^\\/]*$/);
    if (cut < 0) break;
    const parent = current.slice(0, cut === 0 ? 1 : cut);
    if (parent === current) break;
    current = parent;
  }
  return dirs;
}

export function describeError(message: string): ErrorSummary {
  if (PERMISSION_REFUSAL.test(message)) {
    return {
      title: 'Claude Code did not allow the change.',
      detail: `Allow the TaskPlanner move and create tools for this project, then try again. ${message}`,
    };
  }
  return { title: 'Something went wrong with the board.', detail: message };
}

export function newTaskStates(board: BoardSnapshot | null): string[] {
  return (board?.states.map((state) => state.name) ?? []).filter(takesNewTasks);
}

export function startDraft(board: BoardSnapshot | null): TaskDraft {
  const states = newTaskStates(board);
  const state = states.includes(BACKLOG_STATE) ? BACKLOG_STATE : (states[0] ?? BACKLOG_STATE);
  return { title: '', priority: DEFAULT_NEW_PRIORITY, state };
}

function taskIdIn(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  if (!('task' in value)) return null;
  const task = value.task;
  if (!task || typeof task !== 'object' || !('id' in task)) return null;
  return typeof task.id === 'string' ? task.id : null;
}

export function createdTaskId(result: McpToolResult): string | null {
  const structuredId = taskIdIn(result.structuredContent);
  if (structuredId) return structuredId;
  const text = resultText(result);
  try {
    const parsedId = taskIdIn(JSON.parse(text));
    if (parsedId) return parsedId;
  } catch {
    return TASK_ID_IN_TEXT.exec(text)?.[1] ?? null;
  }
  return TASK_ID_IN_TEXT.exec(text)?.[1] ?? null;
}

export function editPrompt(task: TaskDetail): string {
  return `Update ${task.id} (${task.title}): `;
}

export function boardSignature(files: readonly BoardFileStat[]): string {
  return [...files]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((file) => `${file.name}:${file.size}:${file.mtimeMs}`)
    .join('|');
}

export function joinPath(root: string, ...parts: string[]): string {
  return [root.replace(/[\\/]+$/, ''), ...parts].join('/');
}

export const SETUP_PROMPT =
  'Set up TaskPlanner in this repository with the initialize-taskplanner skill.';

export function setUpDismissedKey(folder: string): string {
  return `setupDismissed:${folder}`;
}

export const SETUP_BAND_TOOL = {
  name: 'setup_band',
  description:
    'Show or hide the TaskPlanner "no board here" setup band above the prompt in the current folder. ' +
    'Use when the user asks to hide, dismiss, bring back or show the TaskPlanner setup band, banner or hint. ' +
    'Hiding lasts across sessions in this folder; showing undoes it.',
  inputSchema: {
    type: 'object',
    properties: {
      show: {
        type: 'boolean',
        description: 'true shows the band again in this folder, false hides it for good',
      },
    },
    required: ['show'],
    additionalProperties: false,
  },
};

export function setUpBandToolText(show: boolean, folder: string, hasBoard: boolean): string {
  const done = show
    ? `The TaskPlanner setup band shows again in ${folder}.`
    : `The TaskPlanner setup band is hidden in ${folder} for good; ask to show it again any time.`;
  return hasBoard
    ? `${done} This folder already has a board, so the band shows tasks instead of setup.`
    : done;
}

export function startPrompt(task: TaskDetail): string {
  if (task.repeats) {
    return `Run recurring task ${task.id} (${task.title}) now, then record the result with taskplanner_record_run. Do not move it to Done.`;
  }
  const verb = task.state === IN_PROGRESS_STATE ? 'Continue' : 'Work on';
  return `${verb} ${task.id} (${task.title}) following the TaskPlanner workflow.`;
}

export function boardDueCount(board: BoardSnapshot): number {
  return Object.values(board.dueCounts).reduce((total, count) => total + count, 0);
}

export function truncate(text: string, width: number): string {
  if (width <= 1) return text.slice(0, Math.max(0, width));
  return text.length <= width ? text : `${text.slice(0, width - 1)}…`;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
