export interface Extent {
  top: number;
  bottom: number;
}

const GAP_PX = 2;
const EMPTY_ZONE_INSET_PX = 4;

export function insertIndexAt(cards: readonly Extent[], y: number): number {
  const below = cards.findIndex(({ top, bottom }) => y < (top + bottom) / 2);
  return below === -1 ? cards.length : below;
}

export function indicatorTopAt(zone: Extent, cards: readonly Extent[], index: number): number {
  const next = cards[index];
  if (next) return next.top - GAP_PX;
  const last = cards.at(-1);
  return last ? last.bottom + GAP_PX : zone.top + EMPTY_ZONE_INSET_PX;
}
