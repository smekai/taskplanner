import { z } from 'zod';
import { isValidCron } from '../../src/core/util/cron.js';
import { parseTimestamp } from '../../src/core/util/time.js';

const REPEATS_FORMAT =
  'a 5-field cron expression in UTC (minute hour day-of-month month day-of-week), such as "0 7 * * *", or one of @hourly, @daily, @weekly, @monthly, @yearly';

export const REPEATS_INPUT_DESCRIPTION = `Schedule that makes this a recurring task: ${REPEATS_FORMAT}. A recurring task never moves to Done; record each run with taskplanner_record_run.`;

export const PRIORITY_INPUT = z.enum(['P0', 'P1', 'P2', 'P3', 'P4']);

export const WORKSPACE_ROOT_INPUT = z
  .string()
  .trim()
  .min(1)
  .optional()
  .describe(
    'Absolute path to the active repository workspace. Only this folder and its parents are searched for .tasks/; without a board there the call fails. Always pass the current workspace root when known; Codex launches plugin MCP servers from the plugin cache.',
  );

export const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

export const ADD_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

export const MODIFY_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
} as const;

export function invalidFieldReason(
  repeats: string | undefined,
  waitingUntil: string | undefined,
): string | undefined {
  if (repeats && !isValidCron(repeats)) {
    return `Repeats "${repeats}" is not ${REPEATS_FORMAT}.`;
  }
  if (waitingUntil && !parseTimestamp(waitingUntil)) {
    return `Waiting until "${waitingUntil}" is not a date such as 2026-12-31.`;
  }
  return undefined;
}
