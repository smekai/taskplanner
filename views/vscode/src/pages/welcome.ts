import type { WelcomeMessage } from '../views/webview/messages.js';
import { all } from './dom.js';
import { post } from './host.js';
import './base.css';
import './welcome.css';

all('[data-command]').forEach((button) => {
  const { command = '' } = button.dataset;
  button.addEventListener('click', () => post<WelcomeMessage>({ type: 'command', command }));
});
