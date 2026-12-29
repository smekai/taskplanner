const TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/;
const ZONED_ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|([+-])([01]\d|2[0-3]):([0-5]\d))$/;

const MS_PER_DAY = 86_400_000;
const MS_PER_MINUTE = 60_000;

type WallClock = [
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
];

export function parseTimestamp(value: string | undefined): Date | null {
  const text = value?.trim() ?? '';
  const zoned = ZONED_ISO_RE.exec(text);
  if (zoned) return parseZonedIso(zoned);
  const match = TIMESTAMP_RE.exec(text);
  if (!match) return null;
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0] = match
    .slice(1)
    .map((part) => Number(part ?? 0));
  return utcDate([year, month, day, hour, minute, 0]);
}

function parseZonedIso(match: RegExpExecArray): Date | null {
  const [
    year = 0,
    month = 0,
    day = 0,
    hour = 0,
    minute = 0,
    second = 0,
    ,
    offsetHours = 0,
    offsetMinutes = 0,
  ] = match.slice(1).map((part) => Number(part ?? 0));
  const wallClock = utcDate([year, month, day, hour, minute, second]);
  if (!wallClock) return null;
  const offsetSign = match[7] === '-' ? -1 : 1;
  const offset = offsetSign * (offsetHours * 60 + offsetMinutes);
  return new Date(wallClock.getTime() - offset * MS_PER_MINUTE);
}

function utcDate(parts: WallClock): Date | null {
  const [year, month, ...rest] = parts;
  const date = new Date(Date.UTC(year, month - 1, ...rest));
  const readBack = [
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
  ];
  return readBack.every((value, index) => value === parts[index]) ? date : null;
}

export function currentTimestamp(now = new Date()): string {
  return now.toISOString().replace('T', ' ').slice(0, 16);
}

export function currentDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function isWaiting(waitingUntil: string | undefined, now = new Date()): boolean {
  const until = parseTimestamp(waitingUntil);
  return until !== null && currentDate(until) > currentDate(now);
}

export function daysSince(value: string | undefined, now = new Date()): number | null {
  const then = parseTimestamp(value);
  return then === null ? null : (now.getTime() - then.getTime()) / MS_PER_DAY;
}
