import { describe, expect, it } from 'vitest';
import type { ElementNode, Elements } from '../src/modApi.js';
import type { BoardSnapshot } from '../src/boardModel.js';
import {
  PaneModel,
  renderBand,
  renderDueBand,
  renderPane,
  renderSetUpBand,
  slug,
} from '../src/paneView.js';
import { Priority } from '../../../../src/core/model/task.js';

function element(type: string) {
  return (props: Record<string, unknown>): ElementNode => {
    const { children, ...rest } = props;
    return { type, props: rest, children: (children as unknown[] | undefined) ?? [] };
  };
}

const el = {
  Box: element('Box'),
  Text: element('Text'),
  Button: element('Button'),
  Markdown: element('Markdown'),
  Input: element('Input'),
  Select: element('Select'),
} as unknown as Elements;

function walk(node: unknown): ElementNode[] {
  if (!node || typeof node !== 'object') return [];
  const current = node as ElementNode;
  return [current, ...(current.children ?? []).flatMap(walk)];
}

function byKey(tree: ElementNode, key: string): ElementNode | undefined {
  return walk(tree).find((node) => node.props.key === key);
}

function texts(tree: ElementNode): string[] {
  return walk(tree)
    .filter((node) => node.type === 'Text')
    .flatMap((node) => (node.children ?? []) as string[]);
}

const BOARD: BoardSnapshot = {
  workspaceRoot: '/work',
  dueCounts: {},
  states: [
    {
      name: 'Backlog',
      tasks: [
        {
          id: 'TASK-002',
          title: 'A very long backlog task title that cannot fit',
          priority: Priority.P2,
          tags: [],
          description: '',
          due: false,
        },
      ],
      totalCount: 4,
      hasMore: true,
    },
    { name: 'Next', tasks: [], totalCount: 0, hasMore: false },
    {
      name: 'In Progress',
      tasks: [
        {
          id: 'TASK-001',
          title: 'First',
          priority: Priority.P1,
          tags: [],
          description: '',
          due: false,
        },
      ],
      totalCount: 1,
      hasMore: false,
    },
    { name: 'Done', tasks: [], totalCount: 7, hasMore: false },
  ],
};

function model(overrides: Partial<PaneModel> = {}): PaneModel {
  return {
    board: BOARD,
    tab: 'In Progress',
    detail: null,
    draft: null,
    notice: null,
    error: null,
    issueCount: 0,
    isLoading: false,
    isMissingBoard: false,
    columns: 30,
    surface: 'terminal',
    hasTextScale: false,
    ...overrides,
  };
}

describe('renderPane list view', () => {
  it('draws one tab per state with digit hotkeys, dimming the inactive ones', () => {
    const tree = renderPane(el, model());
    const tabs = ['backlog', 'next', 'in-progress', 'done'].map((name) =>
      byKey(tree, `tab-${name}`),
    );
    expect(tabs.map((tab) => tab?.props.label)).toEqual([
      'Backlog 4',
      'Next 0',
      'In Progress 1',
      'Done 7',
    ]);
    expect(tabs.map((tab) => tab?.props.hotkey)).toEqual(['1', '2', '3', '4']);
    expect(tabs.map((tab) => tab?.props.dimColor)).toEqual([true, true, false, true]);
  });

  it('lists the active tab tasks, each with the key its press is routed by', () => {
    const tree = renderPane(el, model());
    expect(byKey(tree, 'task-TASK-001')?.props.label).toBe('TASK-001 P1 First');
    expect(byKey(tree, 'task-TASK-001')).toBeDefined();
    expect(byKey(tree, 'tab-backlog')).toBeDefined();
    expect(byKey(tree, 'refresh')).toBeDefined();
  });

  it('truncates long rows to the pane width and counts hidden tasks', () => {
    const tree = renderPane(el, model({ tab: 'Backlog' }));
    const label = byKey(tree, 'task-TASK-002')?.props.label as string;
    expect(label).toHaveLength(30);
    expect(label?.endsWith('…')).toBe(true);
    expect(texts(tree)).toContain('Showing 1 of 4.');
    expect(byKey(tree, 'show-all')?.props.label).toBe('Show all 4');
  });

  it('says when a state is empty, and shows loading and errors with a retry', () => {
    const tree = renderPane(
      el,
      model({ tab: 'Next', isLoading: true, error: 'boom', issueCount: 2 }),
    );
    expect(texts(tree)).toEqual(
      expect.arrayContaining([
        'TaskPlanner · loading…',
        'Something went wrong with the board.',
        'boom',
        'No tasks in Next.',
        '2 part(s) of the board did not parse; ask Claude to check .tasks/.',
      ]),
    );
    expect(byKey(tree, 'retry')).toBeDefined();
  });

  it('offers to set up a board where there is none instead of listing', () => {
    const tree = renderPane(el, model({ board: null, isMissingBoard: true }));
    expect(texts(tree)).toContain('No .tasks/ board in this folder or above it.');
    expect(byKey(tree, 'tab-backlog')).toBeUndefined();
    expect(byKey(tree, 'set-up')).toBeDefined();
  });

  it('shows a loading line before the first board arrives', () => {
    const tree = renderPane(el, model({ board: null }));
    expect(texts(tree)).toContain('Loading the board…');
  });
});

