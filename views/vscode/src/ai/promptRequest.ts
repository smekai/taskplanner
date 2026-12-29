import type { ExtensionContext } from 'vscode';

export interface PromptRequest {
  context: ExtensionContext;
  prompt: string;
  isPlanFirst: boolean;
  workspacePath: string | undefined;
}
