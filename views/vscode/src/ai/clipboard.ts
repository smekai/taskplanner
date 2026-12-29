import * as vscode from 'vscode';

export async function copyToClipboard(prompt: string, reason?: string): Promise<void> {
  await vscode.env.clipboard.writeText(prompt);
  const text = 'Task prompt copied to clipboard — paste into your AI assistant.';
  vscode.window.showInformationMessage(reason ? `${reason} ${text}` : text);
}