const detail = {
  id: 'TASK-001',
  title: 'First',
  state: 'In Progress',
  priority: 'P1',
  tags: ['ui'],
  text: '## TASK-001: First',
  body: 'About first.',
};

describe('a recurring state in the pane', () => {
  const recurringBoard: BoardSnapshot = {
    workspaceRoot: '/work',
    dueCounts: { Recurring: 1 },
    states: [
      {
        name: 'Recurring',
        tasks: [
          {
            id: 'TASK-010',
            title: 'Daily watch',
            priority: Priority.P1,
            tags: [],
            description: '',
            repeats: '0 7 * * *',
            due: true,
          },
          {
            id: 'TASK-011',
            title: 'Weekly review',
            priority: Priority.P2,
            tags: [],
            description: '',
            repeats: '@weekly',
            due: false,
          },
        ],
        totalCount: 2,
        hasMore: false,
      },
    ],
  };
  const recurringModel = (overrides: Partial<PaneModel> = {}) =>
    model({ board: recurringBoard, tab: 'Recurring', ...overrides });

  it('counts the due tasks in the tab label', () => {
    const tree = renderPane(el, recurringModel());

    expect(byKey(tree, 'tab-recurring')?.props.label).toBe('Recurring 2 · 1 due');
  });

  it('marks a due task in a terminal row', () => {
    const tree = renderPane(el, recurringModel({ columns: 80 }));

    expect(byKey(tree, 'task-TASK-010')?.props.label).toBe('TASK-010 P1 due Daily watch');
  });

  it('shows a due chip on the card of a due task', () => {
    const tree = renderPane(el, recurringModel({ surface: 'desktop', hasTextScale: true }));

    expect(texts(byKey(tree, 'card-TASK-010')!)).toContain('due');
  });

  it('shows the schedule on the card of a task that is not due', () => {
    const tree = renderPane(el, recurringModel({ surface: 'desktop', hasTextScale: true }));

    expect(texts(byKey(tree, 'card-TASK-011')!)).toContain('🔁 @weekly UTC');
  });
});

describe('renderPane detail view', () => {
  it('offers a move to every other state and renders the task markdown', () => {
    const tree = renderPane(el, model({ detail }));
    expect(byKey(tree, 'move-in-progress')).toBeUndefined();
    expect(byKey(tree, 'move-done')?.props.label).toBe('Done');
    expect(texts(tree)).toContain('Move to another state (now In Progress):');
    expect(byKey(tree, 'task-markdown')?.props.text).toBe('## TASK-001: First');
    expect(byKey(tree, 'move-next')).toBeDefined();
    expect(byKey(tree, 'start')).toBeDefined();
    expect(byKey(tree, 'back')).toBeDefined();
  });

  it('does not offer to start a completed task', () => {
    const tree = renderPane(el, model({ detail: { ...detail, state: 'Done' } }));
    expect(byKey(tree, 'start')).toBeUndefined();
    expect(byKey(tree, 'move-in-progress')).toBeDefined();
  });
});

