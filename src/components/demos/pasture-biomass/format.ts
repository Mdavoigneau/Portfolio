/** How the miniature writes dates and figures: 2 Dec 2026, 1,240, +7.2. */

import { round, type Iso } from "./logic";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function parts(date: Iso): { day: number; month: string; year: string } {
  const [year = "", month = "1", day = "1"] = date.split("-");
  return { day: Number(day), month: MONTHS[Number(month) - 1] ?? "", year };
}

/** "2 Dec 2026" */
export function fmtDate(date: Iso): string {
  const p = parts(date);
  return `${p.day} ${p.month} ${p.year}`;
}

/** "2 Dec" */
export function fmtDay(date: Iso): string {
  const p = parts(date);
  return `${p.day} ${p.month}`;
}

export function fmtMonth(date: Iso): string {
  return parts(date).month;
}

const whole = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });
const tenths = new Intl.NumberFormat("en-AU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Whole numbers with thousands separators and a true minus sign; never "-0". */
export function fmtInt(n: number): string {
  const text = whole.format(n);
  return text === "-0" ? "0" : text.replace("-", "\u2212");
}

const upToHundredths = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 });

/** A typed input read back: as many decimals as it has, up to two. */
export function fmtNum(n: number): string {
  return upToHundredths.format(n);
}

/** Hectares to one decimal, as the report gives them. */
export function fmtHa(n: number): string {
  return tenths.format(n);
}

/** A rate with its sign: "+7.2", "−3.1". */
export function fmtSigned(n: number): string {
  const r = Number(n.toFixed(1));
  if (r === 0) return "0.0";
  return `${r > 0 ? "+" : "−"}${tenths.format(Math.abs(r))}`;
}

/** A share seen, as a whole percent (rounded the report's way). */
export function fmtPct(n: number): string {
  return `${round(n) ?? 0}%`;
}
