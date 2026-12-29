import * as vscode from 'vscode';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { AiTool } from '../config/extensionConfig.js';
import { getClaudeCliCommand } from '../config/extensionConfig.js';
import { copyToClipboard } from './clipboard.js';
import { buildCodexDeepLink } from './codexDeepLink.js';
import type { PromptRequest } from './promptRequest.js';
import { openChat, sendToCursor } from './sendToCursor.js';

const SEND_TO: Record<Exclude<AiTool, 'auto'>, (request: PromptRequest) => Promise<void>> = {
  cursor: sendToCursor,
  'codex-app': sendToCodexApp,
  'claude-code': sendToClaudeCode,
  'vscode-chat': sendToVsCodeChat,
  'claude-cli': sendToClaudeCli,
  clipboard: ({ prompt }) => copyToClipboard(prompt),
};

export async function sendPrompt(
  tool: Exclude<AiTool, 'auto'>,
  request: PromptRequest,
): Promise<void> {
  await SEND_TO[tool](request);
}

async function sendToCodexApp({
  prompt,
  isPlanFirst,
  workspacePath,
}: PromptRequest): Promise<void> {
  if (!workspacePath) {
    await copyToClipboard(prompt, 'No workspace folder is open for Codex.');
    return;
  }
  const link = buildCodexDeepLink(prompt, workspacePath, { planMode: isPlanFirst });
  if (!(await isOpened(link))) {
    await copyToClipboard(prompt, 'Codex could not be opened.');
    return;
  }
  void vscode.window.showInformationMessage(
    'Task opened in Codex with the prompt prefilled — review and submit it there.',
  );
}

async function isOpened(link: string): Promise<boolean> {
  try {
    return await vscode.env.openExternal(vscode.Uri.parse(link));
  } catch {
    return false;
  }
}

async function sendToClaudeCode({ prompt }: PromptRequest): Promise<void> {
  const link = `vscode://anthropic.claude-code/open?prompt=${encodeURIComponent(prompt)}`;
  await vscode.env.openExternal(vscode.Uri.parse(link));
  void vscode.window.showInformationMessage(
    'Prompt pre-filled in Claude Code — press Enter to submit.',
  );
}

async function sendToVsCodeChat({ prompt }: PromptRequest): Promise<void> {
  try {
    await openChat(prompt);
    void vscode.window.showInformationMessage('Prompt opened in VS Code Chat — review and submit.');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    void vscode.window.showWarningMessage(
      `VS Code Chat could not be opened (${reason}). Prompt copied to clipboard.`,
    );
    await copyToClipboard(prompt);
  }
}

async function sendToClaudeCli({ prompt }: PromptRequest): Promise<void> {
  const filePath = path.join(os.tmpdir(), `taskplanner-ai-prompt-${Date.now()}.txt`);
  try {
    await fs.promises.writeFile(filePath, prompt, 'utf8');
  } catch {
    await copyToClipboard(prompt, 'Could not write temp file for Claude CLI.');
    return;
  }
  try {
    const terminal = vscode.window.createTerminal({ name: 'TaskPlanner Claude' });
    terminal.show();
    terminal.sendText(claudeCliLine(filePath), true);
    void vscode.window.showInformationMessage('Started Claude CLI in terminal — check the panel.');
  } catch {
    await copyToClipboard(prompt, 'Claude CLI terminal could not be started.');
  }
}

function claudeCliLine(filePath: string): string {
  const template = getClaudeCliCommand();
  return template.includes('{{file}}')
    ? template.replace(/\{\{file\}\}/g, filePath)
    : `${template} ${JSON.stringify(filePath)}`;
}
