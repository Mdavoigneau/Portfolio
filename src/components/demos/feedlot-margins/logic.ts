/**
 * The CSV Converter's rules, ported from the production code.
 *
 * The real tool is a Windows exe on a feedlot's reporting PC. A PowerShell
 * script reads the feedlot's management database (an Access file, over ODBC,
 * SELECT only) for one closed period; Python then turns those rows into the
 * 34 columns of the gross-margin report, plus a Cattle Class column, and
 * writes one CSV row per sale line for a Power BI report. Every export below
 * names the production function or block it mirrors:
 *
 *   export-tool/periods.py           the period presets and the financial year
 *   deploy/Extract-GrossMargin.ps1   which rows a window selects on each date
 *                                    basis, the pending-allocation gate, and
 *                                    the borrowed and lent counts
 *   export-tool/quality.py           the anomaly scan
 *   tools/build_grossmargine.py      derive_row, reconcile and the CSV writer
 *   export-tool/runner.py            one run, the file names, the folder rules
 *
 * Pure TypeScript: no React, no clock, no I/O. A date is an ISO string
 * (yyyy-mm-dd), so dates compare correctly as strings. The output folder is a
 * plain list, and a run returns the next list instead of writing files.
 */

// ---------------------------------------------------------------------------
// dates
// ---------------------------------------------------------------------------

export type IsoDate = string;

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;
export const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

const DAY_MS = 86_400_000;

export function ymd(d: IsoDate): { y: number; m: number; d: number } {
  return { y: Number(d.slice(0, 4)), m: Number(d.slice(5, 7)), d: Number(d.slice(8, 10)) };
}

function utc(d: IsoDate): number {
  const p = ymd(d);
  return Date.UTC(p.y, p.m - 1, p.d);
}

/** Day 0 rolls back to the last day of the previous month, as Date.UTC does. */
export function isoDate(y: number, m: number, d: number): IsoDate {
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
}

export function addDays(d: IsoDate, n: number): IsoDate {
  return new Date(utc(d) + n * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((utc(b) - utc(a)) / DAY_MS);
}

/** A real calendar date in yyyy-mm-dd form (what date.fromisoformat accepts). */
export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const p = ymd(s);
  return isoDate(p.y, p.m, p.d) === s;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const monthName = (m: number) => MONTH_NAMES[m - 1] ?? "";
const monthAbbr = (m: number) => MONTH_ABBR[m - 1] ?? "";
const monthStart = (y: number, m: number) => isoDate(y, m, 1);
const monthEnd = (y: number, m: number) => isoDate(y, m + 1, 0);

/** periods._add_months: shift a month-start date by n months. */
function addMonths(d: IsoDate, n: number): IsoDate {
  const p = ymd(d);
  const total = p.y * 12 + (p.m - 1) + n;
  return isoDate(Math.floor(total / 12), (total % 12) + 1, 1);
}

/** The database's own period label, YYMM of a move date: 2026-03-02 is 2603. */
export function periodOf(d: IsoDate): string {
  return d.slice(2, 4) + d.slice(5, 7);
}

// ---------------------------------------------------------------------------
// periods (export-tool/periods.py)
// ---------------------------------------------------------------------------

/** periods.Window: one export range. Both ends are inclusive, as the GUI
    passes them to the extractor as -From and -To. */
export interface Window {
  start: IsoDate;
  end: IsoDate;
  /** the file-name component; the same window always gets the same label, so
      a re-export overwrites its earlier file instead of adding a copy */
  label: string;
  /** the preset and the window, for the run log */
  title: string;
  /** the window in words, as the preset list shows it */
  span: string;
  /** the same window in the other vocabulary, or "" */
  subtitle: string;
  /** false for rolling windows, which reach into the open month */
  anchored: boolean;
}

export function windowDays(w: Pick<Window, "start" | "end">): number {
  return daysBetween(w.start, w.end) + 1;
}

/** Window.describe */
export function describe(w: Window): string {
  return `${w.start} to ${w.end} (${windowDays(w)} days)`;
}

/** Window.overlaps */
export function overlaps(a: { start: IsoDate; end: IsoDate }, b: { start: IsoDate; end: IsoDate }): boolean {
  return a.start <= b.end && b.start <= a.end;
}

/** periods._fy_of: the Australian financial year runs 1 July to 30 June and is
    named for the year it ends in, so 1 Jul 2025 to 30 Jun 2026 is FY2026. */
export function fyOf(d: IsoDate): number {
  const p = ymd(d);
  return p.m >= 7 ? p.y + 1 : p.y;
}

/** periods._quarter_names. The financial year starts on a quarter boundary,
    so FY quarters and calendar quarters are the same four windows; only the
    names differ, and the one preset carries both. */
function quarterNames(start: IsoDate): [string, string] {
  const p = ymd(start);
  const calQ = Math.floor((p.m - 1) / 3) + 1;
  const fyQ = ({ 7: 1, 10: 2, 1: 3, 4: 4 } as Record<number, number>)[p.m] ?? 0;
  return [`calendar Q${calQ} ${p.y}`, `FY${pad2(fyOf(start) % 100)} Q${fyQ}`];
}

/** periods._span_words: "April 2026", "Jan to Mar 2026", or day-exact when the
    window is not month-aligned. (Production writes the ranges with a hyphen.) */
export function spanWords(start: IsoDate, end: IsoDate): string {
  const s = ymd(start);
  const e = ymd(end);
  const aligned = s.d === 1 && end === monthEnd(e.y, e.m);
  if (aligned && s.y === e.y) {
    if (s.m === e.m) return `${monthName(s.m)} ${s.y}`;
    return `${monthAbbr(s.m)} to ${monthAbbr(e.m)} ${s.y}`;
  }
  if (aligned) return `${monthAbbr(s.m)} ${s.y} to ${monthAbbr(e.m)} ${e.y}`;
  return `${s.d} ${monthAbbr(s.m)} ${s.y} to ${e.d} ${monthAbbr(e.m)} ${e.y}`;
}

/** periods.last_month_ended: the most recent complete month. Asked on any day
    of May, this is April; it does not creep forward during the month. */
export function lastMonthEnded(today: IsoDate): Window {
  const t = ymd(today);
  const firstOfThis = monthStart(t.y, t.m);
  const start = addMonths(firstOfThis, -1);
  const s = ymd(start);
  const span = `${monthName(s.m)} ${s.y}`;
  return {
    start, end: addDays(firstOfThis, -1), label: `${s.y}-${pad2(s.m)}`,
    title: `Last month ended, ${span}`, span, subtitle: "", anchored: true,
  };
}

/** periods.last_quarter_ended */
export function lastQuarterEnded(today: IsoDate): Window {
  const t = ymd(today);
  const thisQ = monthStart(t.y, Math.floor((t.m - 1) / 3) * 3 + 1);
  const start = addMonths(thisQ, -3);
  const end = addDays(thisQ, -1);
  const [cal, fy] = quarterNames(start);
  const s = ymd(start);
  const span = spanWords(start, end);
  return {
    start, end, label: `${s.y}-Q${Math.floor((s.m - 1) / 3) + 1}`,
    title: `Last quarter ended, ${span}`, span, subtitle: `${cal}, which is also ${fy}`, anchored: true,
  };
}

/** periods.last_financial_year: the most recent complete Australian FY. */
export function lastFinancialYear(today: IsoDate): Window {
  const t = ymd(today);
  const fyEnd = t.m >= 7 ? t.y : t.y - 1;
  return {
    start: isoDate(fyEnd - 1, 7, 1), end: isoDate(fyEnd, 6, 30), label: `FY${fyEnd}`,
    title: `Last financial year, FY${fyEnd}`, span: `FY${fyEnd}`,
    subtitle: `1 Jul ${fyEnd - 1} to 30 Jun ${fyEnd}`, anchored: true,
  };
}

/** periods.last_calendar_year: the most recent complete calendar year. */
export function lastCalendarYear(today: IsoDate): Window {
  const y = ymd(today).y - 1;
  return {
    start: isoDate(y, 1, 1), end: isoDate(y, 12, 31), label: `CY${y}`, title: `Last calendar year, ${y}`,
    span: String(y), subtitle: `1 Jan ${y} to 31 Dec ${y}`, anchored: true,
  };
}

/** periods.last_n_days: ROLLING, the n days ending today. It always contains
    the open month, which is normally not allocated yet, so it is the preset
    that trips the pending gate. */
export function lastNDays(today: IsoDate, n = 30): Window {
  const start = addDays(today, -(n - 1));
  const span = spanWords(start, today);
  return {
    start, end: today, label: `${n}d-to-${today}`, title: `Last ${n} days, ${span}`, span,
    subtitle: `rolling window, measured back from today (${today})`, anchored: false,
  };
}

/** periods.specific_month: one named month, the "come back to March months
    later" case. It does not depend on today at all. */
export function specificMonth(year: number, month: number): Window {
  const start = monthStart(year, month);
  const span = `${monthName(month)} ${year}`;
  return {
    start, end: monthEnd(year, month), label: `${year}-${pad2(month)}`, title: span, span,
    subtitle: `FY${fyOf(start)}, period ${periodOf(start)}`, anchored: true,
  };
}

/** periods.custom: any range. A single whole month becomes that month, so it
    gets the month's file name. (Production compares only the start and end
    month here; the year is compared too, so a 13-month range stays a range.) */
export function custom(start: IsoDate, end: IsoDate): Window {
  if (end < start) throw new RangeError(`end ${end} is before start ${start}`);
  const s = ymd(start);
  const e = ymd(end);
  const toMonthEnd = end === monthEnd(e.y, e.m);
  if (s.d === 1 && toMonthEnd && s.m === e.m && s.y === e.y) return specificMonth(s.y, s.m);
  const span = spanWords(start, end);
  return {
    start, end, label: `${start}_${end}`, title: `Custom range, ${span}`, span,
    subtitle: `${windowDays({ start, end })} days`, anchored: s.d === 1 && toMonthEnd,
  };
}

/** csv_converter._reaches_open_month: anything that reaches into the current
    month will most likely meet the pending gate, and the window says so. */
export function reachesOpenMonth(w: Window, today: IsoDate): boolean {
  const t = ymd(today);
  return w.end >= monthStart(t.y, t.m);
}

/** periods.parse_label: the inverse of Window.label, or null for anything
    unrecognised. There is no index file, so the folder rules read a file's
    window back out of its name. */
export function parseLabel(label: string): [IsoDate, IsoDate] | null {
  let m = /^(\d{4})-(\d{2})$/.exec(label);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    return mo >= 1 && mo <= 12 ? [monthStart(y, mo), monthEnd(y, mo)] : null;
  }
  m = /^(\d{4})-Q([1-4])$/.exec(label);
  if (m) {
    const y = Number(m[1]);
    const sm = (Number(m[2]) - 1) * 3 + 1;
    return [monthStart(y, sm), monthEnd(y, sm + 2)];
  }
  m = /^CY(\d{4})$/.exec(label);
  if (m) return [isoDate(Number(m[1]), 1, 1), isoDate(Number(m[1]), 12, 31)];
  m = /^FY(\d{4})$/.exec(label);
  if (m) return [isoDate(Number(m[1]) - 1, 7, 1), isoDate(Number(m[1]), 6, 30)];
  m = /^(\d+)d-to-(\d{4}-\d{2}-\d{2})$/.exec(label);
  if (m && isIsoDate(m[2] ?? "")) {
    const end = m[2] ?? "";
    return [addDays(end, -(Number(m[1]) - 1)), end];
  }
  m = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/.exec(label);
  if (m && isIsoDate(m[1] ?? "") && isIsoDate(m[2] ?? "")) return [m[1] ?? "", m[2] ?? ""];
  return null;
}

