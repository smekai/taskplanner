import type * as vscode from 'vscode';
import taskDetailPage from 'page:taskDetail';
import type { Task } from '../../../../../src/core/model/task.js';
import { Priority } from '../../../../../src/core/model/task.js';
import type { TaskState } from '../../../../../src/core/model/state.js';
import { placementRefusal } from '../../../../../src/core/model/state.js';
import { getWebviewHtml } from './webviewHelper.js';
import { escapeAttr, escapeHtml } from './htmlEscape.js';
import type { FormValues, TaskDetailPageData } from './messages.js';
import { menuItems } from './popupMenu.js';

export interface TaskDetailPage {
  webview: vscode.Webview;
  task: Task;
  stateName: string;
  states: TaskState[];
  parseWarningBanner: string;
}

const REPEATS_PLACEHOLDER = 'Not recurring, e.g. 0 7 * * * or @daily';
const WHITE_SPARKLE_ICON =
  '<svg width="16" height="16" viewBox="0 0 16 16" style="vertical-align:-3px;margin-right:6px"><path d="M8 1l1.5 4.5L14 7l-4.5 1.5L8 13l-1.5-4.5L2 7l4.5-1.5Z" fill="#fff"/><path d="M12.5 0l.75 2.25L15.5 3l-2.25.75L12.5 6l-.75-2.25L9.5 3l2.25-.75Z" fill="#fff" opacity="0.7"/></svg>';

export function taskDetailHtml(page: TaskDetailPage): string {
  const { webview, task } = page;
  const body = `
      <div class="detail-view">
        <button class="back-btn" id="backBtn">&#8592; Back</button>
        ${page.parseWarningBanner}
        <button class="ai-hero-btn" id="aiBtnTop">${WHITE_SPARKLE_ICON}Build with AI</button>
        ${fields(page)}
        ${task.updatedAt ? `<div class="detail-meta">Updated: ${escapeHtml(task.updatedAt)}</div>` : ''}
        <div class="detail-actions">
          <button class="editor-btn" id="backBtnBottom">Back</button>
          <button class="editor-btn" id="editorBtn">Locate in File</button>
        </div>
      </div>
    `;
  const data: TaskDetailPageData = {
    view: { slot: 'detail', item: task.id },
    taskId: task.id,
    saved: formValues(task),
  };
  return getWebviewHtml(webview, { title: 'Tasks', page: taskDetailPage, body, data });
}

function fields({ task, stateName, states }: TaskDetailPage): string {
  const { title, assignee, epic, tags, repeats } = formValues(task);
  const reachable = states
    .map(({ name }) => name)
    .filter((name) => name === stateName || !placementRefusal(task, name));
  return [
    field('ID', `<div class="detail-readonly">${escapeHtml(task.id)}</div>`),
    field('Title', textInput('fieldTitle', title)),
    `
        <div class="detail-row">${[
          field('Status', select('fieldStatus', stateName, reachable), 'half'),
          field(
            'Priority',
            select('fieldPriority', task.priority, Object.values(Priority)),
            'half',
          ),
        ].join('')}
        </div>`,
    `
        <div class="detail-row">${[
          field('Assignee', textInput('fieldAssignee', assignee, 'Unassigned'), 'half'),
          field('Epic', textInput('fieldEpic', epic, 'None'), 'half'),
        ].join('')}
        </div>`,
    field('Tags', textInput('fieldTags', tags, 'tag1, tag2')),
    field('Repeats (cron, UTC)', textInput('fieldRepeats', repeats, REPEATS_PLACEHOLDER)),
    runHistory(task),
    field(
      'Description',
      `<textarea id="fieldDescription">${escapeHtml(task.description)}</textarea>`,
      'grow',
    ),
  ].join('');
}

function field(label: string, control: string, variant?: 'half' | 'grow'): string {
  return `
        <div class="detail-field${variant ? ` detail-field-${variant}` : ''}">
          <label>${label}</label>
          ${control}
        </div>`;
}

function textInput(id: string, value = '', placeholder?: string): string {
  const placeholderAttr = placeholder ? ` placeholder="${placeholder}"` : '';
  return `<input type="text" id="${id}" value="${escapeAttr(value)}"${placeholderAttr} />`;
}

function select(id: string, value: string, options: string[]): string {
  const items = options.map((option) => ({ value: option, label: option }));
  return `
            <div class="detail-select-wrap">
              <button type="button" class="detail-select-trigger" id="${id}Trigger" aria-haspopup="listbox" aria-expanded="false">
                <span class="detail-select-label">${escapeHtml(value)}</span>
                <span class="detail-select-chevron" aria-hidden="true">▾</span>
              </button>
              <input type="hidden" id="${id}" value="${escapeAttr(value)}" />
              <div class="popup-menu detail-select-menu" id="${id}Menu" role="listbox">${menuItems(items, value)}</div>
            </div>`;
}

function formValues(task: Task): FormValues {
  return {
    title: task.title,
    priority: task.priority,
    assignee: task.assignee ?? '',
    epic: task.epic ?? '',
    tags: task.tags.join(', '),
    repeats: task.repeats ?? '',
    description: task.description,
  };
}

function runHistory(task: Task): string {
  const runs = task.runs ?? [];
  if (!task.lastRun && runs.length === 0) return '';
  const lastRun = task.lastRun
    ? `<div class="detail-meta">Last run: ${escapeHtml(task.lastRun)} UTC</div>`
    : '';
  const items = runs.map((run) => `<li>${escapeHtml(run)}</li>`).join('');
  const history = items
    ? `<div class="detail-field"><label>Runs</label><ul class="detail-runs">${items}</ul></div>`
    : '';
  return `${lastRun}${history}`;
}
