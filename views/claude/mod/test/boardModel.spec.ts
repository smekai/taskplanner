import { describe, expect, it } from 'vitest';
import type { BoardSnapshot } from '../src/boardModel.js';
import {
  boardDigestText,
  boardSignature,
  describeError,
  ancestorDirs,
  isOwnPlugin,
  createdTaskId,
  editPrompt,
  newTaskStates,
  startDraft,
  joinPath,
  moveKey,
  tabKey,
  moveTargetForKey,
  moveTargets,
  pickTab,
  pressAction,
  shouldRefreshAfterTool,
  slug,
  supportsTextScale,
  taskBody,
  taskMarkdown,
  boardDueCount,
  startPrompt,
  truncate,
  setUpDismissedKey,
  setUpBandToolText,
} from '../src/boardModel.js';

describe('setUpBandToolText', () => {
  it('says what changed in which folder', () => {
    expect(setUpBandToolText(false, '/a', false)).toBe(
      'The TaskPlanner setup band is hidden in /a for good; ask to show it again any time.',
    );
    expect(setUpBandToolText(true, '/a', false)).toBe(
      'The TaskPlanner setup band shows again in /a.',
    );
  });

  it('explains that a folder with a board shows tasks, not setup', () => {
    expect(setUpBandToolText(true, '/a', true)).toMatch(/already has a board/);
  });
});

describe('setUpDismissedKey', () => {
  it('gives every folder a key of its own', () => {
    expect(setUpDismissedKey('/a')).toBe('setupDismissed:/a');
    expect(setUpDismissedKey('/a')).not.toBe(setUpDismissedKey('/b'));
  });
});
import { Priority } from '../../../../src/core/model/task.js';

function task(id: string, title = 'A task') {
  return { id, title, priority: Priority.P2, tags: [], description: '', due: false };
}

function board(counts: Record<string, number>): BoardSnapshot {
  return {
    workspaceRoot: '/work',
    states: Object.entries(counts).map(([name, count]) => ({
      name,
      tasks: Array.from({ length: count }, (_, index) => task(`${name}-${index}`)),
      totalCount: count,
      hasMore: false,
    })),
    dueCounts: {},
  };
}

const STANDARD = { Backlog: 2, Next: 0, 'In Progress': 0, Done: 4, Rejected: 0 };

describe('boardDigestText', () => {
  it('counts every state and lists In Progress then Next', () => {
    const snapshot = board({ Backlog: 1, Next: 1, 'In Progress': 1 });
    expect(boardDigestText(snapshot)).toBe(
      'Backlog 1 · Next 1 · In Progress 1\n- In Progress: In Progress-0 P2 A task\n- Next: Next-0 P2 A task',
    );
  });
});

describe('taskMarkdown and taskBody', () => {
  const record = {
    id: 'TASK-001',
    title: 'Title',
    state: 'Next',
    priority: 'P1',
    tags: ['ui', 'feature'],
    assignee: 'Ann',
    description: 'Body text.',
    plan: '- Step one',
  };

  it('renders the heading, meta line, description and plan', () => {
    expect(taskMarkdown(record)).toBe(
      [
        '## TASK-001: Title',
        '**Priority:** P1 · **State:** Next · **Tags:** ui, feature · **Assignee:** Ann',
        'Body text.',
        '### Plan\n\n- Step one',
      ].join('\n\n'),
    );
  });

  it('keeps only the description and plan for the body', () => {
    expect(taskBody(record)).toBe('Body text.\n\n### Plan\n\n- Step one');
    expect(taskBody({ id: 'TASK-2' })).toBe('');
  });
});

describe('a recurring task in the pane model', () => {
  const recurring = {
    id: 'TASK-010',
    title: 'Daily watch',
    state: 'Recurring',
    priority: 'P1',
    repeats: '0 7 * * *',
    lastRun: '2026-11-25 07:12',
    description: 'Check the stores.',
    runs: ['2026-11-25 07:12 — ok', '2026-11-24 07:05 — late'],
  };

  it('shows the schedule and the last run in the meta line', () => {
    expect(taskMarkdown(recurring)).toContain(
      '**Repeats (UTC):** 0 7 * * * · **Last run:** 2026-11-25 07:12',
    );
  });

  it('ends the body with the run history, newest first', () => {
    expect(taskBody(recurring)).toBe(
      'Check the stores.\n\n### Runs\n\n- 2026-11-25 07:12 — ok\n- 2026-11-24 07:05 — late',
    );
  });

  it('asks for a run and a recorded result instead of the In Progress workflow', () => {
    const detail = {
      id: 'TASK-010',
      title: 'Daily watch',
      state: 'Recurring',
      priority: 'P1',
      tags: [],
      repeats: '0 7 * * *',
      text: '',
      body: '',
    };

    expect(startPrompt(detail)).toBe(
      'Run recurring task TASK-010 (Daily watch) now, then record the result with taskplanner_record_run. Do not move it to Done.',
    );
  });

  it('adds up the due counts of every state', () => {
    const snapshot = { ...board({ Recurring: 3, Next: 1 }), dueCounts: { Recurring: 2, Next: 1 } };

    expect(boardDueCount(snapshot)).toBe(3);
  });
});