// ---------------------------------------------------------------------------
// the date basis and the file names (export-tool/runner.py)
// ---------------------------------------------------------------------------

/** The report is run either "FOR Kill Dates" or "FOR Move Dates", and those
    are two different reports: a sale moved in one month and killed in the
    next is on exactly one of them. Kill dates is the default. */
export type Basis = "kill" | "move";
export const DEFAULT_BASIS: Basis = "kill";
export const BASIS_SUFFIX: Record<Basis, string> = { kill: "KillDates", move: "MoveDates" };
export const BASIS_TITLE: Record<Basis, string> = { kill: "Kill dates", move: "Move dates" };
export const BASIS_NOTE: Record<Basis, string> = {
  kill:
    'sales are picked by the day the cattle were killed, as the report run "FOR Kill Dates"; deads and ' +
    "transfers, which have no kill date, by the day they moved",
  move:
    'every row is picked by the day the cattle left the feedlot, as the report run "FOR Move Dates", the ' +
    "basis the reference month was checked on",
};

export const OUTPUT_PREFIX = "GM_Detail_";
/** diagnostics a failed run leaves beside the output */
export const DIAG_PREFIX = "CSV_Converter_";

/** runner.file_stem: <label>_<Basis>, deterministic for a window and basis. */
export function fileStem(w: Window, basis: Basis): string {
  return `${w.label}_${BASIS_SUFFIX[basis]}`;
}

/** runner.output_path_for, without the folder */
export function outputNameFor(w: Window, basis: Basis): string {
  return `${OUTPUT_PREFIX}${fileStem(w, basis)}.csv`;
}

// ---------------------------------------------------------------------------
// the movements table and the extractor (deploy/Extract-GrossMargin.ps1)
// ---------------------------------------------------------------------------

/** One row of the movements table, with the columns the extractor reads,
    camelCased. Weights are totals in kg and costs are totals in dollars for
    the row's head; the alloc* columns are written by the month-end
    allocation, which spreads cattle, feed and yardage cost across the head. */
export interface Movement {
  /** the advice (dispatch) number; one advice is one consignment */
  stockAdviceNo: string;
  /** "3: Domestic steers", or a bare code */
  cattleClassId: string;
  lotNo: string;
  /** OD sale, D dead, LTO transfer out, LTI transfer in, I induction */
  moveType: string;
  /** the buyer for a sale, the cause for a dead, the destination for a transfer */
  originDestCause: string;
  moveDate: IsoDate;
  killDate: IsoDate | null;
  head: number;
  allocHeadDays: number;
  /** hot standard carcase weight */
  hscWgt: number;
  payWgt: number;
  /** in-weight, the weight the cattle came in at */
  allocPayWgtIn: number;
  allocAsFed: number;
  /** dry matter */
  allocDm: number;
  allocCostCattle: number;
  allocRation: number;
  allocProcessing: number;
  allocMedicine: number;
  allocYardage: number;
  /** the stored total of the four above: cross-checked, never used */
  allocCostFeed: number;
  grossValue: number;
  discount: number;
  freight: number;
  levy: number;
  commission: number;
  miscCosts: number;
}

/** A row of the extract: a movement and its line in the extract CSV. */
export type ExtractRow = Movement & { line: number };

/** build_grossmargine.SECTION_OF: move type to the report's section. */
export const SECTION_OF: Record<string, string> = {
  OD: "Sales", D: "Deads", LTO: "Transfer Out", LTI: "Transfer In", I: "Induction",
};
export const SECTION_ORDER = ["Sales", "Deads", "Transfer Out", "Transfer In", "Induction"];

/** The extractor's -Sections default: the three sections the report covers. */
export const SELECTED_TYPES: readonly string[] = ["OD", "D", "LTO"];

/** The window as the SQL sees it: half-open, [start, end + 1 day). */
function bounds(w: Pick<Window, "start" | "end">): { from: IsoDate; to: IsoDate } {
  return { from: w.start, to: addDays(w.end, 1) };
}

/**
 * The $whereClause block of Extract-GrossMargin.ps1, for one row.
 *
 * Kill dates: a sale (OD) is picked by its kill date, deads and transfers by
 * the day they moved. A row with no kill date cannot fall inside a kill-date
 * range, so the sales gate is implied.
 *
 * Move dates: every row by its move date, plus
 *   NOT (MoveType = 'OD' AND KillDate IS NULL)
 * because a dispatch whose kill sheet never arrived is not on the report. It
 * is written so that it cannot touch deads or transfers, which never have a
 * kill date. It replaced a GrossValue <> 0 proxy, which also dropped condemned
 * carcases (killed, no proceeds) that the report does print.
 */
export function selects(m: Movement, w: Pick<Window, "start" | "end">, basis: Basis): boolean {
  if (!SELECTED_TYPES.includes(m.moveType)) return false;
  const { from, to } = bounds(w);
  const inRange = (d: IsoDate | null) => d !== null && d >= from && d < to;
  if (basis === "kill") return m.moveType === "OD" ? inRange(m.killDate) : inRange(m.moveDate);
  return inRange(m.moveDate) && !(m.moveType === "OD" && m.killDate === null);
}

/** The extractor's query: the selected rows in its ORDER BY (move date,
    advice, class, lot), numbered as lines of the extract CSV. */
export function selectRows(movements: readonly Movement[], w: Window, basis: Basis): ExtractRow[] {
  const key = (m: Movement) => [m.moveDate, m.stockAdviceNo, m.cattleClassId, m.lotNo];
  return movements
    .filter((m) => selects(m, w, basis))
    .sort((a, b) => compareKeys(key(a), key(b)))
    .map((m, i) => ({ ...m, line: i + 2 }));
}

