import * as vscode from 'vscode';
import type { MessageHandlers, SharedMessage } from './messages.js';
import type { ParseWarnings } from './parseWarnings.js';

export function dispatchMessage<Message extends { type: string }>(
  handlers: MessageHandlers<Message>,
  message: Message,
): void {
  const byType = new Map<string, (message: Message) => void>(Object.entries(handlers));
  byType.get(message.type)?.(message);
}

export function sharedHandlers(
  warnings: ParseWarnings,
  update: () => void,
): MessageHandlers<SharedMessage> {
  return {
    openParseWarningFile: ({ fileName, line }) => warnings.open(fileName, line),
    dismissParseWarnings: () => {
      warnings.dismiss();
      update();
    },
    implementWithAi: ({ taskId }) => {
      void vscode.commands.executeCommand('taskplanner.implementWithAi', taskId);
    },
  };
}
