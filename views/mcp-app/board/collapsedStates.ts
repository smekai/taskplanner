const OPEN_AT_FIRST: readonly string[] = ['Next', 'In Progress'];

export function collapsedAtFirst(stateNames: readonly string[]): Set<string> {
  return new Set(stateNames.filter((name) => !OPEN_AT_FIRST.includes(name)));
}

export function onlyExisting(
  collapsed: ReadonlySet<string>,
  stateNames: readonly string[],
): Set<string> {
  return new Set(stateNames.filter((name) => collapsed.has(name)));
}

export function withToggled(collapsed: ReadonlySet<string>, stateName: string): Set<string> {
  const next = new Set(collapsed);
  if (!next.delete(stateName)) next.add(stateName);
  return next;
}
