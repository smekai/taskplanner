import type { TaskViewItem } from '../../../../../src/core/model/messages.js';
import { escapeHtml } from './htmlEscape.js';

export const SPARKLE_ICON =
  '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M8 1l1.5 4.5L14 7l-4.5 1.5L8 13l-1.5-4.5L2 7l4.5-1.5Z" fill="#ec4899"/><path d="M12.5 0l.75 2.25L15.5 3l-2.25.75L12.5 6l-.75-2.25L9.5 3l2.25-.75Z" fill="#8b5cf6" opacity="0.8"/></svg>';

export const NO_TASKS = '<div class="empty-state">No tasks</div>';

export function tagList({ tags }: TaskViewItem): string {
  const items = tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
  return items ? `<div class="task-tags">${items}</div>` : '';
}

export function metaItems({ repeats, due, assignee, updatedAt }: TaskViewItem): MetaItem[] {
  return [
    ...(repeats
      ? [
          {
            title: 'Repeats (UTC)',
            html: `&#128257; ${escapeHtml(repeats)}${due ? ' · <strong>due</strong>' : ''}`,
          },
        ]
      : []),
    ...(assignee ? [{ html: `&#128100; ${escapeHtml(assignee)}` }] : []),
    ...(updatedAt ? [{ html: `&#128339; ${escapeHtml(updatedAt)}` }] : []),
  ];
}

export interface MetaItem {
  html: string;
  title?: string;
}
