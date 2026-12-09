import { TZDate } from "@date-fns/tz";

// All scheduling is shown in the trainer's timezone (Europe/Prague by default).
// The database stores absolute instants; these helpers convert for display.

export const DEFAULT_TZ = "Europe/Prague";
export const APP_LOCALE = "en-GB"; // later: per user (en / ru / cs)

/** "YYYY-MM-DD" of an instant, as seen in the timezone. */
export function localDate(instant: Date | string, tz: string): string {
  const d = new TZDate(new Date(instant).getTime(), tz);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The instant of a local date and clock time ("2026-12-15", "09:30") in tz. */
export function toInstant(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(new TZDate(y, m - 1, d, hh, mm, 0, tz).getTime());
}

export function today(tz: string): string {
  return localDate(new Date(), tz);
}

/** Date arithmetic on "YYYY-MM-DD" strings (calendar days, no timezone). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** ISO weekday of a "YYYY-MM-DD": 1 = Monday ... 7 = Sunday. */
export function isoWeekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

export function startOfWeek(date: string): string {
  return addDays(date, 1 - isoWeekday(date));
}

export function isValidDate(s: string | undefined | null): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

export function fmtTime(instant: Date | string, tz: string): string {
  return new Intl.DateTimeFormat(APP_LOCALE, {
    timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(instant));
}

export function fmtTimeRange(start: string, end: string, tz: string): string {
  return `${fmtTime(start, tz)}–${fmtTime(end, tz)}`;
}

/** "Mon 15 Dec" for an instant in tz. */
export function fmtDayOfInstant(instant: Date | string, tz: string): string {
  return new Intl.DateTimeFormat(APP_LOCALE, {
    timeZone: tz, weekday: "short", day: "numeric", month: "short",
  }).format(new Date(instant));
}

/** "Mon 15 Dec, 14:00" */
export function fmtDateTime(instant: Date | string, tz: string): string {
  return `${fmtDayOfInstant(instant, tz)}, ${fmtTime(instant, tz)}`;
}

/** Formats a "YYYY-MM-DD" (calendar date, no timezone). */
export function fmtDate(
  date: string,
  opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" },
): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(APP_LOCALE, { ...opts, timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** "HH:MM" from a Postgres time value ("09:00:00"). */
export function hhmm(time: string): string {
  return time.slice(0, 5);
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** The instant n days before now, as ISO text. */
export function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString();
}
