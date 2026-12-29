import * as fs from 'fs';
import * as path from 'path';
import {
  generateAiInstructions,
  upsertMarkedSection,
  upsertReadmeAttribution,
  upsertMcpServerConfig,
  MCP_CONFIG_FILE,
  CODEX_CONFIG_FILE,
  addCodexMcpServer,
} from '../ai/aiInstructions.js';
import { TaskPlannerConfig } from '../../../../src/core/model/config.js';
import { ConfigManager } from '../../../../src/core/config/configManager.js';

export type VersionSyncStatus =
  'installed-newer' | 'equal' | 'installed-older' | 'legacy' | 'invalid-installed';

export interface VersionSyncComparison {
  status: VersionSyncStatus;
  installedVersion?: string;
  storedVersion?: string;
}

export interface ProjectSyncOptions {
  force?: boolean;
  syncInstructions?: boolean;
}

export interface ProjectSyncResult extends VersionSyncComparison {
  synchronized: boolean;
  updatedFiles: string[];
}

export function normalizeTaskPlannerVersion(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d+)\.(\d+)\.(\d+)(?:\+[0-9A-Za-z.-]+)?$/.exec(value.trim());
  if (!match) return undefined;
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`;
}

export function compareTaskPlannerVersions(
  installedValue: unknown,
  storedValue: unknown,
): VersionSyncComparison {
  const installedVersion = normalizeTaskPlannerVersion(installedValue);
  if (!installedVersion) return { status: 'invalid-installed' };

  const storedVersion = normalizeTaskPlannerVersion(storedValue);
  if (!storedVersion) return { status: 'legacy', installedVersion };

  const order = compareVersions(installedVersion, storedVersion);
  return { status: STATUS_OF_ORDER[order], installedVersion, storedVersion };
}

type Order = -1 | 0 | 1;

const STATUS_OF_ORDER: Record<Order, VersionSyncStatus> = {
  [-1]: 'installed-older',
  0: 'equal',
  1: 'installed-newer',
};

function compareVersions(a: string, b: string): Order {
  const other = b.split('.').map(Number);
  const difference = a
    .split('.')
    .map((part, index) => Number(part) - (other[index] ?? 0))
    .find((part) => part !== 0);
  return Math.sign(difference ?? 0) as Order;
}

export function synchronizeTaskPlannerProject(
  workspaceRoot: string,
  configManager: ConfigManager,
  installedValue: unknown,
  options: ProjectSyncOptions = {},
): ProjectSyncResult {
  const comparison = compareTaskPlannerVersions(
    installedValue,
    configManager.get().taskplannerVersion,
  );
  if (comparison.status === 'invalid-installed') {
    throw new Error(`Invalid installed TaskPlanner version: ${String(installedValue)}`);
  }
  if (isUpToDate(comparison.status, options)) {
    return { ...comparison, synchronized: false, updatedFiles: [] };
  }

  const config = configManager.get();
  const updatedFiles = [
    ...(options.syncInstructions === false ? [] : syncInstructionFiles(workspaceRoot, config)),
    ...(config.readmeAttribution ? syncReadme(workspaceRoot) : []),
  ];
  configManager.change({ taskplannerVersion: comparison.installedVersion });
  return { ...comparison, synchronized: true, updatedFiles };
}

function isUpToDate(status: VersionSyncStatus, { force }: ProjectSyncOptions): boolean {
  return status === 'installed-older' || (status === 'equal' && !force);
}

function readOrEmpty(filePath: string): string {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
}

function rewrite(filePath: string, update: (existing: string) => string): void {
  const existing = readOrEmpty(filePath);
  const updated = update(existing);
  if (updated !== existing) fs.writeFileSync(filePath, updated, 'utf-8');
}

function syncInstructionFiles(workspaceRoot: string, config: TaskPlannerConfig): string[] {
  const { agentsMd, claudeMd, cursorRules } = generateAiInstructions(config);
  const sections = { 'AGENTS.md': agentsMd, 'CLAUDE.md': claudeMd, '.cursorrules': cursorRules };
  for (const [fileName, section] of Object.entries(sections)) {
    rewrite(path.join(workspaceRoot, fileName), (existing) =>
      upsertMarkedSection(existing, section),
    );
  }
  return Object.keys(sections);
}

function syncReadme(workspaceRoot: string): string[] {
  const readmePath = path.join(workspaceRoot, 'README.md');
  if (!fs.existsSync(readmePath)) return [];
  rewrite(readmePath, upsertReadmeAttribution);
  return ['README.md'];
}

export type McpConfigWriteResult = 'written' | 'unchanged' | 'refused';

export function writeMcpServerConfig(workspaceRoot: string): McpConfigWriteResult {
  return writeConfig(path.join(workspaceRoot, MCP_CONFIG_FILE), upsertMcpServerConfig);
}

export function writeCodexMcpConfig(workspaceRoot: string): McpConfigWriteResult {
  return writeConfig(path.join(workspaceRoot, CODEX_CONFIG_FILE), addCodexMcpServer);
}

function writeConfig(
  filePath: string,
  addServer: (existingContent: string) => string | null,
): McpConfigWriteResult {
  const existing = readOrEmpty(filePath);
  const updated = addServer(existing);
  if (updated === null) return 'refused';
  if (updated === existing) return 'unchanged';
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, updated, 'utf-8');
  return 'written';
}
