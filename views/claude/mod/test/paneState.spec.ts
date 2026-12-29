import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_STATES } from '../../../../src/core/model/state.js';
import type { BoardInput, PaneState } from '../src/paneState.js';
import {
  INITIAL_STATE,
  boardLocated,
  boardMissing,
  boardRead,
  dismissAsked,
  dismissFailed,
  draftChanged,
  draftCreated,
  draftStarted,
  noticed,
  paneClosed,
  setUpHidden,
  shownInFull,
  tabSelected,
  taskOpened,
} from '../src/paneState.js';

const NOW = new Date('2026-12-29T10:00:00Z');

function boardWith(files: Record<string, string>): BoardInput {
  const texts = Object.entries(files).map(
    ([file, id]) => [file, `# X\n\n## ${id}: Task\n**Priority:** P1\n\n---\n`] as const,
  );
  return { states: DEFAULT_STATES, texts: new Map(texts), root: '/work' };
}

describe('the state of the pane', () => {
  let open: PaneState;

  beforeEach(() => {
    const located = boardLocated(INITIAL_STATE, '/work', '/work|/work');
    const read = boardRead(located, boardWith({ 'NEXT.md': 'TASK-001' }), NOW);
    open = taskOpened(read, { id: 'TASK-001', state: 'Next' });
  });

  describe('when the board is read again', () => {
    it('keeps the open task open', () => {
      const next = boardRead(open, boardWith({ 'NEXT.md': 'TASK-001' }), NOW);

      expect(next.detail).toMatchObject({ id: 'TASK-001', state: 'Next' });
    });

    it('closes a task that is gone', () => {
      const next = boardRead(open, boardWith({}), NOW);

      expect(next.detail).toBeNull();
    });

    it('opens a task it was waiting for once it is there', () => {
      // Arrange
      const waiting = draftCreated(draftStarted(open), 'Backlog', 'TASK-002');
      const stillWithout = boardRead(waiting, boardWith({}), NOW);

      // Act
      const next = boardRead(stillWithout, boardWith({ 'BACKLOG.md': 'TASK-002' }), NOW);

      // Assert
      expect(stillWithout.detail).toBeNull();
      expect(next).toMatchObject({ detail: { id: 'TASK-002' }, awaitedDetail: null });
    });
  });

  describe('when the session moves to another folder', () => {
    it('forgets the old board, its open task and the states shown in full', () => {
      const next = boardLocated(shownInFull(open, 'Next'), '/other', '/other|/other');

      expect(next).toMatchObject({ board: null, detail: null, signature: null });
      expect(next.shownWhole.size).toBe(0);
    });

    it('keeps everything while the board is the same one', () => {
      const next = boardLocated(open, '/work', '/work/src|/work');

      expect(next).toEqual({ ...open, searchedFrom: '/work/src|/work' });
    });
  });

  describe('without a board', () => {
    it('asks again about hiding the offer only in another folder', () => {
      const asked = dismissAsked(boardMissing(open, '/a', false));

      expect(boardMissing(asked, '/a', false).setUp.isConfirmingDismiss).toBe(true);
      expect(boardMissing(asked, '/b', false).setUp.isConfirmingDismiss).toBe(false);
    });

    it('forgets an earlier failure once the offer is hidden', () => {
      const failing = dismissFailed(dismissAsked(open), 'disk full');

      expect(setUpHidden(failing, '/a', true).setUp).toEqual({
        folder: '/a',
        isDismissed: true,
        isConfirmingDismiss: false,
        failure: null,
      });
    });
  });

  it('says so when the pressed task is no longer on the board', () => {
    const next = taskOpened(open, { id: 'TASK-009', state: 'Next' });

    expect(next.detail).toBeNull();
    expect(next.error).toContain('TASK-009');
  });

  it('leaves the open task and the notice behind when another tab is chosen', () => {
    const next = tabSelected(noticed(open, 'Created TASK-001 in Next.'), 'Done');

    expect(next).toMatchObject({ tab: 'Done', detail: null, notice: null });
  });

  it('opens with its tasks capped again after it was closed', () => {
    const next = paneClosed(shownInFull(open, 'Next'));

    expect(next.shownWhole.size).toBe(0);
    expect(next.detail).toBeNull();
  });

  it('ignores typing that arrives after the draft is gone', () => {
    expect(draftChanged(open, { title: 'late' })).toBe(open);
  });
});