/** A row of the pending-moves table: a movement the month-end allocation has
    not reached yet. Any move type counts, inductions included. */
export interface PendingMove {
  moveDate: IsoDate;
  moveType: string;
}

/**
 * The C8 block of Extract-GrossMargin.ps1: the pending-allocation gate.
 *
 * The alloc* columns are the output of the month-end allocation run, so a
 * period read before allocation finishes comes back short and still adds up:
 * wrong in the one way nobody notices. A windowed run (every run from the exe)
 * that finds a pending move inside its window stops with exit 2. The check is
 * on move date whatever the basis.
 */
export function pendingInWindow(
  pending: readonly PendingMove[],
  w: Window
): { count: number; first: IsoDate | null; last: IsoDate | null } {
  const { from, to } = bounds(w);
  const hits = pending.filter((p) => p.moveDate >= from && p.moveDate < to).map((p) => p.moveDate).sort();
  return { count: hits.length, first: hits[0] ?? null, last: hits[hits.length - 1] ?? null };
}

export interface RowsHead {
  rows: number;
  head: number;
}

/** Get-GmRowsHead: Count(*) and Sum(Head) of the movements matching one condition. */
export function getGmRowsHead(movements: readonly Movement[], where: (m: Movement) => boolean): RowsHead {
  const hits = movements.filter(where);
  return { rows: hits.length, head: hits.reduce((s, m) => s + m.head, 0) };
}

/** The four date tests the extractor's diagnostics are written in. */
function windowTests(w: Pick<Window, "start" | "end">) {
  const { from, to } = bounds(w);
  const inMove = (m: Movement) => m.moveDate >= from && m.moveDate < to;
  const inKill = (m: Movement) => m.killDate !== null && m.killDate >= from && m.killDate < to;
  return { inMove, inKill, outMove: (m: Movement) => !inMove(m), outKill: (m: Movement) => !inKill(m) };
}

const isSale = (m: Movement) => m.moveType === "OD";

export type BasisCounts =
  | { basis: "kill"; borrowed: RowsHead; lent: RowsHead; unkilled: RowsHead }
  | { basis: "move"; removed: RowsHead; priced: RowsHead; kept: RowsHead };

/**
 * "The OD rows the gate removes and the basis moves, counted so they are
 * never invisible" (Extract-GrossMargin.ps1).
 *   Kill dates: borrowed rows were killed inside the window but moved outside
 *   it (in this CSV, not in a move-dates one); lent rows moved inside it but
 *   were killed outside it or never killed (not in this CSV).
 *   Move dates: what the sales gate removed (no kill sheet), how many of those
 *   carry a price anyway, and the zero-proceeds kills it kept that the old
 *   GrossValue <> 0 proxy would have dropped.
 */
export function basisCounts(movements: readonly Movement[], w: Window, basis: Basis): BasisCounts {
  const t = windowTests(w);
  const count = (where: (m: Movement) => boolean) => getGmRowsHead(movements, (m) => isSale(m) && where(m));
  if (basis === "kill") {
    return {
      basis,
      borrowed: count((m) => t.inKill(m) && t.outMove(m)),
      lent: count((m) => t.inMove(m) && t.outKill(m)),
      unkilled: count((m) => t.inMove(m) && m.killDate === null),
    };
  }
  return {
    basis,
    removed: count((m) => t.inMove(m) && m.killDate === null),
    priced: count((m) => t.inMove(m) && m.killDate === null && m.grossValue !== 0),
    kept: count((m) => t.inMove(m) && m.killDate !== null && m.grossValue === 0),
  };
}

const rowsHead = (s: RowsHead) => `${plural(s.rows, "row")} / ${fmt0(s.head)} head`;

/** The log line the extractor writes from those counts. */
export function basisCountsLine(c: BasisCounts): string {
  if (c.basis === "kill") {
    return (
      `Kill dates vs move dates: ${rowsHead(c.borrowed)} were killed inside the window but moved outside it, ` +
      `in this CSV and not in a move-dates export. ${rowsHead(c.lent)} moved inside the window but were killed ` +
      `outside it or never killed, not in this CSV; ${plural(c.lent.rows - c.unkilled.rows, "row")} of them would ` +
      `be in a move-dates export, and the ${rowsHead(c.unkilled)} with no kill date at all are on neither.`
    );
  }
  return (
    `Removed by the OD-only kill-date gate: ${rowsHead(c.removed)} (dispatched, no kill sheet). Of those, ` +
    `${rowsHead(c.priced)} carry a non-zero gross value, which the old GrossValue <> 0 proxy would have kept. ` +
    `Kept ${rowsHead(c.kept)} zero-proceeds kills (kill date set, gross 0: condemned, or paid nothing) that the ` +
    `old proxy would have dropped. Deads and Transfer Out are not gated.`
  );
}

/**
 * The same predicates arranged as one equation, for the sales rows:
 *   move-dates file - moved in the window but killed outside it
 *                   + killed in the window but moved outside it
 *                   = kill-dates file
 * It holds by set algebra. In this data no kill precedes its move, so
 * "outside" means after the window for the first term and before it for the
 * second. Unkilled dispatches moved in the window are on neither side.
 */
export interface Bridge {
  moveFile: RowsHead;
  killedAfter: RowsHead;
  movedBefore: RowsHead;
  killFile: RowsHead;
  unkilled: RowsHead;
}

export function bridge(movements: readonly Movement[], w: Pick<Window, "start" | "end">): Bridge {
  const t = windowTests(w);
  const count = (where: (m: Movement) => boolean) => getGmRowsHead(movements, (m) => isSale(m) && where(m));
  return {
    moveFile: count((m) => t.inMove(m) && m.killDate !== null),
    killedAfter: count((m) => t.inMove(m) && m.killDate !== null && t.outKill(m)),
    movedBefore: count((m) => t.inKill(m) && t.outMove(m)),
    killFile: count((m) => t.inKill(m)),
    unkilled: count((m) => t.inMove(m) && m.killDate === null),
  };
}

// ---------------------------------------------------------------------------
// the anomaly scan (export-tool/quality.py)
// ---------------------------------------------------------------------------

/** odd: self-inconsistent or impossible, a person should look. blanks: valid,
    but a column in the output will be empty because of it. expected: normal
    for this move type, counted and not listed. */
export type Severity = "odd" | "blanks" | "expected";

export type CheckKey =
  | "feed_identity"
  | "negative_head_days"
  | "zero_head_days"
  | "negative_in_weight"
  | "non_positive_head"
  | "zero_pay_weight"
  | "zero_hsc_on_sales"
  | "zero_as_fed"
  | "move_date_differs_from_advice";

export interface Finding {
  check: CheckKey;
  severity: Severity;
  line: number;
  period: string;
  moveDate: IsoDate;
  moveType: string;
  advice: string;
  lot: string;
  detail: string;
  amount: number;
}

export interface QualityReport {
  rows: number;
  findings: Finding[];
  /** feed_identity only: [rows, net amount, share of the feedlot cost total] */
  materiality: { feedIdentity: [number, number, number] | null };
}

/** What each finding means for the published file. (Two of production's notes
    disagree with derive_row: zero_pay_weight and zero_hsc_on_sales are worded
    here as derive_row behaves.) */
export const QUALITY_NOTES: Record<CheckKey, string> = {
  feed_identity:
    "The stored feed total does not equal its own four parts. No published figure changes: Feedlot Cost is " +
    "built from the parts, and the total is never read. A database signal.",
  negative_head_days:
    "An animal cannot be on feed for a negative number of days; usually a reversal. DOF, Cons Dry, " +
    "Ration /hd/kg/d and ADG come out negative on these rows, exactly as the report prints them.",
  negative_in_weight: "Negative in-weight. Cattle Cost/kg is distorted on these rows.",
  non_positive_head: "Every per-head column blanks out on these rows.",
  zero_head_days: "Cons Dry, Ration /hd/kg/d and ADG blank out; DOF shows 0.",
  move_date_differs_from_advice:
    "One advice is one consignment, but this sale row left on a different day from the rest of it, usually a " +
    "mistyped move date. On move dates it lands in a different month from its consignment; on kill dates it " +
    "can sit in a file whose window its move date is outside.",
  zero_pay_weight:
    "Pay Wgt and Yield blank out. Normal on Deads and Transfer Out; worth a look on a Sales row.",
  zero_hsc_on_sales:
    "No carcase weight: Av Hwt blanks out, Yield comes out 0.0 rather than blank, and the per-kg columns divide " +
    "by pay weight instead.",
  zero_as_fed: "Ration $/t blanks out (it divides by as-fed kg).",
};

/** quality.TOLERANCE: money is compared to half a cent */
const TOLERANCE = 0.005;

