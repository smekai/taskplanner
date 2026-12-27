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
import { ConfigManager } from '../../../../src/core/config/configManager.js';

export type VersionSyncStatus =
  | 'installed-newer'
  | 'equal'
  | 'installed-older'
  | 'legacy'
  | 'invalid-installed';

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

  const installedParts = installedVersion.split('.').map(Number);
  const storedParts = storedVersion.split('.').map(Number);
  for (const [index, installed] of installedParts.entries()) {
    const stored = storedParts[index] ?? 0;
    if (installed > stored) {
      return { status: 'installed-newer', installedVersion, storedVersion };
    }
    if (installed < stored) {
      return { status: 'installed-older', installedVersion, storedVersion };
    }
  }
  return { status: 'equal', installedVersion, storedVersion };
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
  if (
    comparison.status === 'installed-older' ||
    (comparison.status === 'equal' && !options.force)
  ) {
    return { ...comparison, synchronized: false, updatedFiles: [] };
  }

  const config = configManager.get();
  const updatedFiles: string[] = [];

  if (options.syncInstructions !== false) {
    const instructions = generateAiInstructions(config);
    const managedFiles = [
      ['AGENTS.md', instructions.agentsMd],
      ['CLAUDE.md', instructions.claudeMd],
      ['.cursorrules', instructions.cursorRules],
    ] as const;

    for (const [relativePath, section] of managedFiles) {
      const filePath = path.join(workspaceRoot, relativePath);
      const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
      const updated = upsertMarkedSection(existing, section);
      if (updated !== existing) fs.writeFileSync(filePath, updated, 'utf-8');
      updatedFiles.push(relativePath);
    }
  }

  const readmePath = path.join(workspaceRoot, 'README.md');
  if (config.readmeAttribution && fs.existsSync(readmePath)) {
    const existing = fs.readFileSync(readmePath, 'utf-8');
    const updated = upsertReadmeAttribution(existing);
    if (updated !== existing) fs.writeFileSync(readmePath, updated, 'utf-8');
    updatedFiles.push('README.md');
  }

  const previousVersion = config.taskplannerVersion;
  configManager.update({ taskplannerVersion: comparison.installedVersion });
  try {
    configManager.save();
  } catch (error) {
    configManager.update({ taskplannerVersion: previousVersion });
    throw error;
  }

  return { ...comparison, synchronized: true, updatedFiles };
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
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
  const updated = addServer(existing);
  if (updated === null) return 'refused';
  if (updated === existing) return 'unchanged';
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, updated, 'utf-8');
  return 'written';
}
