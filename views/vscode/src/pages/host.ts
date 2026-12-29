import type { SharedMessage } from '../views/webview/messages.js';

interface Host {
  postMessage: (message: unknown) => void;
  getState: () => unknown;
  setState: (state: unknown) => void;
}

declare function acquireVsCodeApi(): Host;

export const host = acquireVsCodeApi();

export function post<Message = SharedMessage>(message: Message): void {
  host.postMessage(message);
}

export function pageData<Data>(): Data {
  return JSON.parse(document.getElementById('pageData')?.textContent ?? '{}') as Data;
}