function finding(row: ExtractRow, check: CheckKey, severity: Severity, detail: string, amount = 0): Finding {
  return {
    check, severity, detail, amount, line: row.line, period: periodOf(row.moveDate), moveDate: row.moveDate,
    moveType: row.moveType, advice: row.stockAdviceNo, lot: row.lotNo,
  };
}

/** quality._move_dates_within_advice: flag sale rows whose move date differs
    from the rest of their advice. The consignment's day is the one most of its
    head left on; a tie goes to the later day, so the answer never depends on
    row order. */
function moveDatesWithinAdvice(rows: readonly ExtractRow[], report: QualityReport): void {
  const byAdvice = new Map<string, ExtractRow[]>();
  for (const r of rows) {
    if (r.moveType !== "OD" || !r.stockAdviceNo) continue;
    byAdvice.set(r.stockAdviceNo, [...(byAdvice.get(r.stockAdviceNo) ?? []), r]);
  }
  for (const members of byAdvice.values()) {
    const headByDay = new Map<IsoDate, number>();
    for (const r of members) headByDay.set(r.moveDate, (headByDay.get(r.moveDate) ?? 0) + r.head);
    if (headByDay.size < 2) continue;
    let main = "";
    let mainHead = -Infinity;
    for (const [day, head] of headByDay) {
      if (head > mainHead || (head === mainHead && day > main)) [main, mainHead] = [day, head];
    }
    for (const r of members) {
      if (r.moveDate === main) continue;
      report.findings.push(
        finding(
          r, "move_date_differs_from_advice", "odd",
          `moved ${r.moveDate}, but the rest of this advice (${fmt0(mainHead)} head) moved ${main}` +
            (r.killDate ? `; killed ${r.killDate}` : ""),
          daysBetween(main, r.moveDate)
        )
      );
    }
  }
}

/** quality.scan: every finding in one pass over the extract. */
export function scan(rows: readonly ExtractRow[]): QualityReport {
  const report: QualityReport = { rows: rows.length, findings: [], materiality: { feedIdentity: null } };
  let feedResidual = 0;
  let feedlotTotal = 0;

  for (const r of rows) {
    const sale = r.moveType === "OD";
    const parts = r.allocRation + r.allocProcessing + r.allocMedicine + r.allocYardage;
    feedlotTotal += parts;

    // 1. the stored feed total against its own four parts
    if (Math.abs(r.allocCostFeed - parts) > TOLERANCE) {
      feedResidual += r.allocCostFeed - parts;
      report.findings.push(
        finding(r, "feed_identity", "odd", `stored feed cost ${fmt2(r.allocCostFeed)} but its four parts ${fmt2(parts)}`,
          r.allocCostFeed - parts)
      );
    }
    // 2. an animal cannot be on feed for a negative number of days
    if (r.allocHeadDays < 0) {
      report.findings.push(finding(r, "negative_head_days", "odd", `head days ${fmt0(r.allocHeadDays)}`, r.allocHeadDays));
    } else if (r.allocHeadDays === 0) {
      report.findings.push(finding(r, "zero_head_days", "blanks", "head days 0"));
    }
    if (r.allocPayWgtIn < 0) {
      report.findings.push(finding(r, "negative_in_weight", "odd", `in-weight ${fmt2(r.allocPayWgtIn)}`, r.allocPayWgtIn));
    }
    if (r.head <= 0) report.findings.push(finding(r, "non_positive_head", "odd", `head ${fmt0(r.head)}`));
    // 3. zeroes that are normal for one section and not for another
    if (r.payWgt === 0) report.findings.push(finding(r, "zero_pay_weight", sale ? "blanks" : "expected", "pay weight 0"));
    if (sale && r.hscWgt === 0) {
      report.findings.push(finding(r, "zero_hsc_on_sales", "blanks", "carcase weight 0 on a Sales row"));
    }
    if (r.allocAsFed === 0) report.findings.push(finding(r, "zero_as_fed", sale ? "blanks" : "expected", "as-fed kg 0"));
  }

  moveDatesWithinAdvice(rows, report);

  if (feedResidual && feedlotTotal) {
    const n = report.findings.filter((f) => f.check === "feed_identity").length;
    report.materiality.feedIdentity = [n, feedResidual, Math.abs(feedResidual) / feedlotTotal];
  }
  return report;
}

export const oddFindings = (r: QualityReport) => r.findings.filter((f) => f.severity === "odd");

/** quality.write_csv's rows: everything but the expected findings, worst first. */
export function listedFindings(r: QualityReport): Finding[] {
  return r.findings
    .filter((f) => f.severity !== "expected")
    .sort(
      (a, b) =>
        Number(a.severity !== "odd") - Number(b.severity !== "odd") ||
        Math.abs(b.amount) - Math.abs(a.amount) ||
        a.line - b.line
    );
}

/** Report.by_check: grouped by (check, severity), because one check can be
    expected on a dead and worth a look on a sale. Worst first. */
export function findingGroups(r: QualityReport): { check: CheckKey; severity: Severity; hits: Finding[] }[] {
  const groups = new Map<string, { check: CheckKey; severity: Severity; hits: Finding[] }>();
  for (const f of r.findings) {
    const key = `${f.check}|${f.severity}`;
    const g = groups.get(key) ?? { check: f.check, severity: f.severity, hits: [] };
    g.hits.push(f);
    groups.set(key, g);
  }
  const order: Record<Severity, number> = { odd: 0, blanks: 1, expected: 2 };
  return [...groups.values()].sort((a, b) => order[a.severity] - order[b.severity] || b.hits.length - a.hits.length);
}

/** quality.summarise: the lines for the progress pane, worst first, and
    honest about what is merely normal. */
