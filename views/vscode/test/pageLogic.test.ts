import { describe, expect, it } from 'vitest';
import { collapsedAtFirst, parseCollapsed, withToggled } from '../src/pages/collapsedColumns.js';
import { indicatorTopAt, insertIndexAt } from '../src/pages/dropPosition.js';

describe('collapsed kanban columns', () => {
  it('starts a narrow board with only the active column open', () => {
    expect(collapsedAtFirst(['backlog', 'active', 'completed'])).toEqual(
      new Set(['backlog', 'completed']),
    );
  });

  it.each([
    ['nothing stored', null, []],
    ['a stored list', '["backlog"]', ['backlog']],
    ['something that is not a list', '{"a":1}', []],
    ['something that is not JSON', '{', []],
    ['entries that are not names', '["backlog", 3, null]', ['backlog']],
  ])('reads %s', (_case, stored, keys) => {
    expect([...parseCollapsed(stored)]).toEqual(keys);
  });

  it.each([
    ['collapses an open column', ['a'], ['a', 'b']],
    ['opens a collapsed one', ['a', 'b'], ['a']],
  ])('%s', (_case, before, after) => {
    expect([...withToggled(new Set(before), 'b')]).toEqual(after);
  });
});

describe('where a dragged card lands', () => {
  const zone = { top: 100, bottom: 300 };
  const cards = [
    { top: 100, bottom: 140 },
    { top: 150, bottom: 190 },
  ];

  it.each([
    ['above the middle of the first card', 110, 0],
    ['below the middle of the first card', 130, 1],
    ['below every card', 280, 2],
  ])('%s', (_case, y, index) => {
    expect(insertIndexAt(cards, y)).toBe(index);
  });

  it.each([
    ['over the card it goes before', cards, 1, 148],
    ['under the last card when it goes last', cards, 2, 192],
    ['at the top of an empty group', [], 0, 104],
  ])('draws the line %s', (_case, others, index, top) => {
    expect(indicatorTopAt(zone, others, index)).toBe(top);
  });
});
