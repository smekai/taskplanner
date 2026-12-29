import './base.css';
import { all, closest, onAction } from './dom.js';
import { post } from './host.js';

function toggleMenuOf(target: EventTarget | null): void {
  const button = closest(target, '.icon-btn-wrap > .icon-btn');
  const menu = button?.parentElement?.querySelector('.popup-menu');
  const opens = menu && !menu.classList.contains('open');
  all('.icon-btn-wrap > .popup-menu.open').forEach((open) => open.classList.remove('open'));
  if (opens) menu.classList.add('open');
}

export function startSharedParts(): void {
  document.addEventListener('click', (event) => toggleMenuOf(event.target));
  onAction({
    openParseWarningFile: ({ fileName = '', line = '1' }) =>
      post({ type: 'openParseWarningFile', fileName, line: parseInt(line, 10) }),
    dismissParseWarnings: () => post({ type: 'dismissParseWarnings' }),
    implementWithAi: ({ taskId = '' }) => post({ type: 'implementWithAi', taskId }),
  });
}
