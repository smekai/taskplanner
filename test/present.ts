import { expect } from 'vitest';

export function present<T>(value: T | null | undefined, what = 'value'): T {
  expect(value, `expected ${what}`).toBeDefined();
  expect(value, `expected ${what}`).not.toBeNull();
  if (value === undefined || value === null) throw new Error(`expected ${what}`);
  return value;
}
