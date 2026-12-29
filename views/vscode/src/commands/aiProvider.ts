import * as vscode from 'vscode';
import type { AiTool } from '../config/extensionConfig.js';
import { getAiTool, setAiTool } from '../config/extensionConfig.js';

const ONBOARDING_KEY = 'taskplanner.aiProviderOnboarding';
const ONBOARDING_DELAY_MS = 2500;
const CHOOSE = 'Choose AI provider';
const LATER = 'Later';

const PROVIDERS: { label: string; description: string; value: AiTool }[] = [
  {
    label: '$(hubot) Auto',
    description: 'Cursor in Cursor IDE; otherwise Claude Code',
    value: 'auto',
  },
  {
    label: '$(sparkle) Cursor',
    description: 'Composer / Agent Chat (tiered delivery)',
    value: 'cursor',
  },
  {
    label: '$(code) Codex app',
    description: 'Open a new Codex task with the workspace and prompt prefilled',
    value: 'codex-app',
  },
  {
    label: '$(terminal) Claude Code (extension)',
    description: 'Anthropic Claude Code sidebar via URI',
    value: 'claude-code',
  },
  {
    label: '$(comment-discussion) VS Code Chat',
    description: 'workbench Chat (e.g. Copilot Chat)',
    value: 'vscode-chat',
  },
  {
    label: '$(console) Claude Code CLI',
    description: 'Integrated terminal (see claudeCliCommand)',
    value: 'claude-cli',
  },
  {
    label: '$(clippy) Clipboard only',
    description: 'Copy prompt for any tool',
    value: 'clipboard',
  },
];

export function currentAiTool(): Exclude<AiTool, 'auto'> {
  const setting = getAiTool();
  if (setting !== 'auto') return setting;
  return vscode.env.appName.toLowerCase().includes('cursor') ? 'cursor' : 'claude-code';
}

export function registerConfigureAiProviderCommand(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('taskplanner.configureAiProvider', () => pickProvider(context)),
  );
}

export function registerAiProviderOnboarding(
  context: vscode.ExtensionContext,
  isInitialized: boolean,
): void {
  const isAnswered = ['done', 'later'].includes(context.globalState.get(ONBOARDING_KEY, ''));
  if (isInitialized && !isAnswered) {
    setTimeout(() => void offerProviders(context), ONBOARDING_DELAY_MS);
  }
}

async function offerProviders(context: vscode.ExtensionContext): Promise<void> {
  const answer = await vscode.window.showInformationMessage(
    'TaskPlanner: Choose your default AI tool for “Implement with AI” (optional).',
    CHOOSE,
    LATER,
  );
  if (answer === CHOOSE) await pickProvider(context);
  if (answer === LATER) await context.globalState.update(ONBOARDING_KEY, 'later');
}

async function pickProvider(context: vscode.ExtensionContext): Promise<void> {
  const picked = await vscode.window.showQuickPick(PROVIDERS, {
    placeHolder: 'AI tool for Implement with AI',
  });
  if (!picked) return;
  await setAiTool(picked.value);
  await context.globalState.update(ONBOARDING_KEY, 'done');
  void vscode.window.showInformationMessage(`TaskPlanner: AI tool set to "${picked.value}".`);
}
