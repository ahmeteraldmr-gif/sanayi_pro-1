export const DEFAULT_BRANCH_TIMEZONE = "Europe/Istanbul";

export type ZonedDateTimeParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateStr: string;
  timeStr: string;
  wallClock: string;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
};

const NAIVE_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

const EXPLICIT_TZ_RE = /(?:Z|[+-]\d{2}:?\d{2})$/i;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

function readDatePartsInZone(date: Date, timeZone: string) {
  const parts = getPartsFormatter(timeZone).formatToParts(date);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number(part.value);
    }
  }
  const year = map.year;
  const month = map.month;
  const day = map.day;
  const hour = map.hour === 24 ? 0 : map.hour;
  const minute = map.minute;
  const second = map.second;
  return { year, month, day, hour, minute, second };
}

/**
 * Converts a calendar date + clock time in an IANA timezone to the exact UTC Date,
 * using Intl.DateTimeFormat offset resolution rather than fixed numeric offsets.
 */
export function zonedWallClockToDate(
  dateStr: string,
  timeStr = "00:00",
  timeZone = DEFAULT_BRANCH_TIMEZONE,
): Date | null {
  const match = `${dateStr}T${timeStr}`.match(NAIVE_DATETIME_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4] ?? "0");
  const minute = Number(match[5] ?? "0");
  const second = Number(match[6] ?? "0");

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const p1 = readDatePartsInZone(new Date(utcGuess), timeZone);
  const z1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second);
  let candidate = utcGuess - (z1 - utcGuess);

  // Second pass settles DST boundaries where offset changes between utcGuess and candidate.
  const p2 = readDatePartsInZone(new Date(candidate), timeZone);
  const z2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second);
  candidate = candidate - (z2 - utcGuess);

  const check = readDatePartsInZone(new Date(candidate), timeZone);
  if (
    check.year !== year ||
    check.month !== month ||
    check.day !== day ||
    check.hour !== hour ||
    check.minute !== minute
  ) {
    return null;
  }
  return new Date(candidate);
}

/**
 * Parses an instant (Date, ISO string with Z/offset) OR a naive branch wall-clock string
 * ("YYYY-MM-DDTHH:mm") and returns the exact UTC Date.
 */
export function parseZonedDateTime(
  input: Date | string,
  timeZone = DEFAULT_BRANCH_TIMEZONE,
): Date | null {
  if (input instanceof Date) {
    return Number.isFinite(input.getTime()) ? input : null;
  }
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (EXPLICIT_TZ_RE.test(trimmed)) {
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? new Date(ms) : null;
  }

  const match = trimmed.match(NAIVE_DATETIME_RE);
  if (match) {
    const datePart = `${match[1]}-${match[2]}-${match[3]}`;
    const timePart = `${match[4] ?? "00"}:${match[5] ?? "00"}:${match[6] ?? "00"}`;
    return zonedWallClockToDate(datePart, timePart, timeZone);
  }

  const fallbackMs = Date.parse(trimmed);
  return Number.isFinite(fallbackMs) ? new Date(fallbackMs) : null;
}

export function toZonedIsoString(
  input: Date | string,
  timeZone = DEFAULT_BRANCH_TIMEZONE,
): string | null {
  const date = parseZonedDateTime(input, timeZone);
  return date ? date.toISOString() : null;
}

export function getZonedParts(
  input: Date | string,
  timeZone = DEFAULT_BRANCH_TIMEZONE,
): ZonedDateTimeParts | null {
  const date = parseZonedDateTime(input, timeZone);
  if (!date) return null;
  const p = readDatePartsInZone(date, timeZone);
  const dateStr = `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  const timeStr = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
  const dayOfWeek = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  return {
    ...p,
    dateStr,
    timeStr,
    wallClock: `${dateStr}T${timeStr}`,
    dayOfWeek,
  };
}

export function getTodayDateStrInZone(
  timeZone = DEFAULT_BRANCH_TIMEZONE,
  now: Date = new Date(),
): string {
  return getZonedParts(now, timeZone)?.dateStr ?? now.toISOString().slice(0, 10);
}

/**
 * Checks whether a timestamp falls on the same calendar date as `now` in the
 * given branch timezone (default `Europe/Istanbul`), preventing UTC midnight skew.
 */
export function isSameDayInZone(
  input: Date | string | null | undefined,
  now: Date = new Date(),
  timeZone = DEFAULT_BRANCH_TIMEZONE,
): boolean {
  if (!input) return false;
  const inputParts = getZonedParts(input, timeZone);
  if (!inputParts) return false;
  return inputParts.dateStr === getTodayDateStrInZone(timeZone, now);
}

/**
 * Sums payment amounts whose timestamps belong to today's calendar day in the
 * branch timezone (`Europe/Istanbul` by default).
 */
export function getTodayCollectedAmount(
  payments: readonly { amount: number; at: string }[],
  now: Date = new Date(),
  timeZone = DEFAULT_BRANCH_TIMEZONE,
): number {
  return payments
    .filter((p) => isSameDayInZone(p.at, now, timeZone))
    .reduce((sum, p) => sum + p.amount, 0);
}

export function shiftCalendarDate(dateStr: string, deltaDays: number): string {
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays),
  );
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function getCalendarDateMeta(dateStr: string): {
  year: number;
  monthIndex: number; // 0..11
  dayNum: number;
  dayOfWeek: number; // 0..6
} {
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return { year: 2026, monthIndex: 0, dayNum: 1, dayOfWeek: 4 };
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const dayNum = Number(match[3]);
  const dayOfWeek = new Date(Date.UTC(year, monthIndex, dayNum)).getUTCDay();
  return { year, monthIndex, dayNum, dayOfWeek };
}

export function getWeekDates(anchorDateStr: string): string[] {
  const { dayOfWeek } = getCalendarDateMeta(anchorDateStr);
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const mondayStr = shiftCalendarDate(anchorDateStr, diffToMonday);
  return Array.from({ length: 7 }, (_, i) => shiftCalendarDate(mondayStr, i));
}

export function formatDateTimeInZone(
  input: Date | string,
  options: Intl.DateTimeFormatOptions,
  locale = "tr-TR",
  timeZone = DEFAULT_BRANCH_TIMEZONE,
): string {
  const date = parseZonedDateTime(input, timeZone);
  if (!date) return typeof input === "string" ? input : "";
  return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(date);
}
