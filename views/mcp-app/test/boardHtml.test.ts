import { describe, expect, it } from 'vitest';
import type { BoardLayout, TaskViewItem } from '../board/boardHtml.js';
import { boardHtml, taskDrawer } from '../board/boardHtml.js';
import { collapsedAtFirst, onlyExisting, withToggled } from '../board/collapsedStates.js';

const WIDE: BoardLayout = { isNarrow: false, collapsed: new Set(), showsEveryTask: false };
const MARKUP = '<img src=x onerror=alert(1)>';

function task(fields: Partial<TaskViewItem> = {}): TaskViewItem {
  return { id: 'TASK-001', title: 'Task', priority: 'P1', tags: [], description: '', ...fields };
}

function board(tasks: TaskViewItem[], totalCount = tasks.length) {
  return { states: [{ name: 'Next', tasks, totalCount, hasMore: totalCount > tasks.length }] };
}

describe('the board in MCP hosts', () => {
  // Board text comes from files anyone can edit, and it lands in innerHTML.
  it('shows markup in a task as text, on the card and in the drawer', () => {
    const hostile = task({ id: MARKUP, title: MARKUP, assignee: MARKUP, tags: [MARKUP] });

    expect(boardHtml(board([hostile]), WIDE)).not.toContain('<img');
    expect(taskDrawer(MARKUP, hostile, MARKUP)).not.toContain('<img');
  });

  it('offers the tasks it does not show, unless all were asked for', () => {
    const capped = board([task()], 3);

    expect(boardHtml(capped, WIDE)).toContain('Show 2 more');
    expect(boardHtml(capped, { ...WIDE, showsEveryTask: true })).not.toContain('more-pill');
  });

  it('hides the cards of a collapsed column only when the board is narrow', () => {
    const collapsed = new Set(['Next']);

    expect(boardHtml(board([task()]), { ...WIDE, collapsed })).toContain('TASK-001');
    expect(boardHtml(board([task()]), { ...WIDE, collapsed, isNarrow: true })).not.toContain(
      'TASK-001',
    );
  });
});

describe('collapsed columns of a narrow board', () => {
  it('start with the current work open', () => {
    expect([...collapsedAtFirst(['Backlog', 'Next', 'In Progress', 'Done'])]).toEqual([
      'Backlog',
      'Done',
    ]);
  });

  it('forget a state that left the board', () => {
    expect([...onlyExisting(new Set(['Backlog', 'Gone']), ['Backlog', 'Next'])]).toEqual([
      'Backlog',
    ]);
  });

  it('open and close one at a time', () => {
    const opened = withToggled(new Set(['Backlog', 'Done']), 'Done');

    expect([...opened]).toEqual(['Backlog']);
    expect([...withToggled(opened, 'Done')]).toEqual(['Backlog', 'Done']);
  });
});
