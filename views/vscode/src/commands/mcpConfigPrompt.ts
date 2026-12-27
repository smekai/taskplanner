import * as vscode from 'vscode';
import { ConfigManager } from '../../../../src/core/config/configManager.js';
import {
  type McpConfigWriteResult,
  writeCodexMcpConfig,
  writeMcpServerConfig,
} from '../project/projectSync.js';
import { CODEX_CONFIG_FILE, MCP_CONFIG_FILE } from '../ai/aiInstructions.js';

const PROMPT =
  'Add TaskPlanner to this repository’s MCP config? Agents in hosts that read ' +
  `${MCP_CONFIG_FILE} (Claude Code and others) can then use the TaskPlanner tools instead of ` +
  'editing the task markdown by hand.';

const REFUSED_REASONS = {
  [MCP_CONFIG_FILE]:
    'could not be parsed, so it was left untouched. Fix or remove it and try again.',
  [CODEX_CONFIG_FILE]:
    'is not valid TOML, or defines MCP servers in a form that cannot be extended, so it was left ' +
    'untouched. Fix it, or add the taskplanner server there by hand.',
};

function report(fileName: keyof typeof REFUSED_REASONS, result: McpConfigWriteResult): boolean {
  if (result === 'refused') {
    vscode.window.showWarningMessage(`${fileName} ${REFUSED_REASONS[fileName]}`);
    return false;
  }
  const message =
    result === 'written'
      ? `Added the taskplanner server to ${fileName}.`
      : `${fileName} already had the taskplanner server.`;
  vscode.window.showInformationMessage(message);
  return true;
}

export function writeMcpConfigNow(workspaceRoot: string, configManager: ConfigManager): boolean {
  const ok = report(MCP_CONFIG_FILE, writeMcpServerConfig(workspaceRoot));
  if (ok) {
    configManager.update({ mcpConfig: 'written' });
    configManager.save();
  }
  return ok;
}

export function writeCodexConfigNow(workspaceRoot: string): void {
  report(CODEX_CONFIG_FILE, writeCodexMcpConfig(workspaceRoot));
}

export async function promptForMcpConfig(
  workspaceRoot: string,
  configManager: ConfigManager,
): Promise<void> {
  if (configManager.get().mcpConfig !== undefined) return;

  const choice = await vscode.window.showInformationMessage(PROMPT, 'Add it', 'Not now');
  if (choice !== 'Add it') {
    configManager.update({ mcpConfig: 'declined' });
    configManager.save();
    return;
  }

  writeMcpConfigNow(workspaceRoot, configManager);
}
