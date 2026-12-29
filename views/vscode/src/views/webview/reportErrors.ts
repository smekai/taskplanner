import * as vscode from 'vscode';
import { errorMessage } from '../../../../../src/core/util/errors.js';

export function reportErrors(action: () => void): void {
  try {
    action();
  } catch (error) {
    void vscode.window.showErrorMessage(`TaskPlanner: ${errorMessage(error)}`);
  }
}