describe('own-plugin checks', () => {
  // The directory installs the plugin under its own marketplace id, so any marketplace counts;
  // the check only routes pane presses and grants no permission.
  it('recognises this plugin by name or by any marketplace id', () => {
    expect(isOwnPlugin('taskplanner')).toBe(true);
    expect(isOwnPlugin('taskplanner@refined-taskplanner')).toBe(true);
    expect(isOwnPlugin('taskplanner@claude-plugins-official')).toBe(true);
    expect(isOwnPlugin('taskplanner@')).toBe(false);
    expect(isOwnPlugin('taskplanner-extra')).toBe(false);
    expect(isOwnPlugin('taskplanner-extra@refined-taskplanner')).toBe(false);
    expect(isOwnPlugin('engine')).toBe(false);
  });
});

describe('new tasks', () => {
  it('offers only open states and starts the draft in Backlog', () => {
    expect(newTaskStates(board(STANDARD))).toEqual(['Backlog', 'Next', 'In Progress']);
    expect(newTaskStates(null)).toEqual([]);
    expect(startDraft(board(STANDARD))).toEqual({ title: '', priority: 'P2', state: 'Backlog' });
    expect(startDraft(board({ Todo: 0, Doing: 0 })).state).toBe('Todo');
  });

  // The form collects no schedule, and a task in Recurring without one is refused by create.
  it('does not offer Recurring, which needs a schedule the form does not ask for', () => {
    expect(newTaskStates(board({ ...STANDARD, Recurring: 1 }))).toEqual([
      'Backlog',
      'Next',
      'In Progress',
    ]);
  });

  it('reads the new task ID from structured content, JSON text or plain text', () => {
    expect(
      createdTaskId({
        content: [],
        isError: false,
        structuredContent: { task: { id: 'TASK-071' } },
      }),
    ).toBe('TASK-071');
    expect(
      createdTaskId({
        content: [{ type: 'text', text: '{"task":{"id":"TASK-072"}}' }],
        isError: false,
      }),
    ).toBe('TASK-072');
    expect(
      createdTaskId({
        content: [{ type: 'text', text: 'Created TASK-073: Title [P2] in Backlog' }],
        isError: false,
      }),
    ).toBe('TASK-073');
    expect(createdTaskId({ content: [], isError: false })).toBeNull();
  });

  it('drafts an edit request for Claude', () => {
    const detail = {
      id: 'TASK-9',
      title: 'Pane',
      state: 'Next',
      priority: 'P2',
      tags: [],
      text: '',
      body: '',
    };
    expect(editPrompt(detail)).toBe('Update TASK-9 (Pane): ');
  });
});

describe('describeError', () => {
  it('explains a permission refusal', () => {
    const summary = describeError(
      '$.mcp.call(...) refused: the auto mode classifier gave no verdict',
    );
    expect(summary.title).toBe('Claude Code did not allow the change.');
    expect(summary.detail).toMatch(/^Allow the TaskPlanner move and create tools/);
    expect(summary.detail).toMatch(/classifier gave no verdict$/);
  });

  it('keeps any other message as the detail', () => {
    expect(describeError('.tasks/config.json is not valid JSON.')).toEqual({
      title: 'Something went wrong with the board.',
      detail: '.tasks/config.json is not valid JSON.',
    });
  });
});

