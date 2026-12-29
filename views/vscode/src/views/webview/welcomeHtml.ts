import type * as vscode from 'vscode';
import welcomePage from 'page:welcome';
import { getWebviewHtml } from './webviewHelper.js';

export function welcomeHtml(webview: vscode.Webview): string {
  const body = `
      <div class="welcome">
        <p>No TaskPlanner project found in this workspace.</p>
        <button class="welcome-btn" data-command="taskplanner.init">Initialize Project</button>
        <button class="welcome-btn" data-command="taskplanner.setup">Setup</button>
      </div>
    `;
  return getWebviewHtml(webview, { title: 'Tasks', page: welcomePage, body });
}