describe('renderPane on the desktop surface', () => {
  const desktop = (overrides: Partial<PaneModel> = {}) =>
    model({ surface: 'desktop', columns: 60, hasTextScale: true, ...overrides });

  it('heads the pane with a title and the counts per state', () => {
    const tree = renderPane(el, desktop());
    const title = walk(tree).find((node) => node.props.size === 'title');
    expect(title?.children).toEqual(['TaskPlanner']);
    expect(texts(tree)).toContain('4 backlog · 0 next · 1 in progress · 7 done');
  });

  it('draws tasks as cards with a coloured priority and an untruncated title', () => {
    const tree = renderPane(el, desktop({ tab: 'Backlog' }));
    const card = byKey(tree, 'card-TASK-002');
    expect(card?.props).toMatchObject({ borderStyle: 'round', paddingX: 1 });
    expect(byKey(tree, 'task-TASK-002')?.props.label).toBe(
      'A very long backlog task title that cannot fit',
    );
    const chip = walk(card).find((node) => node.type === 'Text' && node.children?.[0] === 'P2');
    expect(chip?.props.color).toBe('suggestion');
  });

  it('marks the active tab as the primary button', () => {
    const tree = renderPane(el, desktop());
    expect(byKey(tree, 'tab-in-progress')?.props.variant).toBe('primary');
    expect(byKey(tree, 'tab-backlog')?.props.variant).toBe('secondary');
    expect(byKey(tree, 'tab-backlog')?.props.plain).toBeUndefined();
  });

  it('shows the detail with a heading, chips, a primary start and only the body', () => {
    const tree = renderPane(el, desktop({ detail }));
    const heading = walk(tree).find((node) => node.props.size === 'heading');
    expect(heading?.children).toEqual(['First']);
    expect(texts(tree)).toEqual(expect.arrayContaining(['TASK-001', 'P1', 'In Progress', 'ui']));
    expect(byKey(tree, 'start')?.props.variant).toBe('primary');
    expect(byKey(tree, 'task-markdown')?.props.text).toBe('About first.');
  });

  it('keeps cards but drops type scale on engines that do not draw it', () => {
    const tree = renderPane(el, desktop({ tab: 'Backlog', hasTextScale: false }));
    expect(byKey(tree, 'card-TASK-002')).toBeDefined();
    const scaled = walk(tree).filter(
      (node) => 'size' in node.props || 'weight' in node.props || 'mono' in node.props,
    );
    expect(scaled).toEqual([]);
  });

  it('never sends type scale to the terminal', () => {
    const tree = renderPane(el, model({ hasTextScale: true }));
    expect(walk(tree).filter((node) => 'size' in node.props)).toEqual([]);
  });

  it('says so when a task has no description', () => {
    const tree = renderPane(el, desktop({ detail: { ...detail, body: '' } }));
    expect(byKey(tree, 'task-markdown')).toBeUndefined();
    expect(texts(tree)).toContain('No description yet.');
  });
});

describe('renderBand', () => {
  const below = el.Text({ children: ['other band'] });

  it('keeps what was drawn below and adds the task in progress with only a Board button', () => {
    const task = { id: 'TASK-001', title: 'First', state: 'In Progress', recurringDue: 0 };
    const tree = renderBand(el, task, 80, below);
    expect(tree.children?.[0]).toBe(below);
    expect(texts(tree)).toContain('▶ TASK-001 · First');
    expect(byKey(tree, 'taskplanner-start')).toBeUndefined();
    expect(byKey(tree, 'taskplanner-board')).toBeDefined();
  });

  it('labels a planned task with its state and offers to start it', () => {
    const task = { id: 'TASK-002', title: 'Second', state: 'Next', recurringDue: 0 };
    const tree = renderBand(el, task, 80, below);
    expect(texts(tree)).toContain('Next · TASK-002 · Second');
    expect(byKey(tree, 'taskplanner-start')).toBeDefined();
  });

  it('says Backlog, not Next, for the Backlog task it falls back to', () => {
    const task = { id: 'TASK-003', title: 'Third', state: 'Backlog', recurringDue: 0 };
    expect(texts(renderBand(el, task, 80, below))).toContain('Backlog · TASK-003 · Third');
  });

  it('counts due recurring tasks when there is no other work to show', () => {
    const tree = renderDueBand(el, 2, 80, below);

    expect(texts(tree)).toContain('Recurring · 2 due');
  });

  it('adds how many recurring tasks are due to the task it shows', () => {
    const task = { id: 'TASK-002', title: 'Second', state: 'Next', recurringDue: 2 };

    const tree = renderBand(el, task, 80, below);

    expect(texts(tree)).toContain('Next · TASK-002 · Second · 2 recurring due');
  });

  it('leaves room for both buttons when it truncates', () => {
    const task = {
      id: 'TASK-002',
      title: 'A very long backlog task title that cannot fit',
      state: 'Next',
      recurringDue: 0,
    };
    const [label] = texts(renderBand(el, task, 40, below)).slice(-1);
    expect(label).toHaveLength(24);
    expect(label?.endsWith('…')).toBe(true);
  });

  const idle = { isConfirmingDismiss: false, failure: null };

  it('says why hiding failed and keeps both buttons', () => {
    const tree = renderSetUpBand(el, 80, below, { ...idle, failure: 'disk full' });
    expect(texts(tree)).toContain('TaskPlanner · could not hide: disk full');
    expect(byKey(tree, 'taskplanner-set-up')).toBeDefined();
    expect(byKey(tree, 'taskplanner-set-up-dismiss')).toBeDefined();
  });

  it('offers setup where there is no board, keeping what was drawn below', () => {
    const tree = renderSetUpBand(el, 80, below, idle);
    expect(tree.children?.[0]).toBe(below);
    expect(texts(tree)).toContain('TaskPlanner · no board here');
    expect(byKey(tree, 'taskplanner-board')).toBeUndefined();
    expect(byKey(tree, 'taskplanner-set-up')).toBeDefined();
  });

  it('asks before hiding the setup band for good', () => {
    const tree = renderSetUpBand(el, 80, below, idle);
    expect(byKey(tree, 'taskplanner-set-up-dismiss')?.props.role).toBe('dismiss');
    expect(byKey(tree, 'taskplanner-set-up-dismiss')).toBeDefined();
  });

  it('warns that a confirmed hide does not come back', () => {
    const tree = renderSetUpBand(el, 80, below, { ...idle, isConfirmingDismiss: true });
    expect(texts(tree)).toContain('Never show this here again? Ask Claude to bring it back.');
    expect(byKey(tree, 'taskplanner-set-up')).toBeUndefined();
    expect(byKey(tree, 'taskplanner-set-up-keep')).toBeDefined();
    expect(byKey(tree, 'taskplanner-set-up-hide')).toBeDefined();
  });
});

