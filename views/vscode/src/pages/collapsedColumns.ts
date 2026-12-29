export const ALWAYS_OPEN_COLUMN = 'active';

export function parseCollapsed(stored: string | null): Set<string> {
  try {
    const keys: unknown = JSON.parse(stored ?? '[]');
    return new Set(Array.isArray(keys) ? keys.filter((key) => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

export function collapsedAtFirst(columnKeys: readonly string[]): Set<string> {
  return new Set(columnKeys.filter((key) => key !== ALWAYS_OPEN_COLUMN));
}

export function withToggled(collapsed: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(collapsed);
  if (!next.delete(key)) next.add(key);
  return next;
}