export function summarise(r: QualityReport, maxRows = 8): string[] {
  if (r.findings.length === 0) return [`Data quality: nothing unusual in ${plural(r.rows, "row")}.`];
  const out = [`Data quality: ${plural(r.rows, "row")} scanned.`];
  for (const g of findingGroups(r)) {
    const periods = [...new Set(g.hits.map((f) => f.period))].sort();
    const span = periods.length > 1 ? `periods ${periods[0]} to ${periods[periods.length - 1]}` : `period ${periods[0]}`;
    const sections = [...new Set(g.hits.map((f) => SECTION_OF[f.moveType] ?? f.moveType))].sort();
    out.push(`  [${g.severity}] ${g.check}: ${plural(g.hits.length, "row")}, ${span} (${sections.join(", ")})`);
    const mat = r.materiality.feedIdentity;
    if (g.check === "feed_identity" && mat && g.severity !== "expected") {
      out.push(`      net ${fmt2(mat[1])} against the feedlot cost total, ${(mat[2] * 100).toFixed(4)}% of it`);
    }
    if (g.severity === "expected") continue;
    out.push(`      ${QUALITY_NOTES[g.check]}`);
    const worst = [...g.hits].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    for (const f of worst.slice(0, maxRows)) {
      out.push(
        `      line ${f.line}  ${f.moveDate}  ${SECTION_OF[f.moveType] ?? f.moveType}  advice ${f.advice}  lot ${f.lot}  ${f.detail}`
      );
    }
    if (g.hits.length > maxRows) out.push(`      and ${g.hits.length - maxRows} more, all of them in the anomalies CSV`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// the report columns (tools/build_grossmargine.py)
// ---------------------------------------------------------------------------

/** The 34 columns of the gross-margin report, in the report's order, plus ONE
    appended column. "xDesination" is misspelled in the source and the
    misspelling is kept: Power BI binds columns by name. "Cattle Class" is the
    full class, appended last because "Group" keeps only the part before the
    colon, and two classes can share a number. */
export const TARGET_COLUMNS = [
  "Dispatch No.", "Group", "Mob", "Gender", "Hds", "DOF", "Av Hwt", "In Wgt",
  "Pay Wgt", "Yield", "xDesination", "Ration $/t", "Ration /hd/kg/d",
  "Cons Dry", "FCR AF Dry", "ADG Yd/Hddy", "Cattle Cost/Hd",
  "Cattle Cost/kg", "Ration Cost/hd", "Ration Cost/kg", "Induction Cost",
  "Hospital Cost", "Yardage Cost", "Feedlot Cost/hd", "Feedlot Cost/kg",
  "Gross Sales/head", "Discount", "Freight", "Levy", "Comm", "Misc",
  "Gross Sales/kg", "P/L /hd", "P/L /kg",
  "Cattle Class",
] as const;

export type TargetColumn = (typeof TARGET_COLUMNS)[number];
export type Cell = string | number | null;
export type GmRow = Record<TargetColumn, Cell>;

/** Identifiers, written as text on every row: a numeric 42 and the text "42"
    are different keys to a Power BI relationship. */
export const TEXT_COLUMNS: ReadonlySet<TargetColumn> = new Set<TargetColumn>([
  "Dispatch No.", "Group", "Mob", "Gender", "xDesination", "Cattle Class",
]);
const INT_COLUMNS: ReadonlySet<TargetColumn> = new Set<TargetColumn>(["Hds"]);

/** _div: n / d, or blank when the denominator is zero. Zero only, never abs()
    and never a floor: negative weights are real, and their sign is kept. */
export function div(n: number, d: number): number | null {
  return d === 0 ? null : n / d;
}

/** _money: per-head money, blank when its own total is exactly 0. The report
    suppresses zero money, and a 0 where it has a blank drags every average. */
export function money(total: number, head: number): number | null {
  return total === 0 ? null : div(total, head);
}

/** _money_kg: per-kg money, blank when the total is 0 or the weight is 0. */
export function moneyKg(total: number, den: number): number | null {
  return total === 0 ? null : div(total, den);
}

/** _weight: per-head weight, blank when its total is 0. */
export function weight(total: number, head: number): number | null {
  return total === 0 ? null : div(total, head);
}

/** group_of: the part of the class before ": ", else the whole value. The
    class string is inconsistent by design, so no numeric prefix is assumed. */
export function groupOf(cattleClassId: string): string {
  const s = cattleClassId.trim();
  const i = s.indexOf(": ");
  return i >= 0 ? s.slice(0, i) : s;
}

/**
 * derive_row: one extract row into the target columns.
 *
 * Per-head figures divide a total by Head. Per-kg money divides by carcase
 * weight, or by pay weight when the carcase weight is 0, except Cattle Cost/kg,
 * which divides by in-weight (asymmetric and deliberate). A money column is
 * blank when its own total is 0; a ratio is blank only when its denominator
 * is 0, so Yield on a row with no carcase weight is 0.0, not blank.
 */
export function deriveRow(rec: Movement): GmRow {
  const hd = rec.head;
  const hdays = rec.allocHeadDays;
  const hsc = rec.hscWgt;
  const pay = rec.payWgt;
  const inw = rec.allocPayWgtIn;
  const cattle = rec.allocCostCattle;
  const ration = rec.allocRation;
  const proc = rec.allocProcessing;
  const med = rec.allocMedicine;
  const yard = rec.allocYardage;
  const gross = rec.grossValue;

  const feedlot = ration + proc + med + yard;
  const pl = gross - rec.discount - rec.freight - rec.levy - rec.commission - rec.miscCosts - cattle - feedlot;
  const gain = pay - inw;
  // every per-kg money column except Cattle Cost/kg divides by this
  const wgtden = hsc !== 0 ? hsc : pay;

  return {
    "Dispatch No.": rec.stockAdviceNo || null,
    Group: groupOf(rec.cattleClassId) || null,
    Mob: rec.lotNo || null,
    Gender: null, // Sex is optional in the extract, and this one does not carry it
    Hds: hd,
    DOF: div(hdays, hd),
    "Av Hwt": weight(hsc, hd),
    "In Wgt": weight(inw, hd),
    "Pay Wgt": weight(pay, hd),
    Yield: div(hsc, pay), // a ratio, not money
    xDesination: rec.originDestCause || null,
    "Ration $/t": div(ration * 1000, rec.allocAsFed),
    "Ration /hd/kg/d": div(rec.allocAsFed, hdays),
    "Cons Dry": div(rec.allocDm, hdays),
    "FCR AF Dry": div(rec.allocDm, gain),
    "ADG Yd/Hddy": div(gain, hdays),
    "Cattle Cost/Hd": money(cattle, hd),
    "Cattle Cost/kg": moneyKg(cattle, inw), // in-weight, deliberately
    "Ration Cost/hd": money(ration, hd),
    "Ration Cost/kg": moneyKg(ration, wgtden),
    "Induction Cost": money(proc, hd),
    "Hospital Cost": money(med, hd),
    "Yardage Cost": money(yard, hd),
    "Feedlot Cost/hd": money(feedlot, hd),
    "Feedlot Cost/kg": moneyKg(feedlot, wgtden),
    "Gross Sales/head": money(gross, hd),
    Discount: money(rec.discount, hd),
    Freight: money(rec.freight, hd),
    Levy: money(rec.levy, hd),
    Comm: money(rec.commission, hd),
    Misc: money(rec.miscCosts, hd),
    "Gross Sales/kg": moneyKg(gross, wgtden),
    "P/L /hd": money(pl, hd),
    "P/L /kg": moneyKg(pl, wgtden),
    "Cattle Class": rec.cattleClassId.trim() || null,
  };
}

/** section_of: an unknown move type is never silently bucketed. */
export function sectionOf(rec: Movement): string {
  const mt = rec.moveType.trim().toUpperCase();
  return SECTION_OF[mt] ?? `UNMAPPED:${mt || "(blank)"}`;
}

/** Python's str() of a float: shortest round-trip digits, like JavaScript,
    but "52.0" for a whole number and exponent form below 1e-4 or from 1e16. */
export function pyFloat(v: number): string {
  if (Object.is(v, -0)) return "-0.0";
  const abs = Math.abs(v);
  if (abs !== 0 && (abs < 1e-4 || abs >= 1e16)) {
    const [mant = "", exp = "+0"] = v.toExponential().split("e");
    const sign = exp.startsWith("-") ? "-" : "+";
    return `${mant}e${sign}${exp.replace(/^[+-]/, "").padStart(2, "0")}`;
  }
  return Number.isInteger(v) ? `${v}.0` : String(v);
}

/** _csv_value: blank for None, otherwise the value as Python writes it. */
export function csvValue(column: TargetColumn, v: Cell): string {
  if (v === null) return "";
  if (typeof v === "string") return v;
  return INT_COLUMNS.has(column) && Number.isInteger(v) ? String(v) : pyFloat(v);
}

/** csv.writer's minimal quoting */
function csvField(s: string): string {
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvLine(row: GmRow): string {
  return TARGET_COLUMNS.map((c) => csvField(csvValue(c, row[c]))).join(",");
}

/** write_csv: the header, then one line per row. */
export function writeCsv(rows: readonly GmRow[]): string {
  return [TARGET_COLUMNS.map(csvField).join(","), ...rows.map(csvLine)].join("\r\n") + "\r\n";
}

function compareKeys(a: readonly string[], b: readonly string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i] ?? "";
    const y = b[i] ?? "";
    if (x !== y) return x < y ? -1 : 1;
  }
  return a.length - b.length;
}

/** repr() of a cell, for the tie-break in sortKey */
function reprCell(column: TargetColumn, v: Cell): string {
  if (v === null) return "";
  return typeof v === "string" ? `'${v}'` : csvValue(column, v);
}

/** _sort_key: a total order, so two runs of the same range emit the same rows
    in the same sequence. (Dispatch No., Group, Mob, move date) is not unique,
    so the key falls through to every cell of the row. */
function sortKey(rec: ExtractRow, row: GmRow): string[] {
  return [
    String(row["Dispatch No."] ?? ""), String(row.Group ?? ""), String(row.Mob ?? ""), rec.moveDate,
    ...TARGET_COLUMNS.map((c) => reprCell(c, row[c])),
  ];
}

/** build: derive every row, keep the wanted sections, sort. The converter
    asks for no extra sections, so the CSV carries Sales only; deads and
    transfers are in the extract and in the checks, not in the file. */
export function build(records: readonly ExtractRow[], sections: readonly string[] = ["Sales"]): {
  rows: GmRow[];
  kept: ExtractRow[];
} {
  const pairs = records
    .filter((rec) => sections.includes(sectionOf(rec)))
    .map((rec) => ({ rec, row: deriveRow(rec) }))
    .sort((a, b) => compareKeys(sortKey(a.rec, a.row), sortKey(b.rec, b.row)));
  return { rows: pairs.map((p) => p.row), kept: pairs.map((p) => p.rec) };
}

// ---------------------------------------------------------------------------
// reconciliation (tools/build_grossmargine.py)
// ---------------------------------------------------------------------------

export const TOTAL_KEYS = [
  "Rows", "Head", "Head Days", "HSCWgt", "Pay Wgt", "In Wgt", "Cattle Cost", "Feedlot Cost",
  "Gross Sales", "Discount", "Freight", "Levy", "Comm", "Misc", "P/L",
] as const;
export type TotalKey = (typeof TOTAL_KEYS)[number];
export type Totals = Record<TotalKey, number>;

/** How a total is named in the Details table */
export const TOTAL_LABEL: Record<TotalKey, string> = {
  Rows: "Rows", Head: "Head", "Head Days": "Head days", HSCWgt: "Carcase kg", "Pay Wgt": "Pay kg",
  "In Wgt": "In kg", "Cattle Cost": "Cattle cost", "Feedlot Cost": "Feedlot cost", "Gross Sales": "Gross sales",
  Discount: "Discount", Freight: "Freight", Levy: "Levy", Comm: "Commission", Misc: "Misc", "P/L": "P/L",
};

/** section_totals: raw column totals per section, in report order. */
export function sectionTotals(records: readonly Movement[]): Map<string, Totals> {
  const out = new Map<string, Totals>();
  for (const r of records) {
    const sec = sectionOf(r);
    const t = out.get(sec) ?? (Object.fromEntries(TOTAL_KEYS.map((k) => [k, 0])) as Totals);
    const feedlot = r.allocRation + r.allocProcessing + r.allocMedicine + r.allocYardage;
    const deducts = r.discount + r.freight + r.levy + r.commission + r.miscCosts;
    t.Rows += 1;
    t.Head += r.head;
    t["Head Days"] += r.allocHeadDays;
    t.HSCWgt += r.hscWgt;
    t["Pay Wgt"] += r.payWgt;
    t["In Wgt"] += r.allocPayWgtIn;
    t["Cattle Cost"] += r.allocCostCattle;
    t["Feedlot Cost"] += feedlot;
    t["Gross Sales"] += r.grossValue;
    t.Discount += r.discount;
    t.Freight += r.freight;
    t.Levy += r.levy;
    t.Comm += r.commission;
    t.Misc += r.miscCosts;
    t["P/L"] += r.grossValue - deducts - r.allocCostCattle - feedlot;
    out.set(sec, t);
  }
  const rank = (s: string) => (SECTION_ORDER.includes(s) ? SECTION_ORDER.indexOf(s) : 99);
  return new Map([...out].sort(([a], [b]) => rank(a) - rank(b) || (a < b ? -1 : 1)));
}

export type Status = "PASS" | "WARN" | "FAIL" | "KNOWN-VARIANCE" | "CHANGED";

/** One graded reconciliation line. */
export interface Line {
  metric: string;
  expected: number;
  actual: number;
  delta: number;
  status: Status;
  note: string;
  /** Rows and Head print without decimals */
  count: boolean;
}

/** A printed report's figures for one month, Sales section, on the move-dates
    basis: the only external check there is. `recorded` is the variance
    (extract minus report) already on record, or null where the two agreed. */
export interface Reference {
  period: string;
  printed: IsoDate;
  figures: ReadonlyArray<{ metric: TotalKey; report: number; recorded: number | null; note: string }>;
}

export const MONEY_TOL = 0.005; // half a cent: the report prints to the cent
const COUNT_TOL = 0;

/** periods_present: every YYMM the extract's move dates touch, sorted. */
export function periodsPresent(records: readonly Movement[]): string[] {
  return [...new Set(records.map((r) => periodOf(r.moveDate)))].sort();
}

/** infer_period: the most common move-date month. */
export function inferPeriod(records: readonly Movement[]): string | null {
  const counts = new Map<string, number>();
  for (const r of records) counts.set(periodOf(r.moveDate), (counts.get(periodOf(r.moveDate)) ?? 0) + 1);
  let best: string | null = null;
  let n = 0;
  for (const [p, c] of counts) if (c > n) [best, n] = [p, c];
  return best;
}

const line = (metric: string, expected: number, actual: number, delta: number, status: Status, note = "", count = false): Line => ({
  metric, expected, actual, delta, status, note, count,
});

/**
 * reconcile: grade the extract against what is known about it.
 *
 * FAIL only for the wrong-number conditions: gross taken from the allocated
 * column instead of GrossValue, or a move type with no section. Data quality
 * is WARN: printed, counted, listed in the anomalies file, never blocking. The
 * reference month is graded PASS, KNOWN-VARIANCE (the delta on record) or
 * CHANGED (the database has been edited since the report was printed), and
 * CHANGED never blocks. On kill dates the reference describes a different set
 * of rows, so it is skipped, and says so.
 */
export function reconcile(
  records: readonly ExtractRow[],
  ref: Reference,
  opts: { gradeReference: boolean; grossFromAlloc?: boolean }
): Line[] {
  const lines: Line[] = [];
  if (opts.grossFromAlloc) {
    lines.push(line("Gross sales source", 0, 1, 1, "FAIL",
      "resolved from the allocated gross column, which was measured not to reproduce the report; Gross " +
      "Sales and P/L would be wrong"));
  }
  const totals = sectionTotals(records);
  for (const [sec, t] of totals) {
    if (sec.startsWith("UNMAPPED:")) {
      lines.push(line(`Move type ${sec.slice(9)}`, 0, t.Rows, t.Rows, "FAIL",
        "not one of OD, D, LTO, LTI or I: extend SECTION_OF", true));
    }
  }

  const listLines = (rs: readonly ExtractRow[]) =>
    `extract line${rs.length > 1 ? "s" : ""} ${rs.slice(0, 10).map((r) => r.line).join(", ")}${rs.length > 10 ? " ..." : ""}`;
  const headless = records.filter((r) => r.head <= 0);
  if (headless.length) {
    lines.push(line("Rows with head ≤ 0", 0, headless.length, headless.length, "WARN",
      `${listLines(headless)}: every per-head column blanks out on these rows; listed in the anomalies file, not blocking`, true));
  }
  const dayless = records.filter((r) => r.allocHeadDays <= 0);
  if (dayless.length) {
    lines.push(line("Rows with head days ≤ 0", 0, dayless.length, dayless.length, "WARN",
      `${listLines(dayless)}: at 0 head days Cons Dry, Ration /hd/kg/d and ADG blank out; below 0, DOF and those ` +
      "three are negative, as the report prints them; listed in the anomalies file, not blocking", true));
  }

  if (records.length) {
    let worst = 0;
    let worstLine = 0;
    for (const r of records) {
      const d = r.allocCostFeed - (r.allocRation + r.allocProcessing + r.allocMedicine + r.allocYardage);
      if (Math.abs(d) > Math.abs(worst)) [worst, worstLine] = [d, r.line];
    }
    const ok = Math.abs(worst) <= MONEY_TOL;
    lines.push(line(`Stored feed cost = its four parts (${records.length} rows)`, 0, worst, worst, ok ? "PASS" : "WARN",
      "ration + processing + medicine + yardage" +
        (ok ? "" : `; worst at extract line ${worstLine}. The stored total is cross-checked, not used, so no published figure changes`)));
  }

  const refName = monthWords(ref.period);
  if (!opts.gradeReference) {
    lines.push(line(`${ref.period} grading`, 0, 0, 0, "PASS",
      `SKIPPED: this extract is on the kill-dates basis and the only report figures on record (${refName}) come ` +
      "from a move-dates report, which selects a different set of rows by design; the internal checks above " +
      `still cover every one of the ${records.length} rows`));
    return lines;
  }
  // Grade the reference month whenever its rows are present, not only when it
  // is the extract's main month: a quarter that contains it is checked too.
  const spanned = periodsPresent(records);
  const graded = records.filter((r) => periodOf(r.moveDate) === ref.period);
  if (!graded.length) {
    lines.push(line(`${ref.period} not in range`, 0, 0, 0, "PASS",
      "no rows for the one period with known report figures, so no external check is possible; the internal " +
      `checks above still cover every one of the ${records.length} rows`));
    return lines;
  }
  if (spanned.length > 1) {
    lines.push(line("Graded scope", 0, graded.length, 0, "PASS",
      `grading the ${ref.period} subset, ${graded.length} of ${records.length} rows; the extract spans ` +
      `${spanned.length} periods (${spanned[0]} to ${spanned[spanned.length - 1]})`, true));
  }
  const sales = (spanned.length > 1 ? sectionTotals(graded) : totals).get("Sales");
  if (!sales) return lines;
  for (const fig of ref.figures) {
    const actual = sales[fig.metric];
    const delta = actual - fig.report;
    const count = fig.metric === "Rows" || fig.metric === "Head";
    const tol = count ? COUNT_TOL : MONEY_TOL;
    let status: Status;
    let note = fig.note;
    if (Math.abs(delta) <= tol) {
      status = "PASS";
      if (fig.recorded !== null) {
        note = `recorded variance of ${signed2(fig.recorded)} is gone: closer to the report than expected, not a regression`;
      }
    } else if (fig.recorded !== null && Math.abs(delta - fig.recorded) <= MONEY_TOL) {
      status = "KNOWN-VARIANCE";
      note = `expected ${signed2(fig.recorded)}; ${fig.note}`;
    } else {
      // CHANGED, not FAIL: the report is a snapshot and the database is live,
      // so a figure that moved is reported and counted, and never blocks.
      status = "CHANGED";
      note =
        (fig.recorded !== null
          ? `recorded variance is ${signed2(fig.recorded)}, this run is ${signed2(delta)}`
          : "the report matched this exactly when it was measured") +
        `; this run's ${refName} rows differ from the report printed ${longDate(ref.printed)}: reported, not blocking`;
    }
    lines.push(line(TOTAL_LABEL[fig.metric], fig.report, actual, delta, status, note, count));
  }
  return lines;
}

/** print_reconciliation's RESULT line */
export function resultLine(lines: readonly Line[]): string {
  const n = (s: Status) => lines.filter((l) => l.status === s).length;
  return `RESULT: ${n("PASS")} PASS, ${n("KNOWN-VARIANCE")} KNOWN-VARIANCE, ${n("CHANGED")} CHANGED, ${n("FAIL")} FAIL, ${n("WARN")} WARN`;
}

// ---------------------------------------------------------------------------
// the output folder (export-tool/runner.py)
// ---------------------------------------------------------------------------

export interface FolderFile {
  name: string;
  modified: IsoDate;
  /** data rows in a CSV, or null for a log */
  rows: number | null;
  /** written by a run with the pending check off */
  provisional: boolean;
}

export type FolderOp =
  | { kind: "write"; name: string; note: string }
  | { kind: "rename"; name: string; to: string; note: string }
  | { kind: "remove"; name: string; note: string };

/** runner._parse_output_name: (window, basis) for a data CSV this tool wrote,
    else null. A pre-0.7 name has no basis suffix and was always move dates. The
    anomalies breakdown is not a data file. A name it cannot parse is never
    guessed at. */
export function parseOutputName(name: string): { span: [IsoDate, IsoDate]; basis: Basis | null } | null {
  if (!name.startsWith(OUTPUT_PREFIX) || !name.toLowerCase().endsWith(".csv")) return null;
  let stem = name.slice(OUTPUT_PREFIX.length, -".csv".length);
  if (stem.endsWith("_anomalies")) return null;
  let basis: Basis | null = null;
  for (const b of ["kill", "move"] as const) {
    if (stem.endsWith(`_${BASIS_SUFFIX[b]}`)) {
      basis = b;
      stem = stem.slice(0, -(BASIS_SUFFIX[b].length + 1));
      break;
    }
  }
  const span = parseLabel(stem);
  return span ? { span, basis } : null;
}

/** runner._data_files */
function dataFiles(folder: readonly FolderFile[]) {
  return folder.flatMap((f) => {
    const p = parseOutputName(f.name);
    return p ? [{ name: f.name, ...p }] : [];
  });
}

/** runner.find_same_window: exports of exactly this window under another
    name, such as the other basis. A good run replaces them, so a folder Power
    BI combines never holds the same period twice. */
export function findSameWindow(folder: readonly FolderFile[], w: Window, basis: Basis): string[] {
  const own = outputNameFor(w, basis);
  return dataFiles(folder)
    .filter((f) => f.span[0] === w.start && f.span[1] === w.end && f.name !== own)
    .map((f) => f.name);
}

/** runner.find_overlapping: files that cover some, but not exactly all, of
    the same days. Power BI would count those days twice, and the tool cannot
    know which file is wanted, so it warns. */
export function findOverlapping(folder: readonly FolderFile[], w: Window): string[] {
  return dataFiles(folder)
    .filter((f) => !(f.span[0] === w.start && f.span[1] === w.end) && f.span[0] <= w.end && w.start <= f.span[1])
    .map((f) => f.name);
}

/** runner._clear_superseded: after the new file exists, remove what it makes
    stale: this window's failed-attempt log, and any other data file for the
    same window with its anomalies breakdown. A file for a different or
    overlapping window is never touched. */
function clearSuperseded(folder: FolderFile[], w: Window, basis: Basis): { folder: FolderFile[]; ops: FolderOp[] } {
  const victims: [string, string][] = [
    [`${DIAG_PREFIX}FAILED_${fileStem(w, basis)}.log`, "failed attempt superseded by this run"],
  ];
  for (const name of findSameWindow(folder, w, basis)) {
    const other = parseOutputName(name)?.basis ?? null;
    const why =
      other === null
        ? "same period, pre-0.7 name (move dates); replaced by this run"
        : other === basis
          ? `same period under another name (${BASIS_TITLE[other].toLowerCase()}); replaced by this run`
          : `same period on the other basis (${BASIS_TITLE[other].toLowerCase()}); replaced by this run`;
    victims.push([name, why], [`${name.slice(0, -".csv".length)}_anomalies.csv`, "its anomalies breakdown, replaced by this run"]);
  }
  const ops: FolderOp[] = [];
  let next = folder;
  for (const [name, note] of victims) {
    if (next.some((f) => f.name === name)) {
      next = next.filter((f) => f.name !== name);
      ops.push({ kind: "remove", name, note });
    }
  }
  return { folder: next, ops };
}

/** Write or overwrite one file in the folder, kept in name order. */
function put(folder: readonly FolderFile[], file: FolderFile): FolderFile[] {
  return [...folder.filter((f) => f.name !== file.name), file].sort((a, b) => (a.name < b.name ? -1 : 1));
}

// ---------------------------------------------------------------------------
// one run (export-tool/runner.py, run_export)
// ---------------------------------------------------------------------------

export interface Database {
  movements: readonly Movement[];
  /** the pending-moves table */
  pending: readonly PendingMove[];
  reference: Reference;
  firstMoveDate: IsoDate;
}

export type Tone = "ok" | "warn" | "error";

export interface RunResult {
  window: Window;
  basis: Basis;
  ok: boolean;
  /** the status line's colour: green, amber or red */
  tone: Tone;
  message: string;
  /** the paragraphs under the status line */
  explanation: string[];
  exitCode: number;
  /** stopped by the pending gate, so "Convert anyway" is offered */
  pendingBlocked: boolean;
  /** converted with the pending check off */
  provisional: boolean;
  /** the Details pane */
  log: string[];
  lines: Line[];
  extract: ExtractRow[];
  rows: GmRow[];
  /** the extract row behind each CSV row, for the dates the CSV does not carry */
  kept: ExtractRow[];
  quality: QualityReport | null;
  outputName: string;
  anomaliesName: string | null;
  folder: FolderFile[];
  ops: FolderOp[];
}

/**
 * run_export: extract one window on one basis and publish the CSV.
 *
 * 1. The extractor: the pending gate (exit 2), the query, the basis counts,
 *    and exit 1 if the window holds no movements at all.
 * 2. The anomaly scan of the raw extract; its breakdown is written beside the
 *    output whenever it finds anything.
 * 3. The builder: reconcile, then the Sales rows, derived and sorted.
 * 4. Publish through a sibling .part file and one rename, so nothing ever
 *    reads a half-written CSV, then clear what the new file supersedes.
 *
 * Green when it published cleanly, amber when it published with caveats (odd
 * rows, a changed reference month), red when it stopped. A failed run keeps
 * its log beside the output as CSV_Converter_FAILED_<stem>.log.
 */
export function runExport(
  db: Database,
  folder: readonly FolderFile[],
  w: Window,
  basis: Basis,
  opts: { skipPending: boolean; today: IsoDate }
): RunResult {
  const outputName = outputNameFor(w, basis);
  const log: string[] = [
    `Period : ${w.title}`,
    `Window : ${describe(w)}`,
    `Basis  : ${BASIS_TITLE[basis]}, ${BASIS_NOTE[basis]}`,
    `Output : ${outputName}`,
    "Source : the feedlot's management database, over ODBC, read-only",
  ];
  if (opts.skipPending) {
    log.push("WARNING: the pending-movement check is OFF for this run. The result is PROVISIONAL and may be a short period.");
  }
  log.push("", "[1/2] querying the database (PowerShell over ODBC, SELECT only)");

  const base = {
    window: w, basis, outputName, provisional: opts.skipPending, lines: [] as Line[], extract: [] as ExtractRow[],
    rows: [] as GmRow[], kept: [] as ExtractRow[], quality: null, anomaliesName: null,
  };
  const failed = (exitCode: number, message: string, explanation: string[], pendingBlocked = false): RunResult => {
    const kept = `${DIAG_PREFIX}FAILED_${fileStem(w, basis)}.log`;
    return {
      ...base, ok: false, tone: "error", exitCode, pendingBlocked, log, message,
      explanation: [...explanation, `The full log was kept as ${kept}.`],
      folder: put(folder, { name: kept, modified: opts.today, rows: null, provisional: false }),
      ops: [{ kind: "write", name: kept, note: "the extractor's log, kept because the run failed" }],
    };
  };

  // the C8 pending gate
  if (opts.skipPending) {
    log.push(
      "WARN  the pending check was skipped. If month-end allocation has not finished, the allocated columns are " +
        "incomplete and this extract is a short month that will reconcile internally and still be wrong."
    );
  } else {
    const p = pendingInWindow(db.pending, w);
    log.push(`Pending moves in this window: ${p.count}.`);
    if (p.count > 0) {
      log.push(
        `ERROR ${plural(p.count, "unallocated movement")} inside this window (${p.first} to ${p.last}). The ` +
          "allocated columns are the output of the month-end allocation run, so those dates are not finished: any " +
          "figure from them would be wrong while looking internally consistent. Re-run after allocation.",
        "ERROR exiting with code 2."
      );
      return failed(2, "The database has not finished allocating this period.", [
        `There ${p.count === 1 ? "is 1 unallocated movement" : `are ${p.count} unallocated movements`} inside the ` +
          `range you asked for (${p.first} to ${p.last}). The allocated columns (cattle cost, feed cost, weights, ` +
          "head days) are the output of the month-end allocation run, so a period exported before it finishes " +
          "comes back short and still adds up correctly. That is the one kind of wrong nobody notices.",
        "Wait until the month is closed and allocation has run, then convert it again. If you need the file now, " +
          "use Convert anyway: the result is PROVISIONAL and may be short.",
      ], true);
    }
  }

  const extract = selectRows(db.movements, w, basis);
  log.push(basisCountsLine(basisCounts(db.movements, w, basis)));
  log.push(`Query returned ${plural(extract.length, "row")}.`);
  if (extract.length === 0) {
    log.push(
      `ERROR Zero rows for ${w.start} to ${addDays(w.end, 1)} (exclusive) with move types ${SELECTED_TYPES.join("/")}.`,
      "ERROR exiting with code 1."
    );
    return failed(1, "No movements were found in that period.", [
      `The invented database holds movements from ${longDate(db.firstMoveDate)} onward. If the period should ` +
        "have data, check the dates.",
    ]);
  }
  const periods = periodsPresent(extract);
  log.push(
    `Periods present: ${periods.map((p) => `${p}=${extract.filter((r) => periodOf(r.moveDate) === p).length}`).join(", ")}.`
  );

  // the anomaly scan, written beside the output whenever it finds anything
  const ops: FolderOp[] = [];
  let next = [...folder];
  const quality = scan(extract);
  let anomaliesName: string | null = null;
  if (quality.findings.length) {
    anomaliesName = `${OUTPUT_PREFIX}${fileStem(w, basis)}_anomalies.csv`;
    const listed = listedFindings(quality).length;
    next = put(next, { name: anomaliesName, modified: opts.today, rows: listed, provisional: opts.skipPending });
    ops.push({ kind: "write", name: anomaliesName, note: `${plural(listed, "row")} listed, worst first` });
    log.push("", ...summarise(quality), `  -> ${plural(listed, "row")} listed in ${anomaliesName}`);
  }

  // the builder
  log.push("", "[2/2] building the report columns");
  const inferred = inferPeriod(extract);
  log.push(`period: ${inferred} [inferred from move dates]`);
  const killBasis = basis === "kill";
  if (killBasis) {
    log.push(
      "date basis: KILL dates. Sales rows were selected by kill date; the report figures on record " +
        `(${monthWords(db.reference.period)}) are move-dates figures and are not graded against this extract.`
    );
  }
  if (periods.length > 1) {
    const hasRef = periods.includes(db.reference.period);
    log.push(
      `the extract spans ${periods.length} periods: ${periods[0]} to ${periods[periods.length - 1]}; only ` +
        `${db.reference.period} has report figures on record, so only its rows are graded` +
        (!killBasis && hasRef ? "" : killBasis ? "; they are not graded on the kill-dates basis" : "; this extract has none of them")
    );
  }
  const lines = reconcile(extract, db.reference, { gradeReference: !killBasis });
  log.push(resultLine(lines));
  const changed = lines.filter((l) => l.status === "CHANGED").length;
  const warned = lines.filter((l) => l.status === "WARN").length;
  if (changed) {
    log.push(
      `  ${changed} CHANGED line(s): ${monthWords(db.reference.period)} no longer matches the report printed ` +
        `${longDate(db.reference.printed)}. Reported, not blocking.`
    );
  }
  if (warned) {
    log.push(`  ${warned} WARN line(s) are data-quality findings: reported, listed in the anomalies file, not blocking.`);
  }
  const fails = lines.filter((l) => l.status === "FAIL").length;
  if (fails) {
    log.push(`${fails} FAILED reconciliation line(s): nothing written.`);
    return {
      ...base, ok: false, tone: "error", exitCode: 1, pendingBlocked: false, log, lines, extract, quality,
      anomaliesName, message: "The reconciliation did not pass.",
      explanation: ["A move type has no section, or gross sales came from the wrong column. Nothing was written, on purpose."],
      folder: next, ops,
    };
  }
  const { rows, kept } = build(extract);
  log.push(`emitting Sales only: ${plural(rows.length, "row")} x ${TARGET_COLUMNS.length} columns`);

  // publish: a sibling .part file, then one rename
  const part = `${outputName}.part`;
  const existed = next.some((f) => f.name === outputName);
  ops.push(
    { kind: "write", name: part, note: `${plural(rows.length, "row")} plus the header` },
    { kind: "rename", name: part, to: outputName, note: existed ? "replaces the earlier export of this window in one step" : "one atomic step" }
  );
  next = put(next, { name: outputName, modified: opts.today, rows: rows.length, provisional: opts.skipPending });
  log.push("", `WROTE ${plural(rows.length, "row")} -> ${outputName}`);
  const cleared = clearSuperseded(next, w, basis);
  next = cleared.folder;
  ops.push(...cleared.ops);
  for (const op of cleared.ops) log.push(`  removed ${op.name}, ${op.note}`);

  // the status line
  const odd = oddFindings(quality).length;
  let message = `Converted ${plural(rows.length, "row")} for ${w.span} (${BASIS_TITLE[basis].toLowerCase()}).`;
  if (changed) {
    message += ` ${monthWords(db.reference.period)} no longer matches the report it is checked against; the comparison is in Details.`;
  }
  if (odd && anomaliesName) {
    message += ` ${odd === 1 ? "1 odd row" : `${odd} odd rows`} in the database's data ${odd === 1 ? "is" : "are"} listed in ${anomaliesName}; the run did not stop for ${odd === 1 ? "it" : "them"}.`;
  }
  const caveats = changed > 0 || (odd > 0 && anomaliesName !== null);
  return {
    ...base, ok: true, tone: caveats ? "warn" : "ok", exitCode: 0, pendingBlocked: false, message, explanation: [],
    log, lines, extract, rows, kept, quality, anomaliesName, folder: next, ops,
  };
}

/** The folder as a series of earlier runs left it, each one the same runExport. */
export function replayRuns(
  db: Database,
  runs: ReadonlyArray<{ on: IsoDate; year: number; month: number; basis: Basis }>
): FolderFile[] {
  return runs.reduce<FolderFile[]>(
    (folder, r) => runExport(db, folder, specificMonth(r.year, r.month), r.basis, { skipPending: false, today: r.on }).folder,
    []
  );
}

// ---------------------------------------------------------------------------
// small formatters shared with the view
// ---------------------------------------------------------------------------

function group3(n: number, dp: number): string {
  const [int = "0", frac] = Math.abs(n).toFixed(dp).split(".");
  const neg = n < 0 && Number(Math.abs(n).toFixed(dp)) !== 0;
  return `${neg ? "-" : ""}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${frac ? `.${frac}` : ""}`;
}

/** Python's f"{x:,.0f}" */
export const fmt0 = (n: number) => group3(n, 0);
/** Python's f"{x:,.2f}" */
export const fmt2 = (n: number) => group3(n, 2);
/** Python's f"{x:+,.2f}": a negative that rounds to zero still prints "-0.00" */
export const signed2 = (n: number) => (n < 0 || Object.is(n, -0) ? "-" : "+") + fmt2(Math.abs(n));
/** grouped thousands, a fixed number of decimals */
export const fmtFixed = (n: number, dp: number) => group3(n, dp);

export function plural(n: number, word: string): string {
  return `${fmt0(n)} ${word}${n === 1 ? "" : "s"}`;
}

/** 12 May 2026 */
export function longDate(d: IsoDate): string {
  const p = ymd(d);
  return `${p.d} ${monthAbbr(p.m)} ${p.y}`;
}

/** "2602" as February 2026 */
export function monthWords(period: string): string {
  return `${monthName(Number(period.slice(2, 4)))} 20${period.slice(0, 2)}`;
}
