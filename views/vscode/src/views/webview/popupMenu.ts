import type { TaskListSortBy } from '../../../../../src/core/filter/taskFilter.js';
import { SORT_LABELS } from '../../config/extensionConfig.js';
import { escapeAttr, escapeHtml } from './htmlEscape.js';

export interface MenuItem {
  value: string;
  label: string;
}

export interface PopupMenu {
  id: string;
  label: string;
  tooltip: string;
  iconPath: string;
  action: string;
  items: readonly MenuItem[];
  selected: string;
  isHighlighted: boolean;
}

const SORT_ICON = 'M3 1l3 4H4v6h2l-3 4-3-4h2V5H0l3-4zm6 1h7v2H9V2zm0 4h5v2H9V6zm0 4h3v2H9v-2z';

export function menuItems(items: readonly MenuItem[], selected: string, action?: string): string {
  const actionAttr = action ? ` data-action="${action}"` : '';
  return items
    .map(
      ({ value, label }) =>
        `<div class="popup-item${value === selected ? ' active' : ''}"${actionAttr} data-value="${escapeAttr(value)}">${escapeHtml(label)}</div>`,
    )
    .join('\n');
}

export function popupMenu(menu: PopupMenu): string {
  return `
          <div class="icon-btn-wrap">
            <button class="icon-btn${menu.isHighlighted ? ' icon-btn-active' : ''}" id="${menu.id}Btn" title="${menu.label}: ${escapeAttr(menu.tooltip)}">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="${menu.iconPath}"/></svg>
            </button>
            <div class="popup-menu" id="${menu.id}Menu">
              <div class="popup-label">${menu.label}</div>
              ${menuItems(menu.items, menu.selected, menu.action)}
            </div>
          </div>`;
}

export function sortMenu(sortBy: TaskListSortBy): string {
  return popupMenu({
    id: 'sortBy',
    label: 'Sort by',
    tooltip: sortBy,
    iconPath: SORT_ICON,
    action: 'setSortBy',
    items: Object.entries(SORT_LABELS).map(([value, label]) => ({ value, label })),
    selected: sortBy,
    isHighlighted: sortBy !== 'priority',
  });
}
