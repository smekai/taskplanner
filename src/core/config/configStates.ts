import type { TaskState } from '../model/state.js';
import { DEFAULT_STATES } from '../model/state.js';

export type ConfigReport = (message: string) => void;

function hasText(value: object, key: string): boolean {
  if (!(key in value)) return false;
  const text = Reflect.get(value, key);
  if (typeof text !== 'string') return false;
  return text.length > 0;
}

function isUsableState(value: unknown): value is TaskState {
  if (!value || typeof value !== 'object') return false;
  if (!hasText(value, 'name') || !hasText(value, 'fileName')) return false;
  return 'order' in value && typeof value.order === 'number' && Number.isFinite(value.order);
}

export function normalizeStates(value: unknown, report: ConfigReport): TaskState[] {
  if (!Array.isArray(value)) {
    report(`"states" must be an array of {name, fileName, order}; using the default board.`);
    return [...DEFAULT_STATES];
  }

  const normalized: TaskState[] = [];
  for (const entry of value) {
    if (isUsableState(entry)) {
      normalized.push({ name: entry.name, fileName: entry.fileName, order: entry.order });
      continue;
    }

    let name: unknown;
    if (typeof entry === 'string') name = entry;
    else if (!entry || typeof entry !== 'object' || !('name' in entry)) name = undefined;
    else name = entry.name;
    const known = DEFAULT_STATES.find((s) => s.name === name);
    if (known) {
      report(`State "${known.name}" was malformed in config.json; restored from the defaults.`);
      normalized.push({ ...known });
      continue;
    }

    report(
      `Unusable entry in "states": ${JSON.stringify(entry)}. Using the default board instead.`,
    );
    return [...DEFAULT_STATES];
  }

  if (normalized.length === 0) {
    report(`"states" was empty; using the default board.`);
    return [...DEFAULT_STATES];
  }
  return normalized;
}
