/**
 * The view model: what the controls hold, how a selection becomes a window,
 * how the sale rows sit against that window, and how a CSV cell is shown.
 * Pure TypeScript like logic.ts; nothing here decides a figure.
 */

import {
  MONTH_ABBR,
  custom,
  fmt2,
  fmtFixed,
  isIsoDate,
  lastCalendarYear,
  lastFinancialYear,
  lastMonthEnded,
  lastNDays,
  lastQuarterEnded,
  selects,
  specificMonth,
  ymd,
  type Basis,
  type Cell,
  type IsoDate,
  type Movement,
  type TargetColumn,
  type Window,
} from "./logic";

// ---------------------------------------------------------------------------
// the period controls (csv_converter.py, "1. Which period?")
// ---------------------------------------------------------------------------

/** The GUI's radio values, in its order: the presets somebody reaches for,
    then a specific month, then a custom range. */
export type PresetId = "month" | "quarter" | "fy" | "cy" | "d30" | "pick" | "custom";

export const PRESETS: ReadonlyArray<{ id: Exclude<PresetId, "pick" | "custom">; label: string; window: (today: IsoDate) => Window }> = [
  { id: "month", label: "Last month ended", window: lastMonthEnded },
  { id: "quarter", label: "Last quarter ended", window: lastQuarterEnded },
  { id: "fy", label: "Last financial year", window: lastFinancialYear },
  { id: "cy", label: "Last calendar year", window: lastCalendarYear },
  { id: "d30", label: "Last 30 days", window: (today) => lastNDays(today, 30) },
];

export interface Selection {
  preset: PresetId;
  /** the specific-month picker */
  pick: { year: number; month: number };
  /** the custom range, as typed (yyyy-mm-dd) */
  from: string;
  to: string;
  basis: Basis;
}

/** csv_converter.current_window: (window, error), exactly one of them meaningful. */
export function currentWindow(sel: Selection, today: IsoDate): { window: Window; error: null } | { window: null; error: string } {
  const preset = PRESETS.find((p) => p.id === sel.preset);
  if (preset) return { window: preset.window(today), error: null };
  if (sel.preset === "pick") return { window: specificMonth(sel.pick.year, sel.pick.month), error: null };
  if (!isIsoDate(sel.from) || !isIsoDate(sel.to)) return { window: null, error: "Use yyyy-mm-dd for both dates." };
  try {
    return { window: custom(sel.from, sel.to), error: null };
  } catch (e) {
    return { window: null, error: e instanceof Error ? `${e.message[0]?.toUpperCase() ?? ""}${e.message.slice(1)}.` : "That range is not valid." };
  }
}

