import { TaskListSortBy } from '../../../../../src/core/filter/taskFilter.js';
import { SORT_LABELS } from '../../config/extensionConfig.js';
import { scriptJson } from './scriptJson.js';

export const SPARKLE_ICON =
  '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M8 1l1.5 4.5L14 7l-4.5 1.5L8 13l-1.5-4.5L2 7l4.5-1.5Z" fill="#ec4899"/><path d="M12.5 0l.75 2.25L15.5 3l-2.25.75L12.5 6l-.75-2.25L9.5 3l2.25-.75Z" fill="#8b5cf6" opacity="0.8"/></svg>';

export const SHARED_STYLES = `
    .icon-btn-wrap {
      position: relative;
      display: inline-flex;
    }
    .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      padding: 0;
      background: transparent;
      border: none;
      border-radius: 3px;
      color: var(--muted-fg);
      cursor: pointer;
    }
    .icon-btn:hover {
      background: var(--card-hover);
      color: var(--header-fg);
    }
    .icon-btn-active {
      color: var(--accent);
    }
    .popup-menu {
      display: none;
      position: absolute;
      top: calc(100% + 4px);
      left: 0;
      background: var(--vscode-dropdown-background);
      color: var(--vscode-foreground);
      border: 1px solid var(--vscode-input-border, var(--card-border));
      border-radius: 4px;
      min-width: 160px;
      padding: 4px 0;
      z-index: 1000;
      font-family: inherit;
      font-size: inherit;
      box-shadow: var(--vscode-widget-shadow, none);
    }
    .popup-menu.open {
      display: block;
    }
    .popup-label {
      padding: 4px 10px;
      color: var(--muted-fg);
      font-size: 0.75em;
      font-family: inherit;
    }
    .popup-item {
      padding: 4px 10px;
      cursor: pointer;
      white-space: nowrap;
      font-family: inherit;
      font-size: inherit;
    }
    .popup-item:hover {
      background: var(--vscode-list-hoverBackground);
    }
    .popup-item.active {
      font-weight: 600;
      background: var(--vscode-list-activeSelectionBackground, var(--card-hover));
    }
    .card-ai-btn {
      display: none;
      position: absolute;
      top: 4px;
      right: 4px;
      background: none;
      border: none;
      cursor: pointer;
      padding: 2px;
      line-height: 1;
      align-items: center;
      justify-content: center;
      z-index: 2;
      opacity: 0.7;
      transition: opacity 0.15s;
    }
    .card-ai-btn:hover {
      opacity: 1;
    }
    .parse-warning-banner {
      border: 1px solid var(--vscode-inputValidation-warningBorder, var(--vscode-editorWarning-border));
      background: var(--vscode-inputValidation-warningBackground, rgba(255, 204, 0, 0.12));
      color: var(--vscode-editorWarning-foreground, var(--vscode-editorWarning-foreground));
      border-radius: 4px;
      padding: 8px 10px;
      margin-bottom: 8px;
      font-size: 0.85em;
    }
    .parse-warning-title {
      font-weight: 600;
      margin-bottom: 6px;
      color: var(--vscode-editorWarning-foreground, var(--vscode-foreground));
    }
    .parse-warning-row {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 6px;
      margin-bottom: 4px;
    }
    .parse-warning-file {
      font-weight: 500;
    }
    .parse-warning-msg {
      flex: 1;
      min-width: 120px;
      color: var(--muted-fg);
    }
    .parse-warning-open,
    .parse-warning-dismiss {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
      border: none;
      padding: 2px 10px;
      border-radius: 3px;
      cursor: pointer;
      font-family: inherit;
      font-size: inherit;
    }
    .parse-warning-open:hover,
    .parse-warning-dismiss:hover {
      background: var(--vscode-button-secondaryHoverBackground);
    }
    .parse-warning-dismiss {
      margin-top: 6px;
    }
`;

export function sortByMenuItems(current: TaskListSortBy): string {
  return Object.entries(SORT_LABELS)
    .map(
      ([value, label]) =>
        `<div class="popup-item${current === value ? ' active' : ''}" data-action="setSortBy" data-value="${value}">${label}</div>`,
    )
    .join('\n');
}

export const SHARED_SCRIPT = `
    document.addEventListener('click', (event) => {
      const button = event.target.closest('.icon-btn-wrap > .icon-btn');
      const menu = button?.parentElement.querySelector('.popup-menu');
      const opens = menu && !menu.classList.contains('open');
      document.querySelectorAll('.icon-btn-wrap > .popup-menu.open').forEach((open) => open.classList.remove('open'));
      if (opens) menu.classList.add('open');
    });

    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (button?.dataset.action === 'openParseWarningFile') {
        vscode.postMessage({
          type: 'openParseWarningFile',
          fileName: button.dataset.fileName,
          line: parseInt(button.dataset.line ?? '1', 10),
        });
      } else if (button?.dataset.action === 'dismissParseWarnings') {
        vscode.postMessage({ type: 'dismissParseWarnings' });
      }
    });
`;

export interface ViewId {
  slot: 'list' | 'kanban' | 'detail';
  item?: string;
}

export function keepViewStateScript({ slot, item = '' }: ViewId): string {
  return `
    (() => {
      const slot = ${scriptJson(slot)};
      const item = ${scriptJson(item)};
      const scroller = document.querySelector('[data-keep-scroll]');

      function remember() {
        const focused = document.hasFocus() ? document.activeElement : null;
        vscode.setState({
          ...vscode.getState(),
          [slot]: {
            item,
            top: window.scrollY,
            left: scroller?.scrollLeft ?? 0,
            focusId: focused?.id || null,
            selection: focused?.selectionStart == null ? null : [focused.selectionStart, focused.selectionEnd],
          },
        });
      }

      const before = vscode.getState()?.[slot];
      if (before?.item === item) {
        window.scrollTo(0, before.top);
        if (scroller) scroller.scrollLeft = before.left;
        const focused = before.focusId && document.getElementById(before.focusId);
        if (focused) {
          focused.focus({ preventScroll: true });
          if (before.selection) focused.setSelectionRange(...before.selection);
        }
      }

      document.addEventListener('scroll', remember, { capture: true, passive: true });
      document.addEventListener('focusin', remember);
      document.addEventListener('selectionchange', remember);
      window.addEventListener('blur', remember);
    })();
  `;
}
