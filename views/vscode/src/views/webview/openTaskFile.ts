import * as vscode from 'vscode';
import * as path from 'path';

export function openTaskFileAtLine(tasksDir: string, fileName: string, line = 1): void {
  const uri = vscode.Uri.file(path.join(tasksDir, fileName));
  void vscode.workspace.openTextDocument(uri).then((doc) => {
    void vscode.window.showTextDocument(doc, {
      selection: new vscode.Range(line - 1, 0, line - 1, 0),
    });
  });
}
