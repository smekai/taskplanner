import * as vscode from 'vscode';
import { getCursorPlanAndSubmitAfterOpen } from '../config/extensionConfig.js';
import { copyToClipboard } from './clipboard.js';
import { shouldAutomateCursorPlanMode } from './planMode.js';
import type { PromptRequest } from './promptRequest.js';

const CHAT_OPEN_COMMAND = 'workbench.action.chat.open';
const PLAN_COMMANDS = ['composerMode.plan', 'cursor.composer.plan'];
const SUBMIT_COMMANDS = ['workbench.action.chat.acceptInput', 'chat.action.acceptInput'];

let log: vscode.OutputChannel | undefined;

export async function openChat(prompt: string): Promise<void> {
  await vscode.commands.executeCommand(CHAT_OPEN_COMMAND, { query: prompt, isPartialQuery: false });
}

export async function sendToCursor(request: PromptRequest): Promise<void> {
  const { prompt, isPlanFirst } = request;
  const isAutomated = shouldAutomateCursorPlanMode(isPlanFirst, getCursorPlanAndSubmitAfterOpen());
  if (await isSentToChat(request)) {
    if (isAutomated) await planAndSubmitAfter(200);
    void vscode.window.showInformationMessage('Prompt sent to Cursor chat — review if needed.');
    return;
  }
  if (await isPastedIntoAgentChat(prompt, isAutomated)) return;
  await copyToClipboard(prompt, 'Cursor chat commands not available.');
}

async function isSentToChat({ context, prompt }: PromptRequest): Promise<boolean> {
  try {
    await openChat(prompt);
    return true;
  } catch (error) {
    logChatFailure(context, error instanceof Error ? error.message : String(error));
    void vscode.window.showWarningMessage(
      'Cursor quick-open failed; using Agent Chat paste fallback. See output “TaskPlanner AI” for details.',
    );
    return false;
  }
}

async function isPastedIntoAgentChat(prompt: string, isAutomated: boolean): Promise<boolean> {
  const saved = await vscode.env.clipboard.readText();
  try {
    await vscode.env.clipboard.writeText(prompt);
    await vscode.commands.executeCommand('composer.newAgentChat');
    await delay(150);
    await vscode.commands.executeCommand('editor.action.clipboardPasteAction');
    if (isAutomated) await planAndSubmitAfter(100);
    void vscode.window.showInformationMessage(
      isAutomated
        ? 'Plan request sent to Cursor chat — review the plan before implementation.'
        : 'Prompt pasted into Cursor Agent Chat — review and submit.',
    );
    return true;
  } catch {
    return false;
  } finally {
    await delay(100);
    await vscode.env.clipboard.writeText(saved);
  }
}

async function planAndSubmitAfter(ms: number): Promise<void> {
  await delay(ms);
  await runFirstAvailable(PLAN_COMMANDS);
  await delay(100);
  await runFirstAvailable(SUBMIT_COMMANDS);
}

async function runFirstAvailable([command, ...fallbacks]: string[]): Promise<void> {
  if (!command) return;
  try {
    await vscode.commands.executeCommand(command);
  } catch {
    await runFirstAvailable(fallbacks);
  }
}

function logChatFailure(context: vscode.ExtensionContext, reason: string): void {
  if (!log) {
    log = vscode.window.createOutputChannel('TaskPlanner AI');
    context.subscriptions.push(log);
  }
  log.appendLine(
    `[${new Date().toISOString()}] Cursor Tier 1 (${CHAT_OPEN_COMMAND}) failed: ${reason}`,
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
