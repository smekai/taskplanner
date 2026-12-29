import { parseTimestamp } from './time.js';

export interface CronSchedule {
  minutes: boolean[];
  hours: boolean[];
  daysOfMonth: boolean[];
  months: boolean[];
  daysOfWeek: boolean[];
  dayOfMonthRestricted: boolean;
  dayOfWeekRestricted: boolean;
}

interface FieldSpec {
  min: number;
  max: number;
  names?: readonly string[];
}

const MINUTE: FieldSpec = { min: 0, max: 59 };
const HOUR: FieldSpec = { min: 0, max: 23 };
const DAY_OF_MONTH: FieldSpec = { min: 1, max: 31 };
const MONTH: FieldSpec = {
  min: 1,
  max: 12,
  names: ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'],
};
const DAY_OF_WEEK: FieldSpec = {
  min: 0,
  max: 7,
  names: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
};

const FIELD_SPECS = [MINUTE, HOUR, DAY_OF_MONTH, MONTH, DAY_OF_WEEK];

interface Bounds {
  from: number;
  to: number;
}

const MACROS: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

// WHY: some schedules fire rarely (29 February skips 2100; a `*/n` day field ANDed with a weekday can skip decades), so the search spans the 28-year calendar cycle.
const SEARCH_DAYS = 366 * 29;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

function valueOf(token: string, spec: FieldSpec): number | undefined {
  if (/^\d+$/.test(token)) {
    const value = Number(token);
    return value >= spec.min && value <= spec.max ? value : undefined;
  }
  const index = spec.names?.indexOf(token.toUpperCase()) ?? -1;
  return index >= 0 ? index + (spec === MONTH ? 1 : 0) : undefined;
}

function boundsOf(range: string, isOpenEnded: boolean, spec: FieldSpec): Bounds | undefined {
  if (range === '*') return { from: spec.min, to: spec.max };
  const [low = '', high, ...extra] = range.split('-');
  const from = valueOf(low, spec);
  if (from === undefined || extra.length > 0) return undefined;
  if (high === undefined) return { from, to: isOpenEnded ? spec.max : from };
  const to = valueOf(high, spec);
  return to === undefined || from > to ? undefined : { from, to };
}

function valuesOf(item: string, spec: FieldSpec): number[] | undefined {
  const [, range, stepText] = /^([^/]+)(?:\/(\d+))?$/.exec(item) ?? [];
  const step = Number(stepText ?? 1);
  if (range === undefined || step < 1) return undefined;
  const bounds = boundsOf(range, stepText !== undefined, spec);
  if (!bounds) return undefined;
  const values: number[] = [];
  for (let value = bounds.from; value <= bounds.to; value += step) values.push(value);
  return values;
}

function parseField(field: string | undefined, spec: FieldSpec): boolean[] | undefined {
  const allowed = new Array<boolean>(spec.max + 1).fill(false);
  for (const item of (field ?? '').split(',')) {
    const values = valuesOf(item, spec);
    if (!values) return undefined;
    for (const value of values) allowed[value] = true;
  }
  return allowed;
}

function parsedFields(
  fields: string[],
): [boolean[], boolean[], boolean[], boolean[], boolean[]] | undefined {
  const [minutes, hours, daysOfMonth, months, daysOfWeek] = FIELD_SPECS.map((spec, index) =>
    parseField(fields[index], spec),
  );
  if (!minutes || !hours || !daysOfMonth || !months || !daysOfWeek) return undefined;
  return [minutes, hours, daysOfMonth, months, daysOfWeek];
}

export function parseCron(expression: string | undefined): CronSchedule | undefined {
  const trimmed = expression?.trim() ?? '';
  const fields = (MACROS[trimmed.toLowerCase()] ?? trimmed).split(/\s+/);
  if (fields.length !== FIELD_SPECS.length) return undefined;
  const parsed = parsedFields(fields);
  if (!parsed) return undefined;

  const [minutes, hours, daysOfMonth, months, daysOfWeek] = parsed;
  if (daysOfWeek[7]) daysOfWeek[0] = true;
  return {
    minutes,
    hours,
    daysOfMonth,
    months,
    daysOfWeek,
    dayOfMonthRestricted: !fields[2]?.startsWith('*'),
    dayOfWeekRestricted: !fields[4]?.startsWith('*'),
  };
}

export function isValidCron(expression: string | undefined): boolean {
  return parseCron(expression) !== undefined;
}

function dayMatches(schedule: CronSchedule, day: Date): boolean {
  if (!schedule.months[day.getUTCMonth() + 1]) return false;
  const byMonthDay = schedule.daysOfMonth[day.getUTCDate()] === true;
  const byWeekDay = schedule.daysOfWeek[day.getUTCDay()] === true;
  // WHY: cron's rule; when both day fields are restricted a day matching either one fires.
  if (schedule.dayOfMonthRestricted && schedule.dayOfWeekRestricted) return byMonthDay || byWeekDay;
  return byMonthDay && byWeekDay;
}

function lastAllowedAtOrBelow(allowed: boolean[], limit: number): number | undefined {
  for (let value = limit; value >= 0; value--) {
    if (allowed[value]) return value;
  }
  return undefined;
}

function lastFireOfDay(
  { hours, minutes }: CronSchedule,
  latestHour: number,
  latestMinute: number,
): number | undefined {
  const minuteNow = lastAllowedAtOrBelow(minutes, latestMinute);
  if (hours[latestHour] && minuteNow !== undefined) {
    return latestHour * MS_PER_HOUR + minuteNow * MS_PER_MINUTE;
  }
  const hour = lastAllowedAtOrBelow(hours, latestHour - 1);
  const minute = lastAllowedAtOrBelow(minutes, 59);
  if (hour === undefined || minute === undefined) return undefined;
  return hour * MS_PER_HOUR + minute * MS_PER_MINUTE;
}

export function previousFire(schedule: CronSchedule, now: Date): Date | undefined {
  const startOfToday = Math.floor(now.getTime() / MS_PER_DAY) * MS_PER_DAY;

  for (let back = 0; back <= SEARCH_DAYS; back++) {
    const dayStart = startOfToday - back * MS_PER_DAY;
    if (!dayMatches(schedule, new Date(dayStart))) continue;
    const fire =
      back === 0
        ? lastFireOfDay(schedule, now.getUTCHours(), now.getUTCMinutes())
        : lastFireOfDay(schedule, 23, 59);
    if (fire !== undefined) return new Date(dayStart + fire);
  }
  return undefined;
}

export function scheduleFiredSince(
  tasks: Iterable<{ repeats?: string }>,
  since: Date,
  now: Date,
): boolean {
  for (const task of tasks) {
    const schedule = parseCron(task.repeats);
    const fired = schedule ? previousFire(schedule, now) : undefined;
    if (fired !== undefined && fired.getTime() > since.getTime()) return true;
  }
  return false;
}

export function isDue(
  repeats: string | undefined,
  lastRun: string | undefined,
  now = new Date(),
): boolean {
  const schedule = parseCron(repeats);
  if (!schedule) return false;
  const fired = previousFire(schedule, now);
  if (!fired) return false;
  const last = parseTimestamp(lastRun);
  return last === null || fired.getTime() > last.getTime();
}