describe('pickTab', () => {
  it('keeps a tab that still exists', () => {
    expect(pickTab(board(STANDARD), 'Done')).toBe('Done');
  });

  it('prefers In Progress, then Next, then Backlog, by which has tasks', () => {
    expect(pickTab(board({ ...STANDARD, 'In Progress': 1 }), null)).toBe('In Progress');
    expect(pickTab(board({ ...STANDARD, Next: 1 }), null)).toBe('Next');
    expect(pickTab(board(STANDARD), 'Gone')).toBe('Backlog');
  });

  it('falls back to the first preferred state, then the first state', () => {
    expect(pickTab(board({ Backlog: 0, Next: 0, 'In Progress': 0 }), null)).toBe('In Progress');
    expect(pickTab(board({ Todo: 0, Shipped: 0 }), null)).toBe('Todo');
    expect(pickTab({ states: [], workspaceRoot: null, dueCounts: {} }, null)).toBeNull();
  });
});

describe('moveTargets', () => {
  it('offers every other state in board order', () => {
    expect(moveTargets(board(STANDARD), { state: 'Next' })).toEqual([
      'Backlog',
      'In Progress',
      'Done',
      'Rejected',
    ]);
  });

  const WITH_RECURRING = board({ ...STANDARD, Recurring: 1 });

  it('offers Recurring only to a task that has a schedule', () => {
    expect(moveTargets(WITH_RECURRING, { state: 'Next' })).not.toContain('Recurring');
    expect(moveTargets(WITH_RECURRING, { state: 'Next', repeats: '@daily' })).toContain(
      'Recurring',
    );
  });

  it('does not offer a recurring task the states of finite work', () => {
    expect(moveTargets(WITH_RECURRING, { state: 'Recurring', repeats: '@daily' })).toEqual([
      'Backlog',
      'Next',
      'Rejected',
    ]);
  });

  it('maps a move button key back to its state', () => {
    expect(moveKey(board(STANDARD), 'In Progress')).toBe('move-in-progress');
    expect(moveTargetForKey(board(STANDARD), { state: 'Next' }, 'move-in-progress')).toBe(
      'In Progress',
    );
    expect(moveTargetForKey(board(STANDARD), { state: 'Next' }, 'move-next')).toBeNull();
    expect(moveTargetForKey(board(STANDARD), { state: 'Next' }, 'tab-backlog')).toBeNull();
  });
});

describe('pressAction', () => {
  it.each([
    ['tab-in-progress', { kind: 'tab', state: 'In Progress' }],
    ['task-Done-3', { kind: 'open', id: 'Done-3', state: 'Done' }],
    ['show-all', { kind: 'showAll' }],
    ['retry', { kind: 'refresh' }],
    ['create-task', { kind: 'create' }],
    ['taskplanner-set-up', { kind: 'setUp' }],
    ['taskplanner-start', { kind: 'startFocus' }],
    ['taskplanner-set-up-hide', { kind: 'confirmDismiss' }],
  ])('routes the pane and band key %s to its action', (key, action) => {
    expect(pressAction(key, board(STANDARD), null)).toEqual(action);
  });

  it('routes a move key only while a task is open, and never to its own state', () => {
    expect(pressAction('move-done', board(STANDARD), { state: 'Backlog' })).toEqual({
      kind: 'move',
      target: 'Done',
    });
    expect(pressAction('move-done', board(STANDARD), null)).toBeNull();
    expect(pressAction('move-backlog', board(STANDARD), { state: 'Backlog' })).toBeNull();
  });

  it('gives states whose names slug alike keys of their own, so each press reaches its state', () => {
    const colliding = board({ 'QA / Review': 0, 'QA Review': 0, Готово: 0, Отказ: 0 });
    const keys = colliding.states.map((state) => tabKey(colliding, state.name));

    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.map((key) => pressAction(key, colliding, null))).toEqual(
      colliding.states.map((state) => ({ kind: 'tab', state: state.name })),
    );
    expect(pressAction(moveKey(colliding, 'QA Review'), colliding, { state: 'Готово' })).toEqual({
      kind: 'move',
      target: 'QA Review',
    });
  });

  it('keeps readable keys for states whose slugs are unique', () => {
    expect(tabKey(board(STANDARD), 'In Progress')).toBe('tab-in-progress');
  });

  it('leaves keys it does not know, or tasks no longer on the board, to the element', () => {
    expect(pressAction('task-Backlog-9', board(STANDARD), null)).toBeNull();
    expect(pressAction('toString', board(STANDARD), null)).toBeNull();
    expect(pressAction('tab-backlog', null, null)).toBeNull();
  });
});

