import type * as vscode from 'vscode';
import { randomBytes } from 'crypto';
import { scriptJson } from './scriptJson.js';

export interface WebviewPage {
  title: string;
  page: { script: string; styles: string };
  body: string;
  data?: object;
}

export function getNonce(): string {
  return randomBytes(16).toString('hex');
}

export function getWebviewHtml(
  webview: vscode.Webview,
  { title, page, body, data = {} }: WebviewPage,
): string {
  const nonce = getNonce();
  const csp = `default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>${page.styles}</style>
</head>
<body>
  ${body}
  <script type="application/json" id="pageData">${scriptJson(data)}</script>
  <script nonce="${nonce}">${page.script}</script>
</body>
</html>`;
}
