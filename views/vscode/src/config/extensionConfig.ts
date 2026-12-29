import * as vscode from 'vscode';
import type { TaskListSortBy } from '../../../../src/core/filter/taskFilter.js';
import type { GroupBy } from '../../../../src/core/model/messages.js';
import { GROUP_BY_VALUES } from '../../../../src/core/model/messages.js';

export { GROUP_BY_VALUES } from '../../../../src/core/model/messages.js';
export type { GroupBy } from '../../../../src/core/model/messages.js';

export type AiTool =
  'auto' | 'cursor' | 'codex-app' | 'claude-code' | 'vscode-chat' | 'claude-cli' | 'clipboard';

const SECTION = 'taskplanner';

function cfg(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration(SECTION);
}

export function getTaskDirectory(): string {
  return cfg().get<string>('taskDirectory', '.tasks');
}

export function getAutoInitAiFiles(): boolean {
  return cfg().get<boolean>('autoInitAiFiles', true);
}

export function getAiTool(): AiTool {
  return cfg().get<AiTool>('aiTool', 'auto');
}

export async function setAiTool(value: AiTool): Promise<void> {
  await cfg().update('aiTool', value, vscode.ConfigurationTarget.Global);
}

export function getClaudeCliCommand(): string {
  return cfg().get<string>('claudeCliCommand', 'claude {{file}}');
}

export function getCursorPlanAndSubmitAfterOpen(): boolean {
  return cfg().get<boolean>('cursorPlanAndSubmitAfterOpen', true);
}

export const SORT_LABELS: Record<TaskListSortBy, string> = {
  priority: 'Priority',
  name: 'Name',
  id: 'ID',
  file: 'File order',
};

export function getSortBy(): TaskListSortBy {
  const value = cfg().get<string>('sortBy', 'priority');
  return Object.hasOwn(SORT_LABELS, value) ? (value as TaskListSortBy) : 'priority';
}

export async function setSortBy(
  value: TaskListSortBy,
  target: vscode.ConfigurationTarget = vscode.ConfigurationTarget.Workspace,
): Promise<void> {
  await cfg().update('sortBy', value, target);
}

export function getGroupBy(): GroupBy {
  const value = cfg().get<string>('groupBy', 'status');
  return (GROUP_BY_VALUES as readonly string[]).includes(value) ? (value as GroupBy) : 'status';
}

export async function setGroupBy(
  value: GroupBy,
  target: vscode.ConfigurationTarget = vscode.ConfigurationTarget.Workspace,
): Promise<void> {
  await cfg().update('groupBy', value, target);
}
