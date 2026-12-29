import type {
  FormValues,
  TaskDetailMessage,
  TaskDetailPageData,
  TaskDetailReply,
} from '../views/webview/messages.js';
import { all, byId, debounced } from './dom.js';
import { pageData, post } from './host.js';
import { startSharedParts } from './shared.js';
import { createTaskForm } from './taskForm.js';
import { keepViewState } from './viewState.js';
import './taskDetail.css';

const SAVE_DELAY_MS = 800;

const FIELD_IDS: Record<string, string> = {
  title: 'fieldTitle',
  priority: 'fieldPriority',
  assignee: 'fieldAssignee',
  epic: 'fieldEpic',
  tags: 'fieldTags',
  repeats: 'fieldRepeats',
  description: 'fieldDescription',
};
const SAVED_WHILE_TYPING = ['title', 'tags', 'assignee', 'epic', 'description'];

const { view, taskId, saved } = pageData<TaskDetailPageData>();

function field(name: string): HTMLInputElement {
  return byId<HTMLInputElement>(FIELD_IDS[name] ?? name);
}

function typedValues(): FormValues {
  return Object.fromEntries(Object.keys(FIELD_IDS).map((name) => [name, field(name).value]));
}

const form = createTaskForm(saved, typedValues, (changes, goBack) => {
  saveSoon.cancel();
  post<TaskDetailMessage>({ type: 'saveTask', taskId, changes, goBack });
});
const saveSoon = debounced(() => form.save(), SAVE_DELAY_MS);

function closeMenus(): void {
  all('.detail-select-menu.open').forEach((menu) => menu.classList.remove('open'));
  all('.detail-select-trigger').forEach((trigger) =>
    trigger.setAttribute('aria-expanded', 'false'),
  );
}

function startSelect(fieldId: string, onPick: (value: string) => void): void {
  const trigger = byId(`${fieldId}Trigger`);
  const menu = byId(`${fieldId}Menu`);
  const items = all('.popup-item', menu);

  const pick = (value: string) => {
    byId<HTMLInputElement>(fieldId).value = value;
    const label = trigger.querySelector('.detail-select-label');
    if (label) label.textContent = value;
    items.forEach((item) => item.classList.toggle('active', item.dataset.value === value));
    onPick(value);
  };

  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    const opens = !menu.classList.contains('open');
    closeMenus();
    menu.classList.toggle('open', opens);
    trigger.setAttribute('aria-expanded', String(opens));
  });
  items.forEach((item) => item.addEventListener('click', () => pick(item.dataset.value ?? '')));
}

startSharedParts();
document.addEventListener('click', closeMenus);

SAVED_WHILE_TYPING.forEach((name) => field(name).addEventListener('input', saveSoon));
field('repeats').addEventListener('change', () => form.save());
startSelect('fieldPriority', () => form.save());
startSelect('fieldStatus', (targetState) =>
  post<TaskDetailMessage>({ type: 'changeStatus', taskId, targetState }),
);

['backBtn', 'backBtnBottom'].forEach((id) =>
  byId(id).addEventListener('click', () => form.save(true)),
);
byId('editorBtn').addEventListener('click', () =>
  post<TaskDetailMessage>({ type: 'openInEditor', taskId }),
);
byId('aiBtnTop').addEventListener('click', () => post({ type: 'implementWithAi', taskId }));

window.addEventListener('message', ({ data }: MessageEvent<TaskDetailReply>) => {
  if (data.type === 'saveSettled') form.settle(data.isSaved);
});

keepViewState(view);
