import * as vscode from 'vscode';
import taskDetailPage from 'page:taskDetail';
import { Task, Priority } from '../../../../../src/core/model/task.js';
import { TaskState, placementRefusal } from '../../../../../src/core/model/state.js';
import { getWebviewHtml } from './webviewHelper.js';
import { escapeAttr, escapeHtml } from './htmlEscape.js';
import { FormValues, TaskDetailPageData } from './messages.js';

export interface TaskDetailPage {
  webview: vscode.Webview;
  task: Task;
  stateName: string;
  states: TaskState[];
  parseWarningBanner: string;
}

export function taskDetailHtml({
  webview,
  task,
  stateName,
  states,
  parseWarningBanner,
}: TaskDetailPage): string {
  const stateItems = states
    .filter((s) => s.name === stateName || !placementRefusal(task, s.name))
    .map(
      (s) =>
        `<div class="popup-item${s.name === stateName ? ' active' : ''}" data-value="${escapeAttr(s.name)}">${escapeHtml(s.name)}</div>`,
    )
    .join('\n');

  const priorityItems = Object.values(Priority)
    .map(
      (p) =>
        `<div class="popup-item${p === task.priority ? ' active' : ''}" data-value="${p}">${p}</div>`,
    )
    .join('\n');

  const descriptionText = escapeHtml(task.description);

  const body = `
      <div class="detail-view">
        <button class="back-btn" id="backBtn">&#8592; Back</button>
        ${parseWarningBanner}

        <button class="ai-hero-btn" id="aiBtnTop"><svg width="16" height="16" viewBox="0 0 16 16" style="vertical-align:-3px;margin-right:6px"><path d="M8 1l1.5 4.5L14 7l-4.5 1.5L8 13l-1.5-4.5L2 7l4.5-1.5Z" fill="#fff"/><path d="M12.5 0l.75 2.25L15.5 3l-2.25.75L12.5 6l-.75-2.25L9.5 3l2.25-.75Z" fill="#fff" opacity="0.7"/></svg>Build with AI</button>

        <div class="detail-field">
          <label>ID</label>
          <div class="detail-readonly">${escapeHtml(task.id)}</div>
        </div>

        <div class="detail-field">
          <label>Title</label>
          <input type="text" id="fieldTitle" value="${escapeAttr(task.title)}" />
        </div>

        <div class="detail-row">
          <div class="detail-field detail-field-half">
            <label>Status</label>
            <div class="detail-select-wrap">
              <button type="button" class="detail-select-trigger" id="fieldStatusTrigger" aria-haspopup="listbox" aria-expanded="false">
                <span class="detail-select-label">${escapeHtml(stateName)}</span>
                <span class="detail-select-chevron" aria-hidden="true">▾</span>
              </button>
              <input type="hidden" id="fieldStatus" value="${escapeAttr(stateName)}" />
              <div class="popup-menu detail-select-menu" id="fieldStatusMenu" role="listbox">${stateItems}</div>
            </div>
          </div>
          <div class="detail-field detail-field-half">
            <label>Priority</label>
            <div class="detail-select-wrap">
              <button type="button" class="detail-select-trigger" id="fieldPriorityTrigger" aria-haspopup="listbox" aria-expanded="false">
                <span class="detail-select-label">${task.priority}</span>
                <span class="detail-select-chevron" aria-hidden="true">▾</span>
              </button>
              <input type="hidden" id="fieldPriority" value="${task.priority}" />
              <div class="popup-menu detail-select-menu" id="fieldPriorityMenu" role="listbox">${priorityItems}</div>
            </div>
          </div>
        </div>

        <div class="detail-row">
          <div class="detail-field detail-field-half">
            <label>Assignee</label>
            <input type="text" id="fieldAssignee" value="${escapeAttr(task.assignee ?? '')}" placeholder="Unassigned" />
          </div>
          <div class="detail-field detail-field-half">
            <label>Epic</label>
            <input type="text" id="fieldEpic" value="${escapeAttr(task.epic ?? '')}" placeholder="None" />
          </div>
        </div>

        <div class="detail-field">
          <label>Tags</label>
          <input type="text" id="fieldTags" value="${escapeAttr(task.tags.join(', '))}" placeholder="tag1, tag2" />
        </div>

        <div class="detail-field">
          <label>Repeats (cron, UTC)</label>
          <input type="text" id="fieldRepeats" value="${escapeAttr(task.repeats ?? '')}" placeholder="Not recurring, e.g. 0 7 * * * or @daily" />
        </div>
        ${runHistory(task)}

        <div class="detail-field detail-field-grow">
          <label>Description</label>
          <textarea id="fieldDescription">${descriptionText}</textarea>
        </div>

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