/** Step the specific-month picker by n months, kept between two months. */
export function stepMonth(
  at: { year: number; month: number },
  n: number,
  first: { year: number; month: number },
  last: { year: number; month: number }
): { year: number; month: number } {
  const idx = (p: { year: number; month: number }) => p.year * 12 + p.month - 1;
  const i = Math.min(idx(last), Math.max(idx(first), idx(at) + n));
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

// ---------------------------------------------------------------------------
// the sale rows against a window, for the timeline
// ---------------------------------------------------------------------------

/** How a sale row sits against the window, whatever the basis:
    both       moved and killed inside it
    borrowed   killed inside it, moved before it
    lent       moved inside it, killed after it
    unkilled   moved inside it and never killed: on neither file
    outside    nothing to do with this window
    "Borrowed" and "lent" are the extractor's words, from the kill-dates
    file's side: a borrowed row is in the kill-dates file and not the
    move-dates one, a lent row the other way round. */
export type Relation = "both" | "borrowed" | "lent" | "unkilled" | "outside";

export function relation(m: Movement, w: Pick<Window, "start" | "end">): Relation {
  const inside = (d: IsoDate | null) => d !== null && d >= w.start && d <= w.end;
  const moved = inside(m.moveDate);
  const killed = inside(m.killDate);
  if (moved && killed) return "both";
  if (killed) return "borrowed";
  if (moved) return m.killDate === null ? "unkilled" : "lent";
  return "outside";
}

export const RELATION_WORD: Record<Relation, string> = {
  both: "",
  borrowed: "borrowed",
  lent: "lent",
  unkilled: "no kill date",
  outside: "",
};

/** One line of the timeline: the sale rows of one advice that left on the
    same day. A stray move date inside an advice gets a line of its own. */
export interface SaleLine {
  key: string;
  advice: string;
  moveDate: IsoDate;
  killDate: IsoDate | null;
  head: number;
  rows: number;
  /** any one of its rows: they share the dates, so they share every test */
  sample: Movement;
}

export function saleLines(movements: readonly Movement[]): SaleLine[] {
  const out = new Map<string, SaleLine>();
  for (const m of movements) {
    if (m.moveType !== "OD") continue;
    const key = `${m.stockAdviceNo}|${m.moveDate}|${m.killDate ?? ""}`;
    const line = out.get(key);
    if (line) {
      line.head += m.head;
      line.rows += 1;
    } else {
      out.set(key, { key, advice: m.stockAdviceNo, moveDate: m.moveDate, killDate: m.killDate, head: m.head, rows: 1, sample: m });
    }
  }
  return [...out.values()].sort((a, b) => (a.advice !== b.advice ? (a.advice < b.advice ? -1 : 1) : a.moveDate < b.moveDate ? -1 : 1));
}

export function inFile(line: SaleLine, w: Pick<Window, "start" | "end">, basis: Basis): boolean {
  return selects(line.sample, w, basis);
}

// ---------------------------------------------------------------------------
// showing a CSV cell
// ---------------------------------------------------------------------------

/** "30 Jan", for the short date lines (every movement here is in 2026) */
export function shortDate(d: IsoDate): string {
  const p = ymd(d);
  return `${p.d} ${MONTH_ABBR[p.m - 1] ?? ""}`;
}

const ONE_DP = new Set<TargetColumn>(["DOF", "Av Hwt", "In Wgt", "Pay Wgt"]);
const RATIO = new Set<TargetColumn>(["Ration /hd/kg/d", "Cons Dry", "FCR AF Dry", "ADG Yd/Hddy"]);

/** A cell rounded for reading. The file itself carries the full value; the
    all-columns view shows that text exactly. A blank stays blank. */
export function displayCell(column: TargetColumn, v: Cell): string {
  if (v === null) return "";
  if (typeof v === "string") return v;
  if (column === "Hds") return String(v);
  if (column === "Yield") return v.toFixed(3);
  if (ONE_DP.has(column)) return fmtFixed(v, 1);
  if (RATIO.has(column)) return fmtFixed(v, 2);
  return fmt2(v);
}

/** The preview: twelve of the 35 columns, enough to read a row. */
export const PREVIEW_COLUMNS: readonly TargetColumn[] = [
  "Dispatch No.", "Group", "Mob", "Cattle Class", "Hds", "DOF", "Av Hwt", "Yield",
  "Cattle Cost/Hd", "Gross Sales/head", "P/L /hd", "P/L /kg",
];

const PER_KG = "carcase kg, or pay kg when there is no carcase weight";

/** How each column is worked out, in derive_row's terms. A money column is
    blank when its own total is 0; a ratio only when what it divides by is 0. */
export const COLUMN_GLOSS: Record<TargetColumn, string> = {
  "Dispatch No.": "the advice number, written as text",
  Group: "the cattle class up to its colon, as text",
  Mob: "the lot number, as text",
  Gender: "blank: this extract carries no sex column",
  Hds: "head",
  DOF: "head days ÷ head",
  "Av Hwt": "carcase kg ÷ head",
  "In Wgt": "in-weight kg ÷ head",
  "Pay Wgt": "pay kg ÷ head",
  Yield: "carcase kg ÷ pay kg, a ratio: 0.0 when there is no carcase weight",
  xDesination: "the buyer; the misspelt name is the report's own, kept because Power BI binds by name",
  "Ration $/t": "ration $ × 1000 ÷ as-fed kg",
  "Ration /hd/kg/d": "as-fed kg ÷ head days",
  "Cons Dry": "dry-matter kg ÷ head days",
  "FCR AF Dry": "dry-matter kg ÷ gain (pay kg less in-weight kg)",
  "ADG Yd/Hddy": "gain ÷ head days",
  "Cattle Cost/Hd": "cattle cost ÷ head",
  "Cattle Cost/kg": "cattle cost ÷ in-weight kg, deliberately not carcase kg",
  "Ration Cost/hd": "ration $ ÷ head",
  "Ration Cost/kg": `ration $ ÷ ${PER_KG}`,
  "Induction Cost": "processing $ ÷ head",
  "Hospital Cost": "medicine $ ÷ head",
  "Yardage Cost": "yardage $ ÷ head",
  "Feedlot Cost/hd": "ration, processing, medicine and yardage ÷ head",
  "Feedlot Cost/kg": `the same four ÷ ${PER_KG}`,
  "Gross Sales/head": "gross value ÷ head",
  Discount: "discount ÷ head",
  Freight: "freight ÷ head",
  Levy: "levy ÷ head",
  Comm: "commission ÷ head",
  Misc: "misc costs ÷ head",
  "Gross Sales/kg": `gross value ÷ ${PER_KG}`,
  "P/L /hd": "gross less deductions, cattle cost and feedlot cost, ÷ head",
  "P/L /kg": `the same P/L ÷ ${PER_KG}`,
  "Cattle Class": "the whole class, appended: two classes share the number 5",
};
