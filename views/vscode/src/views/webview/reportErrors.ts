import * as vscode from 'vscode';

export function reportErrors(action: () => void): void {
  try {
    action();
  } catch (error) {
    void vscode.window.showErrorMessage(`TaskPlanner: ${(error as Error).message}`);
  }
}
