/**
 * Days, times and the words for them: the calendar of lib/deadlines.ts and the
 * formatting of lib/format.ts.
 *
 * Production stores UTC instants and reads them on the firm's local clock
 * through Intl. The miniature's clock already is that local wall clock, so an
 * instant here is "2026-12-10T09:04" and its day is its first ten characters.
 * The words are written out by hand, in production's shapes, so they never
 * depend on the visitor's browser or time zone.
 */

/** A day on the firm's calendar, "2026-12-14". */
export type Day = string;
/** A moment on the firm's wall clock, "2026-12-10T09:04". */
export type Instant = string;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MINUTES_PER_DAY = 24 * 60;

const pad = (n: number) => String(n).padStart(2, "0");
const toUtc = (day: Day) => new Date(`${day}T00:00:00Z`);
const fromUtc = (date: Date): Day => date.toISOString().slice(0, 10);
const minutesOf = (instant: Instant) => Date.parse(`${instant}:00Z`) / 60_000;
const monthOf = (date: Date) => MONTHS[date.getUTCMonth()] ?? "";

/** The day an instant falls on (deadlines.ts, dayOf). */
export function dayOf(instant: Instant): Day {
  return instant.slice(0, 10);
}

/** The day a form or Claude gave, if it is a real one; otherwise null (deadlines.ts, parseDay). */
export function parseDay(value: unknown): Day | null {
  if (typeof value !== "string") return null;
  const match = DAY.exec(value.trim());
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return fromUtc(date) === match[0] ? match[0] : null;
}

/** deadlines.ts, daysBetween. */
export function daysBetween(from: Day, to: Day): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

/**
 * `n` working days after `day`, or before it when `n` is negative
 * (deadlines.ts, addWorkingDays). Working days are Monday to Friday: the
 * register does not know public holidays.
 */
export function addWorkingDays(day: Day, n: number): Day {
  const date = toUtc(day);
  const step = n < 0 ? -1 : 1;
  for (let left = Math.abs(n); left > 0; ) {
    date.setUTCDate(date.getUTCDate() + step);
    const weekday = date.getUTCDay();
    if (weekday !== 0 && weekday !== 6) left -= 1;
  }
  return fromUtc(date);
}

/**
 * The miniature's clock: an instant `minutes` later, kept inside its day, so
 * the fixed "today" never runs out however many buttons are pressed.
 */
export function later(instant: Instant, minutes: number): Instant {
  const now = Number(instant.slice(11, 13)) * 60 + Number(instant.slice(14, 16));
  const next = Math.min(now + minutes, MINUTES_PER_DAY - 1);
  return `${dayOf(instant)}T${pad(Math.floor(next / 60))}:${pad(next % 60)}`;
}

/** "Wed 10 Dec", with the year once it is not this one (deadlines.ts, formatDue). */
export function formatDue(day: Day, now: Instant): string {
  const date = toUtc(day);
  const said = `${WEEKDAYS[date.getUTCDay()] ?? ""} ${date.getUTCDate()} ${monthOf(date)}`;
  return day.slice(0, 4) === now.slice(0, 4) ? said : `${said} ${day.slice(0, 4)}`;
}

/** "16 Nov", or "16 Nov 2025" once the year is no longer the current one (format.ts, formatDay). */
export function formatDay(instant: Instant | null | undefined, now: Instant): string {
  if (!instant) return "";
  const date = toUtc(dayOf(instant));
  const said = `${date.getUTCDate()} ${monthOf(date)}`;
  return instant.slice(0, 4) === now.slice(0, 4) ? said : `${said} ${instant.slice(0, 4)}`;
}

/** "10 Dec 2026, 9:04 am" (format.ts, formatDateTime). */
export function formatDateTime(instant: Instant | null | undefined): string {
  if (!instant) return "";
  const date = toUtc(dayOf(instant));
  const hour = Number(instant.slice(11, 13));
  const clock = `${hour % 12 === 0 ? 12 : hour % 12}:${instant.slice(14, 16)} ${hour < 12 ? "am" : "pm"}`;
  return `${date.getUTCDate()} ${monthOf(date)} ${date.getUTCFullYear()}, ${clock}`;
}

/** "2026-11-16 10:12", for spreadsheets (format.ts, formatSortable). */
export function formatSortable(instant: Instant | null | undefined): string {
  return instant ? instant.replace("T", " ") : "";
}

/** format.ts, daysSince. */
export function daysSince(instant: Instant | null | undefined, now: Instant): number {
  if (!instant) return 0;
  return Math.max(0, Math.floor((minutesOf(now) - minutesOf(instant)) / MINUTES_PER_DAY));
}

/** format.ts, daysLabel. */
export function daysLabel(days: number): string {
  if (days === 0) return "today";
  return days === 1 ? "1 day" : `${days} days`;
}

/** "since today", "for 1 day", "for 3 days": how long something has been held (format.ts, waitingFor). */
export function waitingFor(instant: Instant | null | undefined, now: Instant): string {
  const days = daysSince(instant, now);
  return days === 0 ? "since today" : `for ${daysLabel(days)}`;
}

/** "18 KB" (format.ts, formatBytes). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