describe('shouldRefreshAfterTool', () => {
  it('refreshes after TaskPlanner writes from a project or a plugin server', () => {
    expect(shouldRefreshAfterTool('mcp__taskplanner__taskplanner_move', {})).toBe(true);
    expect(
      shouldRefreshAfterTool('mcp__plugin_taskplanner_taskplanner__taskplanner_create', {}),
    ).toBe(true);
    expect(shouldRefreshAfterTool('mcp__taskplanner__taskplanner_update', {})).toBe(true);
    expect(shouldRefreshAfterTool('mcp__taskplanner__taskplanner_record_run', {})).toBe(true);
  });

  it('ignores TaskPlanner reads', () => {
    expect(shouldRefreshAfterTool('mcp__taskplanner__taskplanner_list', {})).toBe(false);
    expect(shouldRefreshAfterTool('mcp__taskplanner__taskplanner_board_visual', {})).toBe(false);
  });

  it('refreshes after a file edit under .tasks/ on either path style', () => {
    expect(shouldRefreshAfterTool('Edit', { file_path: '/repo/.tasks/BACKLOG.md' })).toBe(true);
    expect(shouldRefreshAfterTool('Write', { file_path: 'C:\\repo\\.tasks\\NEXT.md' })).toBe(true);
    expect(shouldRefreshAfterTool('Edit', { file_path: '/repo/src/tasks.ts' })).toBe(false);
    expect(shouldRefreshAfterTool('Read', { file_path: '/repo/.tasks/BACKLOG.md' })).toBe(false);
  });
});

describe('boardSignature', () => {
  it('ignores listing order and changes with size or time', () => {
    const a = { name: 'A.md', size: 1, mtimeMs: 10 };
    const b = { name: 'B.md', size: 2, mtimeMs: 20 };
    expect(boardSignature([b, a])).toBe(boardSignature([a, b]));
    expect(boardSignature([a, { ...b, mtimeMs: 21 }])).not.toBe(boardSignature([a, b]));
    expect(boardSignature([a, { ...b, size: 3 }])).not.toBe(boardSignature([a, b]));
  });
});

describe('small helpers', () => {
  it('joins paths without doubling separators', () => {
    expect(joinPath('C:\\repo\\', '.tasks', 'config.json')).toBe('C:\\repo/.tasks/config.json');
    expect(joinPath('/repo', '.tasks')).toBe('/repo/.tasks');
  });

  it('truncates with an ellipsis only when needed', () => {
    expect(truncate('short', 10)).toBe('short');
    expect(truncate('a longer title', 8)).toBe('a longe…');
  });

  it('words the start prompt by state', () => {
    const detail = { id: 'TASK-9', title: 'Pane', priority: 'P2', tags: [], text: '', body: '' };
    expect(startPrompt({ ...detail, state: 'In Progress' })).toBe(
      'Continue TASK-9 (Pane) following the TaskPlanner workflow.',
    );
    expect(startPrompt({ ...detail, state: 'Backlog' })).toBe(
      'Work on TASK-9 (Pane) following the TaskPlanner workflow.',
    );
  });
});

describe('slug', () => {
  it('makes state names key-safe', () => {
    expect(slug('In Progress')).toBe('in-progress');
    expect(slug('  QA / Review ')).toBe('qa-review');
  });
});

describe('supportsTextScale', () => {
  it('turns on from the first engine verified to draw text sizes', () => {
    expect(supportsTextScale('2.1.299 (Claude Code)')).toBe(true);
    expect(supportsTextScale('2.1.300')).toBe(true);
    expect(supportsTextScale('2.2.0')).toBe(true);
    expect(supportsTextScale('2.1.299-dev.20261015.t101500.sha1a2b3c4')).toBe(true);
    expect(supportsTextScale('2.1.295')).toBe(false);
    expect(supportsTextScale('1.9.999')).toBe(false);
    expect(supportsTextScale('unknown')).toBe(false);
  });
});

describe('ancestorDirs', () => {
  it('walks a POSIX path up to the root', () => {
    expect(ancestorDirs('/repo/packages/app/')).toEqual([
      '/repo/packages/app',
      '/repo/packages',
      '/repo',
      '/',
    ]);
  });

  it('walks a Windows path up to the drive', () => {
    expect(ancestorDirs('C:\\Development\\repo\\sub')).toEqual([
      'C:\\Development\\repo\\sub',
      'C:\\Development\\repo',
      'C:\\Development',
      'C:',
    ]);
  });
});