describe('slug', () => {
  it('makes state names key-safe', () => {
    expect(slug('In Progress')).toBe('in-progress');
    expect(slug('  QA / Review ')).toBe('qa-review');
  });
});

describe('writing from the pane', () => {
  const draft = { title: 'Draft title', priority: 'P2', state: 'Backlog' };
  const openTask = {
    id: 'TASK-001',
    title: 'First',
    state: 'In Progress',
    priority: 'P1',
    tags: [],
    text: '## TASK-001: First',
    body: '',
  };

  it('offers a new task from the header and hides it while drafting', () => {
    const tree = renderPane(el, model());
    expect(byKey(tree, 'new-task')).toBeDefined();
    expect(byKey(renderPane(el, model({ draft })), 'new-task')).toBeUndefined();
  });

  it('draws the draft form with title, priority and open states only', () => {
    const tree = renderPane(el, model({ draft }));
    expect(byKey(tree, 'new-title')?.props).toMatchObject({
      value: 'Draft title',
      autoFocus: true,
    });
    const priority = byKey(tree, 'new-priority')?.props;
    expect(priority?.value).toBe('P2');
    const values = (options: unknown) => (options as { value: string }[]).map((o) => o.value);
    expect(values(priority?.options)).toEqual(['P0', 'P1', 'P2', 'P3', 'P4']);
    expect(values(byKey(tree, 'new-state')?.props.options)).toEqual([
      'Backlog',
      'Next',
      'In Progress',
    ]);
    expect(byKey(tree, 'task-TASK-001')).toBeUndefined();
  });

  it('offers editing with Claude and shows the notice', () => {
    const tree = renderPane(el, model({ detail: openTask, notice: 'Describe the change.' }));
    expect(byKey(tree, 'edit')).toBeDefined();
    expect(texts(tree)).toContain('Describe the change.');
  });

  it('keeps the mobile surface read-only', () => {
    const tree = renderPane(el, model({ surface: 'mobile', detail: openTask, draft }));
    expect(byKey(tree, 'new-task')).toBeUndefined();
    expect(byKey(tree, 'new-title')).toBeUndefined();
    expect(byKey(tree, 'move-done')).toBeUndefined();
    expect(byKey(tree, 'start')).toBeUndefined();
    expect(byKey(tree, 'edit')).toBeUndefined();
  });
});

describe('deferred states', () => {
  it('says a counted but unread state is loading instead of empty', () => {
    const deferred = { ...BOARD, deferredStates: ['Done'] };
    const tree = renderPane(el, model({ board: deferred, tab: 'Done' }));
    expect(texts(tree)).toContain('Loading Done…');
    expect(texts(tree)).not.toContain('No tasks in Done.');
  });
});
