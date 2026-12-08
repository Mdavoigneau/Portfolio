/* Formatting for the miniature's figures and times. The clock is fixed (data.NOW) and read at
   UTC+10, so nothing here depends on the visitor's time zone or locale. */

import { NOW } from "./data";
import { dayMonth } from "./logic";

export const money = (n: number) => `$${n.toFixed(2)}`;
export const two = (n: number) => n.toFixed(2);
/** Distances in a worked sum, to the metre, so each step can be redone from the one before. */
export const three = (n: number) => n.toFixed(3);
/** A price in c/L as the pump board shows it in dollars: 177.9 is $1.779. */
export const perLitre = (cpl: number) => `$${(cpl / 100).toFixed(3)}`;
export const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const ordinal = (n: number) => {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
  return `${n}${suffix}`;
};

const local = (iso: string) => new Date(Date.parse(iso) + 10 * 3600e3).toISOString();

/** The local day of a UTC time, as "2 Dec". */
export const localDay = (iso: string) => dayMonth(local(iso).slice(0, 10));

/** A feed time as the local clock reads it: "6:52 am" today, else the day, "1 Dec". */
export function feedTime(iso: string | undefined): string {
  if (!iso) return "";
  const t = local(iso);
  if (t.slice(0, 10) !== local(new Date(NOW).toISOString()).slice(0, 10)) return dayMonth(t.slice(0, 10));
  const h = Number(t.slice(11, 13));
  return `${h % 12 || 12}:${t.slice(14, 16)} ${h < 12 ? "am" : "pm"}`;
}

/** Whole days from a UTC time to now. */
export const daysAgo = (iso: string) => Math.floor((NOW - Date.parse(iso)) / 864e5);
