/**
 * The Docket Checker's rules: a TypeScript port of the production Office Scripts that read a
 * harvest docket photo and check it against the farm's Excel Hectare Log. Pure functions, no React.
 *
 * In production a Power Automate flow runs read-docket.main.ts on each photo that lands in a
 * farm's folder, with Document Intelligence's words for it: values.ts turns the words into numbers
 * and a date and asks about what one sheet can't vouch for, names.ts matches the names to the farm's
 * lists, and checks.ts holds the meters and the date to the machine's last docket in the log. When
 * a person presses Confirm, write-docket.main.ts writes the docket into the log.
 *
 * Production's names are kept so the two read side by side, and every Why line is production's
 * text, word for word. Two shapes differ, both for the screen: a flag keeps the cells it is about
 * beside its text (production keeps the text alone), and writeDocket returns the changed sheet
 * instead of writing into a workbook.
 */

import { cloneSheet, getFormulaR1C1, recalc, setFormulaR1C1, setNumberFormat, setValue, type CellValue, type Sheet } from "./sheet";

// ---- common.ts: what the pieces share --------------------------------------------------------

export type Num = number | null;

export const TEXT_FIELDS: string[] = ["docket_no", "machine_id", "property", "paddock", "date", "operator"];
export const METERS: string[] = ["rotor", "engine", "area"];
export const NUMBER_FIELDS: string[] = ["rotor_finish", "rotor_start", "rotor_total", "engine_finish",
  "engine_start", "engine_total", "area_finish", "area_start", "area_total"];
export const FIELDS: string[] = TEXT_FIELDS.concat(NUMBER_FIELDS);

/** One line of Why, and the cells it is about. */
export interface Flag {
  why: string;
  about: string[];
}

export interface DocketRecord {
  docket_no: string | null;
  machine_id: string | null;
  property: string | null;
  paddock: string | null;
  date: string | null;
  operator: string | null;
  numbers: Record<string, Num>;
  /** The cells a person is asked to check: the amber ones. */
  needs_review: string[];
  flags: Flag[];
  /** Cells asked about for a reason no list or log settles: a correction written over the line. */
  sticky: string[];
  raw: Record<string, string>;
  confidence: Record<string, number>;
  checked_against: string | null;
}

// fmtG mirrors common.ts fmtG: Python's '{:g}', six significant digits, trailing zeros dropped.
export function fmtG(x: number): string {
  const parts = x.toExponential(5).split("e");
  const exp = Number(parts[1]);
  if (exp < -4 || exp >= 6) {
    return String(parseFloat(parts[0] ?? "")) + "e" + (exp < 0 ? "-" : "+") + String(Math.abs(exp)).padStart(2, "0");
  }
  return String(parseFloat(x.toPrecision(6)));
}

// fixed2 mirrors common.ts fixed2: Python's '{:.2f}', an exact binary tie going to the even digit.
export function fixed2(x: number): string {
  const y = x * 100;
  const f = Math.floor(y);
  const n = y - f === 0.5 ? (f % 2 === 0 ? f : f + 1) : Math.round(y);
  return (n / 100).toFixed(2);
}

// pyRepr mirrors common.ts pyRepr: Python's repr of a string, as the flags quote what was read.
export function pyRepr(s: string): string {
  if (s.indexOf("'") >= 0 && s.indexOf('"') < 0) {
    return '"' + s + '"';
  }
  return "'" + s.split("\\").join("\\\\").split("'").join("\\'") + "'";
}

// seqRatio mirrors common.ts seqRatio: Python's difflib.SequenceMatcher(None, a, b).ratio(), twice
// the characters matched over both lengths, the matches found as CPython finds them (the longest
// block, then left and right of it).
export function seqRatio(a: string, b: string): number {
  const total = a.length + b.length;
  return total ? (2 * seqMatched(a, 0, a.length, b, 0, b.length)) / total : 1;
}

function seqMatched(a: string, alo: number, ahi: number, b: string, blo: number, bhi: number): number {
  if (alo >= ahi || blo >= bhi) {
    return 0;
  }
  // Of two blocks as long, the one ending first in a, then first in b.
  let besti = alo;
  let bestj = blo;
  let bestsize = 0;
  let j2len: Record<number, number> = {};
  for (let i = alo; i < ahi; i++) {
    const next: Record<number, number> = {};
    for (let j = blo; j < bhi; j++) {
      if (b[j] !== a[i]) {
        continue;
      }
      const k = (j2len[j - 1] ?? 0) + 1;
      next[j] = k;
      if (k > bestsize) {
        besti = i - k + 1;
        bestj = j - k + 1;
        bestsize = k;
      }
    }
    j2len = next;
  }
  if (bestsize === 0) {
    return 0;
  }
  return bestsize + seqMatched(a, alo, besti, b, blo, bestj) +
    seqMatched(a, besti + bestsize, ahi, b, bestj + bestsize, bhi);
}

// squash mirrors common.ts squash: lower case, single spaces; what makes two names the same name.
export function squash(value: string | null): string {
  return (value || "").toLowerCase().split(/\s+/).filter((t) => t.length > 0).join(" ");
}

// isoDate mirrors common.ts isoDate: yyyy-mm-dd, or null for a day the calendar hasn't got.
export function isoDate(y: number, m: number, d: number): string | null {
  if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1) {
    return null;
  }
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0;
  if (d > days) {
    return null;
  }
  const pad = (n: number, w: number) => String(n).padStart(w, "0");
  return pad(y, 4) + "-" + pad(m, 2) + "-" + pad(d, 2);
}

// dayNumber mirrors checks.ts dayNumber: days since 1970, to count the days between two dates.
export function dayNumber(iso: string): number {
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000;
}

// ---- values.ts: what was read, as numbers and dates, and what one sheet can check of itself ------

/** A cell read less surely than this is put to a person. */
export const REVIEW_BELOW = 0.80;
/** A parsed date less sure than this is asked about. */
const DATE_DOUBT = 0.5;

// Letters a hand's digits are read as, in a box that is mostly digits.
const DIGITISH: Record<string, string> = { O: "0", o: "0", D: "0", l: "1", I: "1", "|": "1",
  S: "5", s: "5", B: "8", Z: "2", z: "2", ",": "." };

// toNumber mirrors values.ts toNumber: '1300.71' is 1300.71, '13 00.71' too, '1297 hrs' is 1297,
// '72-13' is 72.13, '-' is null, and '. 3' is 0.3 (a day total written without its nought). In a box
// at least 60% digits, the letters above are read as the digits they look like: '14S2' is 1452.
export function toNumber(text: string | null): Num {
  if (!text) {
    return null;
  }
  let t = text.replace(/\s+/g, "").replace(/(hrs?|hours|ha)$/i, "");
  let digits = 0;
  for (const c of t) {
    if (c >= "0" && c <= "9") {
      digits++;
    }
  }
  if (digits === 0) {
    return null;
  }
  if (digits / t.length >= 0.6) {
    t = t.split("").map((c) => DIGITISH[c] ?? c).join("");
  }
  if (t.indexOf(".") < 0) {
    t = t.replace(/(?<=\d)-(?=\d)/, ".");
  }
  t = t.replace(/[^0-9.]/g, "");
  if (t.split(".").length - 1 > 1) {
    const at = t.lastIndexOf(".");
    t = t.slice(0, at).split(".").join("") + "." + t.slice(at + 1);
  }
  t = t.replace(/\.+$/g, "");
  if (/^\.[0-9]{1,2}$/.test(t)) {
    t = "0" + t;
  }
  t = t.replace(/^\.+/g, "");
  if (!t) {
    return null;
  }
  return Number(t);
}

// ---- dates ----

const MONTHS: [string, string][] = [["jan", "1"], ["feb", "2"], ["mar", "3"], ["apr", "4"], ["may", "5"],
  ["jun", "6"], ["jul", "7"], ["aug", "8"], ["sep", "9"], ["oct", "10"], ["nov", "11"], ["dec", "12"]];

export interface DateRead {
  iso: string | null;
  conf: number;
  note: string;
}

// yearOf mirrors values.ts yearOf: a two-digit year goes to the nearest century, never silently to
// the season's year.
function yearOf(n: number, hint: number): number {
  if (n >= 1000) {
    return n;
  }
  if (n >= 100) {
    return 2000 + (n % 100);
  }
  const century = hint - (hint % 100);
  const cands = [century - 100 + n, century + n, century + 100 + n];
  let best = century - 100 + n;
  for (const y of cands) {
    const k = Math.abs(y - hint);
    const kb = Math.abs(best - hint);
    if (k < kb || (k === kb && (y > hint ? 1 : 0) < (best > hint ? 1 : 0))) {
      best = y;
    }
  }
  return best;
}

// yearEvidence mirrors values.ts yearEvidence: a written year more than one off the season keeps
// its value but loses its confidence.
function yearEvidence(n: number, hint: number, conf: number, note: string): DateRead {
  const year = yearOf(n, hint);
  if (Math.abs(year - hint) > 1) {
    return { iso: String(year), conf: Math.min(conf, 0.45),
      note: note + "; written year " + year + " differs from expected " + hint };
  }
  return { iso: String(year), conf: conf, note: note };
}

function dated(year: number, m: number, d: number, conf: number, note: string): DateRead {
  const iso = isoDate(year, m, d);
  return iso === null ? { iso: null, conf: 0.0, note: "impossible date" } : { iso: iso, conf: conf, note: note };
}

// parseDate mirrors values.ts parseDate: a handwritten date, day first, with a named month, with
// separators or without, its confidence lower where day and month could trade places.
export function parseDate(raw: string | null, hint: number): DateRead {
  if (!raw || !raw.trim()) {
    return { iso: null, conf: 0.0, note: "empty" };
  }
  let text = raw.trim();
  // A corrected date can transcribe as two attempts; the last one stands.
  if (text.indexOf("|") >= 0) {
    const parts = text.split("|");
    text = (parts[parts.length - 1] ?? "").trim();
  }
  text = text.replace(/(\d{1,2})\s*(?:st|nd|rd|th)\b/gi, "$1");
  const low = text.toLowerCase();
  // 12 October 24, 13th October, October 13 2024
  let mon: number | null = null;
  for (const [name, number] of MONTHS) {
    if (low.indexOf(name) >= 0) {
      mon = Number(number);
      break;
    }
  }
  if (mon !== null) {
    const nums = (low.match(/\d+/g) || []).map((s) => parseInt(s, 10));
    let day: number | null = null;
    for (const n of nums) {
      if (1 <= n && n <= 31) {
        day = n;
        break;
      }
    }
    let yr: number | null = null;
    for (const n of nums) {
      if (n !== day && (n > 31 || n >= 20)) {
        yr = n;
        break;
      }
    }
    if (day) {
      if (yr === null) {
        return dated(hint, mon, day, 0.80, "year taken from the photo");
      }
      const ev = yearEvidence(yr, hint, 0.93, "month named");
      return dated(Number(ev.iso), mon, day, ev.conf, ev.note);
    }
  }
  // 12-10-24, 18/10/24, 20.10.2024: day first.
  const parts = text.split(/[\s./\-\\]+/).filter((p) => /^\d+$/.test(p));
  if (parts.length === 3) {
    const [p0 = "", p1 = "", p2 = ""] = parts;
    let d = parseInt(p0, 10);
    let m = parseInt(p1, 10);
    const y = parseInt(p2, 10);
    let note: string;
    let conf: number;
    if (m > 12 && d <= 12) {
      const t = d;
      d = m;
      m = t;
      note = "read as month-first (day > 12)";
      conf = 0.80;
    } else {
      note = "day-first";
      conf = d > 12 ? 0.90 : 0.74;
    }
    const ev = yearEvidence(y, hint, conf, note);
    return dated(Number(ev.iso), m, d, ev.conf, ev.note);
  }
  if (parts.length === 2 && hint) {
    const [p0 = "", p1 = ""] = parts;
    return dated(hint, parseInt(p1, 10), parseInt(p0, 10), 0.72, "year taken from the photo");
  }
  // No separators at all (271024), or with a year digit invented (2710124).
  const compact = text.replace(/\D/g, "");
  if (compact.length >= 6 && compact.length <= 8) {
    let d = parseInt(compact.slice(0, 2), 10);
    let m = parseInt(compact.slice(2, 4), 10);
    const y = parseInt(compact.slice(4), 10);
    let base: number;
    let note: string;
    if (m > 12 && d <= 12) {
      const t = d;
      d = m;
      m = t;
      base = 0.80;
      note = "no separators; read as month-first (day > 12)";
    } else {
      base = d > 12 ? 0.90 : 0.74;
      note = "no separators; day first";
    }
    const ev = yearEvidence(y, hint, base, note);
    return dated(Number(ev.iso), m, d, ev.conf, ev.note);
  }
  // Five digits is the same form with the day's leading zero lost: 21024 is 2/10/24.
  if (compact.length === 5) {
    const ev = yearEvidence(parseInt(compact.slice(3), 10), hint, 0.70, "no separators; leading zero assumed");
    return dated(Number(ev.iso), parseInt(compact.slice(1, 3), 10), parseInt(compact.slice(0, 1), 10), ev.conf, ev.note);
  }
  return { iso: null, conf: 0.0, note: "unrecognised format" };
}

// A docket is photographed within days of being written, or weeks at the season's end: a date more
// than 60 days before the day it was read, or after that day, is asked about. (A day's grace after:
// the flow's clock runs on UTC, half a day behind the farms.)
const DATE_BACK_DAYS = 60;
const DATE_AHEAD_DAYS = 1;

export interface DateSettled {
  iso: string;
  why: string | null;
}

// settleDate mirrors values.ts settleDate: the date to file, and why it is asked about (or null).
// A year more than one off the season's is a misread: the season's year is filed and the date asked
// about, so a person confirms it rather than retyping it. A date read month first is asked. And a
// date outside the 60 days before the day the docket was read is tried in that day's year, and the
// year before, before it is asked about.
export function settleDate(value: string, conf: number, note: string, season: number, today: string | null): DateSettled {
  let when = value;
  let why: string | null = conf < DATE_DOUBT || note.indexOf("month-first") >= 0 ? "date: " + note : null;
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const year = Number(value.slice(0, 4));
  const inSeason = isoDate(season, month, day);
  if (Math.abs(year - season) > 1 && inSeason !== null) {
    why = "date: year read as " + year + "; taken as " + season + ", this season's";
    when = inSeason;
  }
  if (today !== null) {
    const now = dayNumber(today);
    const fits = (d: string | null): boolean => d !== null && now - DATE_BACK_DAYS <= dayNumber(d) &&
      dayNumber(d) <= now + DATE_AHEAD_DAYS;
    if (!fits(when)) {
      const thisYear = Number(today.slice(0, 4));
      let other: string | null = null;
      for (const y of [thisYear, thisYear - 1]) {
        const d = isoDate(y, month, day);
        if (fits(d)) {
          other = d;
          break;
        }
      }
      if (other !== null) {
        why = "date: year read as " + Number(when.slice(0, 4)) + "; taken as " + Number(other.slice(0, 4)) +
          ", when the docket was read";
        when = other;
      } else {
        const lastYear = isoDate(thisYear - 1, month, day);
        if (dayNumber(when) > now + DATE_AHEAD_DAYS && lastYear !== null) {
          when = lastYear; // never a day that hasn't come
        }
        why = "date " + when + " is not in the " + DATE_BACK_DAYS + " days before the docket was read, " + today;
      }
    }
  }
  return { iso: when, why: why };
}

// ---- the record ----

interface Doubt {
  fields: string[];
  why: string;
}

function addReview(rec: DocketRecord, f: string): void {
  if (rec.needs_review.indexOf(f) < 0) {
    rec.needs_review.push(f);
  }
}

// makeRecord mirrors values.ts makeRecord: the read text made into values, and the cells asked
// about: a box read but not understood, a cell read under REVIEW_BELOW, each doubt the reader had,
// and whatever the docket's own arithmetic contradicts.
function makeRecord(raw: Record<string, string>, conf: Record<string, number>, doubtsIn: Doubt[],
  season: number, today: string | null): DocketRecord {
  const rec: DocketRecord = { docket_no: null, machine_id: null, property: null, paddock: null, date: null,
    operator: null, numbers: {}, needs_review: [], flags: [], sticky: [], raw: raw, confidence: conf,
    checked_against: null };
  const doubts = doubtsIn.slice();
  for (const f of TEXT_FIELDS) {
    const text = raw[f] || null;
    let value: string | null;
    if (f === "date") {
      const read = text ? parseDate(text, season) : { iso: null, conf: 0.0, note: "" };
      value = read.iso;
      if (value !== null) {
        const settled = settleDate(value, read.conf, read.note, season, today);
        value = settled.iso;
        if (settled.why !== null) {
          doubts.push({ fields: ["date"], why: settled.why });
        }
      }
    } else if (f === "docket_no") {
      value = text ? text.replace(/\D/g, "") : null;
      value = value || null;
    } else {
      value = text;
    }
    setText(rec, f, value);
    if (text && value === null) {
      rec.needs_review.push(f);
    }
  }
  for (const f of NUMBER_FIELDS) {
    const text = raw[f] || null;
    const value = toNumber(text);
    rec.numbers[f] = value;
    if (text && value === null) {
      rec.needs_review.push(f);
    }
  }
  for (const f of FIELDS) {
    const c = conf[f] ?? null;
    if (raw[f] && c !== null && c < REVIEW_BELOW && rec.needs_review.indexOf(f) < 0) {
      rec.needs_review.push(f);
    }
  }
  for (const dbt of doubts) {
    rec.flags.push({ why: dbt.why, about: dbt.fields });
    for (const f of dbt.fields) {
      addReview(rec, f);
    }
  }
  arithmetic(rec);
  return rec;
}

export function setText(rec: DocketRecord, f: string, value: string | null): void {
  switch (f) {
    case "docket_no": rec.docket_no = value; break;
    case "machine_id": rec.machine_id = value; break;
    case "property": rec.property = value; break;
    case "paddock": rec.paddock = value; break;
    case "date": rec.date = value; break;
    case "operator": rec.operator = value; break;
  }
}

export function getText(rec: DocketRecord, f: string): string | null {
  switch (f) {
    case "docket_no": return rec.docket_no;
    case "machine_id": return rec.machine_id;
    case "property": return rec.property;
    case "paddock": return rec.paddock;
    case "date": return rec.date;
    case "operator": return rec.operator;
  }
  return null;
}

/** A number cell's value, null when it is blank or wasn't read. */
export function numberAt(rec: DocketRecord, f: string): Num {
  return rec.numbers[f] ?? null;
}

// arithmetic mirrors values.ts arithmetic: what a sheet can check without any history. No meter runs
// backwards, a written day total is finish minus start (within 0.051), and the rotor turns only
// while the engine runs. Meters read in whole hours each put a day up to an hour out, so there an
// hour over is rounding.
function arithmetic(rec: DocketRecord): void {
  const flag = (fields: string[], why: string) => {
    rec.flags.push({ why: why, about: fields });
    for (const b of fields) {
      addReview(rec, b);
    }
  };
  for (const m of METERS) {
    const s = numberAt(rec, m + "_start");
    const f = numberAt(rec, m + "_finish");
    const t = numberAt(rec, m + "_total");
    if (s !== null && f !== null && f < s) {
      flag([m + "_start", m + "_finish"], m + ": finish " + fmtG(f) + " is below start " + fmtG(s));
    }
    if (s !== null && f !== null && t !== null && Math.abs((f - s) - t) > 0.051) {
      flag([m + "_start", m + "_finish", m + "_total"],
        m + ": " + fmtG(f) + " - " + fmtG(s) + " is not the written " + fmtG(t));
    }
  }
  const rs = numberAt(rec, "rotor_start");
  const rf = numberAt(rec, "rotor_finish");
  const es = numberAt(rec, "engine_start");
  const ef = numberAt(rec, "engine_finish");
  const whole = rs !== null && rf !== null && es !== null && ef !== null &&
    Number.isInteger(rs) && Number.isInteger(rf) && Number.isInteger(es) && Number.isInteger(ef);
  const slack = whole ? 1.0 : 0.051;
  if (rs !== null && rf !== null && es !== null && ef !== null && rf >= rs && ef >= es &&
    (rf - rs) > (ef - es) + slack) {
    flag(["rotor_start", "rotor_finish", "engine_start", "engine_finish"],
      "rotor ran " + fmtG(rf - rs) + " h but the engine only " + fmtG(ef - es) + " h");
  }
}

// ---- the reader's rules for a box, once its words are placed ----

/** One word as Document Intelligence returned it. */
export interface Word {
  text: string;
  conf: number;
}

/** What was placed in one box by the printed labels: its words, grouped into runs (a gap between
    two runs makes them two numbers), and how many lines it spans. */
export interface Box {
  words: Word[];
  runs: Word[][];
  lines: number;
}

/** A photo's words, placed. In production layout.ts's locate() places them by the printed labels;
    in the miniature they arrive already placed. */
export interface Placed {
  names: string[];
  located: Record<string, Box>;
  /** Name fields with handwriting above their line, and what it says. */
  aboveNames: string[];
  above: Record<string, string>;
}

// A word read with less confidence than SCRIBBLE, beside one read with at least SURE_WORD, is a
// scribble, not a digit group.
const SCRIBBLE = 0.30;
const SURE_WORD = 0.80;

function digitsIn(text: string): boolean {
  return /[0-9]/.test(text);
}

// unitLike mirrors values.ts unitLike: letters and no digit (hrs, ha, h), and never only letters a
// digit is misread as ("OO" for 00, "B" for 8).
function unitLike(text: string): boolean {
  const t = text.replace(/[^A-Za-z]/g, "");
  if (!t || digitsIn(text)) {
    return false;
  }
  if (t.toLowerCase() === "h") {
    return true;
  }
  if (t.length < 2) {
    return false;
  }
  for (const c of t.split("")) {
    if ("OoDlISsBZz".indexOf(c) < 0) {
      return true;
    }
  }
  return false;
}

// writtenApart mirrors values.ts writtenApart: two runs on one line that are one number (three
// digits or more, then exactly two). Shorter, they are two numbers, one of them struck out.
function writtenApart(runs: Word[][]): string | null {
  if (runs.length !== 2) {
    return null;
  }
  const whole = (runs[0] ?? []).map((w) => w.text).join("").split(" ").join("");
  const part = (runs[1] ?? []).map((w) => w.text).join("").split(" ").join("");
  return /^[0-9]{3,}$/.test(whole) && /^[0-9]{2}$/.test(part) ? whole + "." + part : null;
}

// fromLayout mirrors values.ts fromLayout, from the point its words are placed: what is written
// beside a number (a unit is dropped, any other mark dropped and asked about), a number written
// apart, two numbers in one box (the surer kept, and asked), a scribble beside a number, a unit read
// as digits, more than two decimals (asked whatever the arithmetic says), and handwriting above a
// name's line (a correction: asked whatever the list says). Then makeRecord makes the record.
export function fromLayout(placed: Placed, season: number, today?: string): DocketRecord {
  const raw: Record<string, string> = {};
  const conf: Record<string, number> = {};
  const doubts: Doubt[] = [];
  // Cells asked about for a reason no list, log or arithmetic settles.
  const sticky: string[] = [];
  const minConf = (ws: Word[]) => ws.reduce((m, w) => Math.min(m, w.conf), Infinity);
  const joined = (ws: Word[]) => ws.map((w) => w.text).join(" ");
  // Whether this docket's meters are read to the hundredth: only then can "420" and "04" in one box
  // be 420.04.
  let decimals = false;
  for (const f of placed.names) {
    const loc = placed.located[f];
    if (loc && NUMBER_FIELDS.indexOf(f) >= 0 && /[0-9][.\-][0-9][0-9](?![0-9A-Za-z_])/.test(joined(loc.words))) {
      decimals = true;
    }
  }
  for (const f of placed.names) {
    const loc = placed.located[f];
    if (!loc) {
      continue;
    }
    let words = loc.words;
    let runs = loc.runs;
    const isNumber = NUMBER_FIELDS.indexOf(f) >= 0;
    if (isNumber && words.some((w) => digitsIn(w.text))) {
      // A unit beside a number is left out, and nothing asked; any other mark is left out too, and
      // the box asked about: it may hide a digit.
      const units = words.filter((w) => unitLike(w.text));
      const marks = words.filter((w) => !digitsIn(w.text) && !unitLike(w.text) &&
        w.text.replace(/^[.,\-]+|[.,\-]+$/g, "") !== "");
      if (units.length || marks.length) {
        const gone = units.concat(marks);
        words = words.filter((w) => gone.indexOf(w) < 0);
        runs = runs.map((run) => run.filter((w) => gone.indexOf(w) < 0)).filter((run) => run.length > 0);
      }
      if (marks.length) {
        doubts.push({ fields: [f], why: f + ": a mark read as " + joined(marks) + " left out; read " + joined(words) });
      }
    }
    const apart = isNumber && loc.lines === 1 && decimals ? writtenApart(runs) : null;
    if (apart !== null) {
      doubts.push({ fields: [f], why: f + ": written apart, " + runs.map((run) => joined(run)).join(" and ") +
        "; read as " + apart });
      raw[f] = apart;
      conf[f] = minConf(words);
      continue;
    }
    if (isNumber && runs.length > 1) {
      let best = runs[0] ?? [];
      for (const run of runs) {
        if (minConf(run) > minConf(best)) {
          best = run;
        }
      }
      words = best;
      const others = runs.filter((run) => run !== best).map((run) => joined(run)).join(", ");
      doubts.push({ fields: [f], why: f + ": two numbers in the box; kept the surer, " + joined(words) +
        ", over " + others });
    }
    if (isNumber && words.some((w) => w.conf >= SURE_WORD)) {
      const scribbles = words.filter((w) => w.conf < SCRIBBLE);
      if (scribbles.length) {
        words = words.filter((w) => w.conf >= SCRIBBLE);
        doubts.push({ fields: [f], why: f + ": a scribble read as " + joined(scribbles) + " left out; read " +
          joined(words) });
      }
    }
    const first = words[0];
    if (isNumber && first && words.length > 1 && /^[0-9]+[.][0-9]{2}$/.test(first.text) &&
      words.slice(1).every((w) => /^[0-9A-Za-z]{1,3}$/.test(w.text))) {
      // A reading to the hundredth with a short word after it: its unit, read with digits in it.
      doubts.push({ fields: [f], why: f + ": " + joined(words.slice(1)) + " after " + first.text +
        " left out: a unit read as digits?" });
      words = words.slice(0, 1);
    }
    let text = joined(words);
    conf[f] = minConf(words);
    const value = isNumber ? toNumber(text) : null;
    if (value !== null && Math.round(value * 100) / 100 !== value) {
      // No meter here reads past the hundredth: something else was read into the number. As one
      // word, the reading is what comes before; either way the box is asked about (sticky).
      const whole = /^([0-9]+[.][0-9]{2})[0-9]+$/.exec(text);
      if (whole !== null) {
        doubts.push({ fields: [f], why: f + ": read as " + text + "; the digits past the hundredth left out: " +
          "a unit read as digits? Check it against the photo" });
        text = whole[1] ?? text;
      } else {
        doubts.push({ fields: [f], why: f + ": " + text + " has more than two decimals: check it against the photo" });
      }
      sticky.push(f);
    }
    raw[f] = text;
  }
  // Handwriting over a name's line is most likely a correction: asked, and a match on the list
  // doesn't settle it, for the word below, struck out, may be one.
  for (const f of placed.aboveNames) {
    doubts.push({ fields: [f], why: f + ": " + pyRepr(placed.above[f] ?? "") +
      " is written above the line: a correction? Check it against the photo" });
  }
  const rec = makeRecord(raw, conf, doubts, season, today || null);
  rec.sticky = sticky.concat(placed.aboveNames);
  // Production's last two questions here are about the placing itself (a docket number read into
  // the machine ID's box, and no printed meter grid found at all), so they stay with layout.ts.
  return rec;
}

// ---- names.ts: what was read, matched to the farm's Docket Names by spelling ---------------------

/** A match this close is the name. */
const SNAP = 0.82;
/** On an established list, a match this close is offered, and asked about. */
const REVIEW = 0.62;
/** A list this long is established. */
const ESTABLISHED = 3;
const WORD_MATCH = 0.80;
const SHORTEST_REPAIRABLE = 2;
// Words that tell one block from the next (Bore East, Bore West): never merged by spelling.
const QUALIFIERS: string[] = ("north south east west ne nw se sw upper lower top bottom front back " +
  "near far big little large small old new left right inner outer main extra").split(" ");
const LETTERISH_DIGITS = "0125";

export type MatchStatus = "exact" | "snapped" | "weak" | "new" | "unknown" | "empty";
/** What each way of placing a name is worth. */
const STATUS_CONFIDENCE: Record<MatchStatus, number> = { exact: 0.97, snapped: 0.92, weak: 0.55, new: 0.90,
  unknown: 0.45, empty: 1.0 };
/** A name decided at or above this is accepted. */
const NAME_ACCEPT = 0.85;

export interface NameList {
  /** The names, then their other spellings: what a read is matched to. */
  entries: string[];
  /** The office's list is the list: a name it doesn't hold is asked about. */
  complete: boolean;
  /** Other spellings, each with the name it stands for. */
  aliases: Record<string, string>;
}

export interface NameLists {
  machine_id: NameList;
  property: NameList;
  paddock: NameList;
  operator: NameList;
}

export interface Snapped {
  value: string | null;
  score: number;
  status: MatchStatus;
}

// lexNorm mirrors names.ts lexNorm: lower case, letters and digits only, and the handwriting
// confusions that survive into a transcript made the same (o and 0, l and 1, s and 5, ...).
function lexNorm(s: string): string {
  let t = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const swaps: [string, string][] = [["o", "0"], ["g", "0"], ["l", "1"], ["i", "1"], ["s", "5"], ["z", "2"], ["w", "u"]];
  for (const [from, to] of swaps) {
    t = t.split(from).join(to);
  }
  return t;
}

// editRatio mirrors names.ts editRatio: similarity from edit distance.
function editRatio(a: string, b: string): number {
  if (!a || !b) {
    return 0.0;
  }
  if (a === b) {
    return 1.0;
  }
  let prev: number[] = [];
  for (let j = 0; j <= b.length; j++) {
    prev.push(j);
  }
  for (let i = 1; i <= a.length; i++) {
    const cur: number[] = [i];
    for (let j = 1; j <= b.length; j++) {
      cur.push(Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + (a[i - 1] !== b[j - 1] ? 1 : 0)));
    }
    prev = cur;
  }
  return 1.0 - (prev[b.length] ?? 0) / Math.max(a.length, b.length);
}

function oneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) {
    return false;
  }
  if (a.length === b.length) {
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        diff++;
      }
    }
    return diff === 1;
  }
  const short = a.length < b.length ? a : b;
  const long = a.length < b.length ? b : a;
  for (let i = 0; i < long.length; i++) {
    if (long.slice(0, i) + long.slice(i + 1) === short) {
      return true;
    }
  }
  return false;
}

function digitRuns(s: string): string[] {
  return s.match(/\d+/g) || [];
}

function letterWords(s: string): string[] {
  return s.toLowerCase().match(/[a-z]+/g) || [];
}

// Whether the read's digits are letters the reader mistook, not real digits.
function lettersAsDigits(text: string, target: string): boolean {
  if (digitRuns(target).length) {
    return false;
  }
  const digits = text.split("").filter((c) => c >= "0" && c <= "9");
  return digits.length > 0 && digits.every((c) => LETTERISH_DIGITS.indexOf(c) >= 0);
}

// mayMerge mirrors names.ts mayMerge: whether `text` can be `target` misspelled rather than another
// name. Letters carry spelling; digits and whole words carry identity, so Pump 14 is never Pump 15
// and Bore East never Bore West.
export function mayMerge(text: string, target: string): boolean {
  if (lettersAsDigits(text, target)) {
    return seqRatio(lexNorm(text), lexNorm(target)) >= WORD_MATCH;
  }
  if (digitRuns(text).join(",") !== digitRuns(target).join(",")) {
    return false;
  }
  const words = letterWords(text);
  const targets = letterWords(target);
  if (words.length !== targets.length) {
    const short = words.length < targets.length ? words : targets;
    const long = words.length < targets.length ? targets : words;
    for (let i = 0; i < short.length; i++) {
      if (long[i] !== short[i]) {
        return false;
      }
    }
    return !long.slice(short.length).some((w) => QUALIFIERS.indexOf(w) >= 0);
  }
  for (let i = 0; i < words.length; i++) {
    const word = words[i] ?? "";
    const want = targets[i] ?? "";
    if (word === want) {
      continue;
    }
    if (QUALIFIERS.indexOf(word) >= 0 || QUALIFIERS.indexOf(want) >= 0) {
      return false;
    }
    if (word.startsWith(want) || want.startsWith(word)) {
      continue;
    }
    if (Math.min(word.length, want.length) >= SHORTEST_REPAIRABLE && oneEdit(word, want)) {
      continue;
    }
    if (seqRatio(word, want) < WORD_MATCH) {
      return false;
    }
  }
  return true;
}

// The whole read, plus the parts of it that can stand for a name: what follows a listed name (an
// in-place correction), and single words out of a page-wide line.
function candidates(text: string, entries: string[]): string[] {
  const t = text.trim();
  const out: string[] = [t];
  const parts = t.split(/\s+/).filter((p) => p.length > 0);
  const listed = entries.map((e) => lexNorm(e));
  for (let i = 1; i < parts.length; i++) {
    if (listed.indexOf(lexNorm(parts.slice(0, i).join(" "))) >= 0) {
      out.push(parts.slice(i).join(" "));
    }
  }
  if (parts.length >= 4) {
    for (const p of parts) {
      out.push(p);
    }
  }
  const seen: string[] = [];
  for (const c of out) {
    if (c && seen.indexOf(c) < 0) {
      seen.push(c);
    }
  }
  return seen;
}

// snap mirrors names.ts snap: the listed spelling closest to what was read, and how surely. Exact;
// snapped (0.82 or closer, clear of the runner-up, and allowed by mayMerge); weak (close but not
// clear, or only 0.62 close on an established list); otherwise new, or unknown to a complete list.
export function snap(textIn: string | null, list: NameList): Snapped {
  if (textIn === null || !textIn.trim()) {
    return { value: null, score: 0.0, status: "empty" };
  }
  const text = textIn.trim();
  const closed = list.complete;
  const entries: string[] = [];
  for (const e of list.entries) {
    if (entries.indexOf(e) < 0) {
      entries.push(e);
    }
  }
  if (!entries.length) {
    return { value: text, score: 0.0, status: closed ? "unknown" : "new" };
  }
  let bestVal: string | null = null;
  let bestScore = -1.0;
  let second = -1.0;
  for (const cand of candidates(text, entries)) {
    const nc = lexNorm(cand);
    for (const e of entries) {
      const ne = lexNorm(e);
      let r = editRatio(nc, ne);
      // A reader may lose the final strokes: a prefix of four or more is strong.
      if (Math.min(nc.length, ne.length) >= 4 && (nc.startsWith(ne) || ne.startsWith(nc))) {
        r = Math.max(r, 0.90);
      }
      if (r > bestScore) {
        second = bestScore;
        bestScore = r;
        bestVal = e;
      } else if (r > second) {
        second = r;
      }
    }
  }
  const best = bestVal ?? text;
  if (bestScore >= 0.999) {
    return { value: best, score: bestScore, status: "exact" };
  }
  if (bestScore >= SNAP) {
    if (bestScore - second < 0.06) {
      return { value: text, score: bestScore, status: "weak" };
    }
    if (!mayMerge(text, best)) {
      return { value: text, score: bestScore, status: "new" };
    }
    return { value: best, score: bestScore, status: "snapped" };
  }
  if (entries.length >= ESTABLISHED && bestScore >= REVIEW) {
    if (bestScore - second < 0.06) {
      return { value: text, score: bestScore, status: "weak" };
    }
    if (!mayMerge(text, best)) {
      return { value: text, score: bestScore, status: "new" };
    }
    return { value: best, score: bestScore, status: "weak" };
  }
  if (closed && entries.length >= ESTABLISHED) {
    return { value: text, score: bestScore, status: "unknown" };
  }
  return { value: text, score: bestScore, status: "new" };
}

function own(map: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(map, key);
}

/** The name a spelling stands for: itself, or the name it is an other spelling of. */
export function nameFor(list: NameList, spelling: string): string {
  return own(list.aliases, spelling) ? (list.aliases[spelling] ?? spelling) : spelling;
}

// otherSpellings mirrors names.ts otherSpellings: Docket Names' "Also Written As", split on ;
export function otherSpellings(text: string | null | undefined): string[] {
  return (text || "").split(";").map((t) => t.trim()).filter((t) => t.length > 0);
}

export interface Spellings {
  order: string[];
  names: Record<string, string>;
}

// prefixSpellings mirrors names.ts prefixSpellings: when a farm's list gives most of its names one
// first word ("MF Top Dam", "MF Creek 2"), operators write them without it, and the name without
// that word stands for the name: at least three names, and four in five of the list, must share it,
// and a short form that is itself listed, or stands for two names, is left out.
export function prefixSpellings(entries: string[]): Spellings {
  const none: Spellings = { order: [], names: {} };
  const names = entries.map((e) => String(e).trim());
  const parts = (n: string): string[] => n.split(/\s+/).filter((p) => p.length > 0);
  const counts: Record<string, number> = {};
  const firsts: string[] = [];
  for (const n of names) {
    const p = parts(n);
    const k = (p[0] ?? "").toLowerCase();
    if (p.length >= 2) {
      if (!own(counts, k)) {
        counts[k] = 0;
        firsts.push(k);
      }
      counts[k] = (counts[k] ?? 0) + 1;
    }
  }
  if (!firsts.length) {
    return none;
  }
  let first = firsts[0] ?? "";
  for (const k of firsts) {
    if ((counts[k] ?? 0) > (counts[first] ?? 0)) {
      first = k;
    }
  }
  const shared = counts[first] ?? 0;
  if (shared < 3 || shared < 0.8 * names.length) {
    return none;
  }
  const listed = names.map((n) => n.toLowerCase());
  const short: Record<string, string[]> = {};
  const order: string[] = [];
  for (const n of names) {
    const p = parts(n);
    if (p.length >= 2 && (p[0] ?? "").toLowerCase() === first) {
      const k = p.slice(1).join(" ");
      if (!own(short, k)) {
        short[k] = [];
        order.push(k);
      }
      short[k]?.push(n);
    }
  }
  const out: Spellings = { order: [], names: {} };
  for (const k of order) {
    const stands = short[k] ?? [];
    if (stands.length === 1 && listed.indexOf(k.toLowerCase()) < 0) {
      out.order.push(k);
      out.names[k] = stands[0] ?? k;
    }
  }
  return out;
}

// secondName mirrors names.ts secondName: another listed name in what was read, after the one it
// was matched to ("Top Dam/Creek 3" is two paddocks), which spelling alone would drop as a stray word.
function secondName(raw: string, spelling: string, name: string, list: NameList): string | null {
  const words = raw.match(/[A-Za-z0-9]+/g) || [];
  const skip = (spelling.match(/[A-Za-z0-9]+/g) || []).length;
  for (let i = skip; i < words.length; i++) {
    const word = words[i] ?? "";
    if (word.length < 3) {
      continue;
    }
    const s = snap(word, list);
    if ((s.status === "exact" || s.status === "snapped") && s.value !== null) {
      const other = nameFor(list, s.value);
      if (other !== name) {
        return other;
      }
    }
  }
  return null;
}

const NAME_FIELDS: (keyof NameLists)[] = ["machine_id", "property", "paddock", "operator"];
// The names operators write short: the machine's number ("6" for Header 6), the paddock's.
const SHORT_FORM_FIELDS: string[] = ["machine_id", "paddock"];

// shortForm mirrors names.ts shortForm: the one listed name a short form stands for (letters that
// start the name's, if any, then its number). Two such names and it stays a question.
function shortForm(read: string | null, entries: string[]): string | null {
  if (!read) {
    return null;
  }
  const m = /^([A-Za-z]*)0*(\d+)$/.exec(read.replace(/[^A-Za-z0-9]/g, ""));
  if (!m) {
    return null;
  }
  const letters = (m[1] ?? "").toLowerCase();
  const digits = m[2] ?? "";
  const hits: string[] = [];
  for (const e of entries) {
    const em = /^([A-Za-z]+)\s*0*(\d+)$/.exec(String(e).trim());
    if (em && em[2] === digits && (em[1] ?? "").toLowerCase().startsWith(letters)) {
      hits.push(e);
    }
  }
  return hits.length === 1 ? (hits[0] ?? null) : null;
}

// decideNames mirrors names.ts decideNames: each name read put onto its list by spelling. A listed
// name decided surely (NAME_ACCEPT, 0.85) clears the doubt the reader had, unless the doubt is one
// no list settles (sticky); a name a complete list doesn't hold, or one decided unsurely, is asked.
// A read matched to another spelling is filed as the name it stands for.
export function decideNames(rec: DocketRecord, lists: NameLists): void {
  const flags: Flag[] = [];
  const two: Flag[] = [];
  const decided: Partial<Record<keyof NameLists, Snapped>> = {};
  for (const attr of NAME_FIELDS) {
    const raw = rec.raw[attr] || null;
    const list = lists[attr];
    const nameOf = (v: string): string => nameFor(list, v);
    let s = snap(raw, list);
    if (SHORT_FORM_FIELDS.indexOf(attr) >= 0 && s.status !== "exact" && s.status !== "snapped") {
      const whole = shortForm(raw, list.entries);
      if (whole !== null) {
        s = { value: whole, score: 0.92, status: "snapped" };
      }
    }
    if (s.status === "snapped" && raw && s.value !== null) {
      const other = secondName(raw, s.value, nameOf(s.value), list);
      if (other !== null) {
        two.push({ why: attr + " " + pyRepr(raw) + " names two on the list: " + nameOf(s.value) + " and " + other,
          about: [attr] });
        s = { value: raw, score: 0.0, status: "weak" };
      }
    }
    if (s.value !== null && (s.status === "exact" || s.status === "snapped" ||
      (s.status === "weak" && own(list.aliases, s.value)))) {
      s = { value: nameOf(s.value), score: s.score, status: s.status };
    }
    decided[attr] = s;
    if (s.status === "weak" && s.score > 0) {
      flags.push({ why: attr + " '" + s.value + "' is an uncertain match (" + fixed2(s.score) + ")", about: [attr] });
    } else if (s.status === "unknown" && s.value) {
      flags.push({ why: attr + " '" + s.value + "' is not a known " + attr, about: [attr] });
    }
  }
  for (const attr of NAME_FIELDS) {
    const s = decided[attr] ?? { value: null, score: 0, status: "empty" };
    const value = s.value;
    const conf = STATUS_CONFIDENCE[s.status];
    const listed = value !== null && snap(value, lists[attr]).status === "exact";
    const unlistedOnComplete = value !== null && !listed && lists[attr].complete;
    setText(rec, attr, value);
    if (listed && conf >= NAME_ACCEPT) {
      const at = rec.needs_review.indexOf(attr);
      if (at >= 0 && rec.sticky.indexOf(attr) < 0) {
        rec.needs_review.splice(at, 1);
      }
    } else if (value !== null && (conf < NAME_ACCEPT || unlistedOnComplete)) {
      addReview(rec, attr);
    }
  }
  for (const f of flags) {
    rec.flags.push(f);
  }
  for (const f of two) {
    rec.flags.push(f);
  }
}

// ---- checks.ts: what the machine's last docket in the Hectare Log confirms ----------------------
// A reading the log agrees with needs nobody to look at it; one it contradicts is asked about. The
// dockets read but not yet in the log (Dockets To Check) count too: one a person confirmed as a log
// row, one only read for the cells its read was sure of.

const TOLERANCE = 0.051;
const DATE_WINDOW_DAYS = 14;
/** The reader's own confidence at which what it read is taken as read. */
const READER_SURE = 0.80;
/** What the log needs from every docket, so a box read blank is asked about, not filed blank. */
const ALWAYS_WRITTEN: string[] = ["date", "machine_id", "operator", "paddock", "rotor_start", "rotor_finish",
  "engine_start", "engine_finish", "area_start", "area_finish"];

export interface LogRow {
  machine: string;
  docketNo: string;
  date: string | null;
  finish: Record<string, Num>;
  /** A row of Dockets To Check, not of the log. */
  waiting: boolean;
  /** Confirmed by a person (every log row is). */
  checked: boolean;
  /** For a waiting row not yet checked: the cells its read asked about. */
  unsure: string[];
}

export interface DocketLog {
  byMachine: Map<string, LogRow[]>;
  /** Waiting dockets by number: a photo of one already read is another photo of it. */
  waiting: Map<number, LogRow[]>;
}

// Whether a docket of the history vouches for its `field`: a log row or a confirmed one does for
// every cell; one only read, for those its read didn't ask about.
function sure(row: LogRow, field: string): boolean {
  return row.checked || row.unsure.indexOf(field) < 0;
}

function unchecked(row: LogRow): string {
  return row.waiting && !row.checked ? " (docket " + row.docketNo + ", read but not yet checked)" : "";
}

function near(a: Num, b: Num): boolean {
  return a !== null && b !== null && Math.abs(a - b) <= TOLERANCE;
}

// newLog mirrors checks.ts newLog: each machine's dockets in number order. A docket in the log is
// the log's; a waiting one whose machine is in question is nobody's history.
export function newLog(rows: LogRow[], waiting: LogRow[]): DocketLog {
  const byMachine = new Map<string, LogRow[]>();
  const add = (row: LogRow) => {
    const machine = squash(row.machine);
    if (machine && /^\d+$/.test(row.docketNo)) {
      const list = byMachine.get(machine) ?? [];
      list.push(row);
      byMachine.set(machine, list);
    }
  };
  const logged: number[] = [];
  for (const row of rows) {
    add(row);
    if (/^\d+$/.test(row.docketNo)) {
      logged.push(Number(row.docketNo));
    }
  }
  const byNumber = new Map<number, LogRow[]>();
  for (const row of waiting) {
    if (!/^\d+$/.test(row.docketNo) || logged.indexOf(Number(row.docketNo)) >= 0) {
      continue;
    }
    const same = byNumber.get(Number(row.docketNo)) ?? [];
    same.push(row);
    byNumber.set(Number(row.docketNo), same);
    if (sure(row, "machine_id")) {
      add(row);
    }
  }
  byMachine.forEach((list) => {
    list.sort((a, b) => Number(a.docketNo) - Number(b.docketNo));
  });
  return { byMachine: byMachine, waiting: byNumber };
}

// lastBefore mirrors checks.ts lastBefore: the machine's docket numbered just before this one.
export function lastBefore(log: DocketLog, machine: string | null, docketNo: string | null): LogRow | null {
  const number = docketNo || "";
  if (!/^\d+$/.test(number)) {
    return null;
  }
  const rows = log.byMachine.get(squash(machine)) || [];
  const earlier = rows.filter((r) => Number(r.docketNo) < Number(number));
  return earlier[earlier.length - 1] ?? null;
}

// machineByMeter mirrors checks.ts machineByMeter: when the machine ID itself was read wrong, the one
// machine whose last rotor finish is this rotor start, among those the read could be ("Header" could
// be any header): the question a person asks of the log.
export function machineByMeter(log: DocketLog, rotorStart: Num, docketNo: string | null, read: string | null): LogRow | null {
  if (rotorStart === null) {
    return null;
  }
  const want = squash(read);
  const found: LogRow[] = [];
  log.byMachine.forEach((_rows, machine) => {
    if (want) {
      const mine = machine.split(" ");
      const subset = want.split(" ").every((t) => mine.indexOf(t) >= 0);
      if (!subset && seqRatio(want, machine) < 0.6) {
        return;
      }
    }
    const last = lastBefore(log, machine, docketNo);
    if (last !== null && sure(last, "rotor_finish") && near(rotorStart, last.finish["rotor"] ?? null)) {
      found.push(last);
    }
  });
  return found.length === 1 ? (found[0] ?? null) : null;
}

// check mirrors checks.ts check: the docket held to the machine's last docket. A written total that
// subtracts confirms its row. A rotor or area start must be that machine's last finish (an area start
// may also be 0), an engine start must not be below its last finish, and a date must fall within 14
// days after the last docket's, which also settles its year. An unreadable machine is worked out from
// its rotor meter, another photo of a docket already waiting is pointed out, and a blank where every
// docket has a value is asked about. What the history says against a cell asks about it; what it
// says for one clears the reader's doubt, unless that doubt is sticky.
export function check(rec: DocketRecord, log: DocketLog): void {
  const confirmed: string[] = [];
  const doubted: { f: string; why: string }[] = [];
  const confirm = (f: string) => {
    if (confirmed.indexOf(f) < 0) {
      confirmed.push(f);
    }
  };
  const doubt = (f: string, why: string, overwrite: boolean) => {
    for (const d of doubted) {
      if (d.f === f) {
        if (overwrite) {
          d.why = why;
        }
        return;
      }
    }
    doubted.push({ f: f, why: why });
  };
  // A written day total that subtracts confirms its row, log or no log.
  for (const m of METERS) {
    const s = numberAt(rec, m + "_start");
    const f = numberAt(rec, m + "_finish");
    const t = numberAt(rec, m + "_total");
    if (s !== null && f !== null && t !== null && Math.abs((f - s) - t) <= TOLERANCE) {
      confirm(m + "_start");
      confirm(m + "_finish");
      confirm(m + "_total");
    }
  }
  // Another photo of a docket already waiting: one of the two rows is spare.
  const number = rec.docket_no || "";
  if (/^\d+$/.test(number)) {
    for (const other of log.waiting.get(Number(number)) || []) {
      rec.flags.push({ why: "docket_no: " + number + " has a row already, from another photo (" +
        (other.checked ? "confirmed" : "still to check") + "): if it's the same docket, one of the two is spare",
        about: ["docket_no"] });
    }
  }
  let last = lastBefore(log, rec.machine_id, rec.docket_no);
  if (last === null) {
    const byMeter = machineByMeter(log, numberAt(rec, "rotor_start"), rec.docket_no, rec.machine_id);
    if (byMeter !== null) {
      last = byMeter;
      const where = !byMeter.waiting ? "in the log" :
        "on docket " + byMeter.docketNo + (byMeter.checked ? "" : ", read but not yet checked");
      rec.flags.push({ why: "machine_id: read as " + (rec.machine_id === null ? "None" : pyRepr(rec.machine_id)) +
        "; " + byMeter.machine + " by its rotor meter " + where, about: ["machine_id"] });
      rec.machine_id = byMeter.machine;
    }
  }
  if (last !== null) {
    // What the last docket says against this one is a question whoever checked it; what it says for
    // it settles one only from a cell a person checked or the read was sure of.
    const note = unchecked(last);
    if (sure(last, "rotor_finish") && near(numberAt(rec, "rotor_start"), last.finish["rotor"] ?? null)) {
      confirm("machine_id");
    }
    for (const m of ["rotor", "area"]) {
      const s = numberAt(rec, m + "_start");
      const was = last.finish[m] ?? null;
      if (s === null || was === null) {
        continue;
      }
      if (m === "area" && s === 0) {
        confirm(m + "_start");
      } else if (near(s, was)) {
        if (sure(last, m + "_finish")) {
          confirm(m + "_start");
        }
      } else {
        doubt(m + "_start", m + " start " + fmtG(s) + " is not the machine's last " + m + " finish, " + fmtG(was) + note, true);
      }
    }
    // An engine start matches the last finish on only some dockets, so a match is no proof.
    const es = numberAt(rec, "engine_start");
    const ewas = last.finish["engine"] ?? null;
    if (es !== null && ewas !== null && es < ewas - TOLERANCE) {
      doubt("engine_start", "engine start " + fmtG(es) + " is below the machine's last engine finish, " + fmtG(ewas) + note, true);
    }
    if (rec.date && last.date) {
      const read = rec.date;
      const before = last.date;
      let fits: string | null = null;
      for (const year of [Number(read.slice(0, 4)), Number(before.slice(0, 4)), Number(before.slice(0, 4)) + 1]) {
        const when = isoDate(year, Number(read.slice(5, 7)), Number(read.slice(8, 10)));
        if (when === null) {
          continue;
        }
        const gap = dayNumber(when) - dayNumber(before);
        if (gap >= 0 && gap <= DATE_WINDOW_DAYS) {
          fits = when;
          break;
        }
      }
      if (fits !== null) {
        // A date the last docket's read was unsure of can't put a year right, or vouch.
        if (sure(last, "date")) {
          if (fits !== read) {
            rec.flags.push({ why: "date: year read as " + Number(read.slice(0, 4)) + ", " + Number(fits.slice(0, 4)) +
              " from the machine's last docket", about: ["date"] });
          }
          rec.date = fits;
          // The window vouches for the year, never the day.
          if ((rec.confidence["date"] ?? 0) >= READER_SURE) {
            confirm("date");
          }
        }
      } else {
        doubt("date", "date " + read + " is not within two weeks after the machine's last docket, " + before + note, true);
      }
    }
  }
  for (const f of ALWAYS_WRITTEN) {
    const value = f in rec.numbers ? numberAt(rec, f) : getText(rec, f);
    if (value === null || value === "") {
      doubt(f, f + ": nothing read, and every docket has one", false);
    }
  }
  const asked = doubted.map((d) => d.f);
  for (const f of confirmed) {
    if (asked.indexOf(f) < 0 && rec.sticky.indexOf(f) < 0) {
      const at = rec.needs_review.indexOf(f);
      if (at >= 0) {
        rec.needs_review.splice(at, 1);
      }
    }
  }
  for (const d of doubted) {
    rec.flags.push({ why: d.why, about: [d.f] });
    addReview(rec, d.f);
  }
  rec.checked_against = last !== null ? last.docketNo : null;
}

// ---- logcolumns.ts: which column of the farm's Hectare Log holds what ---------------------------
// A log's Dockets sheet is found by its headings: the machine (Contractor, Machine ID or Machine),
// Docket No., Date, Paddock, then each meter's Hrs, Start and Finish (Rotor Hrs, Engine Hrs, Total
// Hectares). A farm whose log heads a column otherwise, or keeps a value more, says so in its Log
// Columns: a docket value and the heading of its column, each pair separated by ; or a new line
// ("Operator: question; Farm: Farm"). A value given no heading ("Operator:") isn't kept in that log.
// A meter is named by its Hrs column; its Start and Finish are the two columns after it.

const LOG_VALUES: Record<string, string> = {
  machine: "machine", machineid: "machine", contractor: "machine",
  docket: "docket", docketno: "docket", docketnumber: "docket",
  date: "date", paddock: "paddock", operator: "operator", farm: "farm",
  rotor: "rotor", engine: "engine", area: "area", hectares: "area",
};

export interface LogSettings {
  /** Each docket value's heading, as headingKey gives it; "" when the log doesn't keep it. */
  headings: Record<string, string>;
  /** The parts that name no docket value, as written. */
  problems: string[];
}

// headingKey mirrors logcolumns.ts headingKey: a heading as it is compared, trimmed, in lower case,
// its spaces single.
function headingKey(v: CellValue | null | undefined): string {
  return String(v === null || v === undefined ? "" : v).trim().toLowerCase().replace(/\s+/g, " ");
}

// parseLogColumns mirrors logcolumns.ts parseLogColumns: a farm's Log Columns, read.
export function parseLogColumns(text: string | null | undefined): LogSettings {
  const headings: Record<string, string> = {};
  const problems: string[] = [];
  for (const raw of String(text || "").split(/[;\n]/)) {
    const part = raw.trim();
    if (!part) {
      continue;
    }
    const at = part.indexOf(":");
    const value = LOG_VALUES[(at < 0 ? part : part.slice(0, at)).toLowerCase().replace(/[^a-z]/g, "")];
    if (at < 0 || !value) {
      problems.push(part);
      continue;
    }
    headings[value] = headingKey(part.slice(at + 1));
  }
  return { headings: headings, problems: problems };
}

export interface LogColumns {
  /** The headings' row. */
  top: number;
  machine: number;
  docket: number;
  date: number;
  paddock: number;
  operator: number;
  farm: number;
  start: Record<string, number>;
  finish: Record<string, number>;
  /** What the farm's Log Columns names that the sheet hasn't, as "operator: question". */
  missing: string[];
}

// logColumns mirrors logcolumns.ts logColumns: the Dockets sheet's columns (-1 where it has none),
// `top` being the headings' row, looked for in the first ten. The operator, unless Log Columns
// says otherwise, goes in a column headed Operator, or else in "question" where the log's dockets
// already have something there.
export function logColumns(values: CellValue[][], settings: LogSettings): LogColumns | null {
  const s = settings.headings;
  const docketHeads = "docket" in s ? [s["docket"] ?? ""] : ["docket no.", "docket no"];
  const heads = (r: number) => (values[r] ?? []).map((v) => headingKey(v));
  let top = -1;
  for (let r = 0; r < Math.min(values.length, 10); r++) {
    if (heads(r).some((h) => h !== "" && docketHeads.indexOf(h) >= 0)) {
      top = r;
      break;
    }
  }
  if (top < 0) {
    return null;
  }
  const h = heads(top);
  const missing: string[] = [];
  const find = (names: string[]) => {
    for (let c = 0; c < h.length; c++) {
      if (names.indexOf(h[c] ?? "") >= 0) {
        return c;
      }
    }
    return -1;
  };
  // The farm's own heading for a value, else the usual ones; -1 when it isn't in this log.
  const col = (value: string, usual: string[]) => {
    if (!(value in s)) {
      return find(usual);
    }
    if (s[value] === "") {
      return -1;
    }
    const at = find([s[value] ?? ""]);
    if (at < 0) {
      missing.push(value + ": " + s[value]);
    }
    return at;
  };
  const docket = col("docket", ["docket no.", "docket no"]);
  const start: Record<string, number> = {};
  const finish: Record<string, number> = {};
  const meterHeads: [string, string][] = [["rotor", "rotor hrs"], ["engine", "engine hrs"], ["area", "total hectares"]];
  for (const [meter, usual] of meterHeads) {
    const at = col(meter, [usual]);
    const from = at >= 0 && h[at + 1] === "start" ? at + 1 : -1;
    const to = at >= 0 && h[at + 2] === "finish" ? at + 2 : -1;
    start[meter] = from;
    finish[meter] = to;
    if (at >= 0 && meter in s && (from < 0 || to < 0)) {
      missing.push(meter + ": " + s[meter] + " (no Start and Finish after it)");
    }
  }
  let operator = col("operator", ["operator"]);
  if (operator < 0 && !("operator" in s)) {
    const question = find(["question"]);
    const kept = question >= 0 && docket >= 0 && values.slice(top + 1).some((row) =>
      String(row[docket] ?? "").trim() !== "" && String(row[question] ?? "").trim() !== "");
    operator = kept ? question : -1;
  }
  return {
    top: top, machine: col("machine", ["contractor", "machine id", "machine"]), docket: docket,
    date: col("date", ["date"]), paddock: col("paddock", ["paddock"]), operator: operator,
    farm: col("farm", []), start: start, finish: finish, missing: missing,
  };
}

// ---- checks.ts: the farm's Hectare Log, read as history ----

// excelDate mirrors checks.ts excelDate: an Excel date (days since 30 December 1899) as yyyy-mm-dd.
export function excelDate(v: CellValue): string | null {
  if (typeof v === "number" && v > 0) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

function cellNumber(v: CellValue): Num {
  if (typeof v === "number") {
    return v;
  }
  const s = String(v).trim();
  return s && !isNaN(Number(s)) ? Number(s) : null;
}

// logRows mirrors checks.ts logRows: every row under the headings, as a checked docket.
export function logRows(values: CellValue[][], settings: LogSettings): LogRow[] {
  const cols = logColumns(values, settings);
  if (cols === null) {
    return [];
  }
  const rows: LogRow[] = [];
  for (let r = cols.top + 1; r < values.length; r++) {
    const v = values[r] ?? [];
    const docket = cols.docket >= 0 ? (v[cols.docket] ?? "") : "";
    const finish: Record<string, Num> = {};
    for (const m of METERS) {
      const c = cols.finish[m] ?? -1;
      finish[m] = c >= 0 ? cellNumber(v[c] ?? "") : null;
    }
    rows.push({
      machine: cols.machine >= 0 ? String(v[cols.machine] ?? "").trim() : "",
      docketNo: typeof docket === "number" ? String(Math.round(docket)) : String(docket).trim(),
      date: cols.date >= 0 ? excelDate(v[cols.date] ?? "") : null,
      finish: finish,
      waiting: false,
      checked: true,
      unsure: [],
    });
  }
  return rows;
}

// readLog mirrors checks.ts readLog: the Dockets sheet in one go, its columns found by their headings
// and the farm's Log Columns, with the farm's rows in Dockets To Check (`waiting`). Production opens
// the workbook and finds its Dockets sheet; the miniature is handed that sheet.
export function readLog(sheet: Sheet, waiting: LogRow[], settings?: LogSettings): DocketLog {
  return newLog(logRows(sheet.values, settings || parseLogColumns("")), waiting);
}

// ---- read-docket.main.ts: one photo, read and made ready to check --------------------------------

/** A row of Docket Names: a name, its kind (Machine, Farm, Paddock, Operator), its farm (blank for
    any farm), and its Also Written As. The flow passes the active ones. */
export interface NameRow {
  name: string;
  kind: string;
  farm: string;
  also?: string | null;
}

// listsFor mirrors read-docket.main.ts listsFor: Docket Names as lists. A machine or paddock of this
// farm (or of no farm), any operator, every farm. All are complete: the office's list is the list.
// Each name's other spellings are entries too, standing for it: its Also Written As, and for machines
// and paddocks the name without a first word the farm's whole list shares.
export function listsFor(rows: NameRow[], farm: string): NameLists {
  const list = (kind: string, ownFarm: boolean, prefixes: boolean): NameList => {
    const mine = rows.filter((r) => r.kind === kind &&
      (!ownFarm || !farm || !r.farm || squash(r.farm) === squash(farm)));
    const names = mine.map((r) => r.name);
    const aliases: Record<string, string> = {};
    const order: string[] = [];
    const put = (spelling: string, name: string) => {
      if (!own(aliases, spelling)) {
        order.push(spelling);
      }
      aliases[spelling] = name;
    };
    if (prefixes) {
      const short = prefixSpellings(names);
      for (const k of short.order) {
        put(k, short.names[k] ?? k);
      }
    }
    for (const r of mine) {
      for (const spelling of otherSpellings(r.also)) {
        if (names.indexOf(spelling) < 0) {
          put(spelling, r.name);
        }
      }
    }
    return { entries: names.concat(order.filter((s) => names.indexOf(s) < 0)), complete: true, aliases: aliases };
  };
  return {
    machine_id: list("Machine", true, true),
    property: list("Farm", false, false),
    paddock: list("Paddock", true, true),
    operator: list("Operator", false, false),
  };
}

// readDocket mirrors read-docket.main.ts readDocket: read, match the names, check the log.
export function readDocket(placed: Placed, lists: NameLists, log: DocketLog, season: number,
  today?: string): DocketRecord {
  const rec = fromLayout(placed, season, today);
  decideNames(rec, lists);
  check(rec, log);
  return rec;
}

/** The record's cells as Dockets To Check names its columns. The farm is the folder's, so what was
    read as the property is neither shown nor asked about, nor in Why. */
export const LIST_FIELD: Record<string, string> = { machine_id: "MachineId", operator: "Operator",
  paddock: "Paddock", date: "DocketDate", rotor_finish: "RotorFinish", rotor_start: "RotorStart",
  rotor_total: "RotorTotal", engine_finish: "EngineFinish", engine_start: "EngineStart",
  engine_total: "EngineTotal", area_finish: "AreaFinish", area_start: "AreaStart", area_total: "AreaTotal" };

/** A row of Dockets To Check, as the script returns it for the flow to add. */
export interface ListRow {
  Title: string;
  Farm: string;
  MachineId: string | null;
  Operator: string | null;
  Paddock: string | null;
  DocketDate: string | null;
  RotorFinish: Num;
  RotorStart: Num;
  RotorTotal: Num;
  EngineFinish: Num;
  EngineStart: Num;
  EngineTotal: Num;
  AreaFinish: Num;
  AreaStart: Num;
  AreaTotal: Num;
  Asked: string;
  Why: string;
  AsRead: string;
  CheckedAgainst: string | null;
}

// listRow mirrors read-docket.main.ts listRow: the values, which cells to check (Asked) and why (Why).
export function listRow(rec: DocketRecord, farm: string): ListRow {
  const n = (f: string) => numberAt(rec, f);
  return {
    Title: rec.docket_no || "", Farm: farm, MachineId: rec.machine_id, Operator: rec.operator,
    Paddock: rec.paddock, DocketDate: rec.date,
    RotorFinish: n("rotor_finish"), RotorStart: n("rotor_start"), RotorTotal: n("rotor_total"),
    EngineFinish: n("engine_finish"), EngineStart: n("engine_start"), EngineTotal: n("engine_total"),
    AreaFinish: n("area_finish"), AreaStart: n("area_start"), AreaTotal: n("area_total"),
    Asked: rec.needs_review.filter((f) => f in LIST_FIELD).map((f) => LIST_FIELD[f]).join(" "),
    Why: rec.flags.map((f) => f.why).filter((f) => !/^property\b/.test(f)).join("\n"),
    AsRead: JSON.stringify(rec.raw),
    CheckedAgainst: rec.checked_against,
  };
}

/** A farm's row of Dockets To Check, as the flow passes it back for the next photo. */
export interface WaitingRow {
  docketNo: string | null;
  machine: string | null;
  date: string | null;
  rotorFinish: Num;
  engineFinish: Num;
  areaFinish: Num;
  asked: string | null;
  status: string | null;
}

// waitingRows mirrors read-docket.main.ts waitingRows (which parses the same rows from JSON): the
// farm's Dockets To Check rows as history, checked once confirmed or written into the log, and
// otherwise unsure of the cells their read asked about.
export function waitingRows(rows: WaitingRow[]): LogRow[] {
  const fieldOf: Record<string, string> = {};
  for (const f of Object.keys(LIST_FIELD)) {
    fieldOf[LIST_FIELD[f] ?? f] = f;
  }
  return rows.map((r) => {
    const date = String(r.date || "");
    return {
      machine: r.machine ? String(r.machine).trim() : "",
      docketNo: String(r.docketNo || "").trim(),
      date: /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : null,
      finish: { rotor: r.rotorFinish, engine: r.engineFinish, area: r.areaFinish },
      waiting: true,
      checked: r.status === "Confirmed" || r.status === "Written",
      unsure: String(r.asked || "").split(/\s+/).filter((a) => a in fieldOf).map((a) => fieldOf[a] ?? a),
    };
  });
}

// ---- write-docket.main.ts: a docket a person has confirmed, added to the farm's Hectare Log ------

export type WriteValue = string | number | boolean | null;

/** The confirmed row, as the flow passes it. checkedBy is the person who pressed Confirm. */
export interface DocketToWrite {
  docketNo: WriteValue;
  machine: WriteValue;
  date: WriteValue;
  paddock: WriteValue;
  operator: WriteValue;
  rotorStart: WriteValue;
  rotorFinish: WriteValue;
  engineStart: WriteValue;
  engineFinish: WriteValue;
  areaStart: WriteValue;
  areaFinish: WriteValue;
  farm: WriteValue;
  checkedBy?: WriteValue;
  columns: WriteValue;
}

export interface Written {
  written: boolean;
  row: number | null;
  note: string;
}

// writeDocket mirrors write-docket.main.ts writeDocket. Only Confirm writes: a docket that carries no
// checkedBy (the person who pressed Confirm) is refused before anything is looked at, and a docket
// number already on the sheet is never added again (the note says which row it is on). Nor is one
// written when the farm's Log Columns names something the sheet can't meet. Otherwise the docket
// goes into the first empty row under the last docket, filling only what a person types there; the
// sheet's own formulas (Rotor Hrs, Engine Hrs, Total Hectares, Ha/Hr) are copied down from the last
// docket's row, and the office's own columns (Crop) are left alone. Production writes into the
// workbook's Dockets sheet, wherever its used range starts; the miniature's sheet starts at A1, and
// writeDocket hands back the sheet as it now stands.
export function writeDocket(sheet: Sheet, d: DocketToWrite): { result: Written; sheet: Sheet } {
  const refuse = (note: string, row: number | null = null) => ({ result: { written: false, row: row, note: note }, sheet: sheet });
  // First, before anything is looked at: a docket nobody confirmed is never written.
  if (!textOf(d.checkedBy === undefined ? null : d.checkedBy)) {
    return refuse("not written: nobody confirmed it (only Confirm in the Docket Checker writes into a log)");
  }
  const number = d.docketNo === null || d.docketNo === undefined ? "" : String(d.docketNo).trim();
  if (!/^\d+$/.test(number)) {
    return refuse("not written: no docket number");
  }
  const settings = parseLogColumns(textOf(d.columns));
  if (settings.problems.length) {
    return refuse("not written: the farm's Log Columns has " + settings.problems.map((p) => '"' + p + '"').join(", ") +
      ", which names no docket value (Machine, Docket No, Date, Paddock, Operator, Farm, Rotor, Engine, Area)");
  }
  const values = sheet.values;
  const cols = logColumns(values, settings);
  if (cols === null || cols.docket < 0) {
    return refuse("not written: the Dockets sheet has no Docket No. heading");
  }
  if (cols.missing.length) {
    return refuse("not written: the farm's Log Columns names what the Dockets sheet has no heading for: " +
      cols.missing.join("; "));
  }
  let last = cols.top;
  let dated = -1;
  for (let r = cols.top + 1; r < values.length; r++) {
    const row = values[r] ?? [];
    const no = String(row[cols.docket] ?? "").trim();
    if (no === "") {
      continue;
    }
    if (/^\d+$/.test(no) && Number(no) === Number(number)) {
      return refuse("already in the log, row " + (r + 1) + ": not written again", r + 1);
    }
    last = r;
    if (cols.date >= 0 && String(row[cols.date] ?? "").trim() !== "") {
      dated = r;
    }
  }
  // The first row under the last docket with none of what a person types in it: a row begun by hand,
  // its docket number not in yet, is left alone. The operator's column isn't looked at, as a note can
  // sit there on its own.
  const typedCols: number[] = [cols.machine, cols.docket, cols.date, cols.paddock];
  for (const m of METERS) {
    typedCols.push(cols.start[m] ?? -1);
    typedCols.push(cols.finish[m] ?? -1);
  }
  const typed = typedCols.filter((c) => c >= 0);
  let free = last + 1;
  while (free < values.length && typed.some((c) => String(values[free]?.[c] ?? "").trim() !== "")) {
    free++;
  }
  const next = cloneSheet(sheet);
  const width = values[0]?.length ?? 0;
  // The sheet's formulas, as the last docket's row has them, where this row hasn't any yet.
  if (last > cols.top && width > 0) {
    for (let c = 0; c < width; c++) {
      const f = String(getFormulaR1C1(next, last, c));
      if (f.charAt(0) === "=" && String(getFormulaR1C1(next, free, c)) === "") {
        setFormulaR1C1(next, free, c, f);
      }
    }
  }
  const put = (c: number, v: string | number | null) => {
    if (c >= 0 && v !== null) {
      setValue(next, free, c, v);
    }
  };
  put(cols.machine, textOf(d.machine));
  put(cols.docket, Number(number));
  const serial = excelSerial(d.date);
  if (cols.date >= 0 && serial !== null) {
    // Shown as the office's last dated row shows its date.
    const format = dated >= 0 ? (next.formats[dated]?.[cols.date] ?? "") : "";
    setValue(next, free, cols.date, serial);
    setNumberFormat(next, free, cols.date, format && format !== "General" ? format : "d/mm/yyyy");
  }
  put(cols.paddock, textOf(d.paddock));
  put(cols.start["rotor"] ?? -1, numberOf(d.rotorStart));
  put(cols.finish["rotor"] ?? -1, numberOf(d.rotorFinish));
  put(cols.start["engine"] ?? -1, numberOf(d.engineStart));
  put(cols.finish["engine"] ?? -1, numberOf(d.engineFinish));
  put(cols.start["area"] ?? -1, numberOf(d.areaStart));
  put(cols.finish["area"] ?? -1, numberOf(d.areaFinish));
  put(cols.operator, textOf(d.operator));
  put(cols.farm, textOf(d.farm));
  recalc(next);
  return { result: { written: true, row: free + 1, note: "Dockets row " + (free + 1) }, sheet: next };
}

function textOf(v: WriteValue | undefined): string | null {
  const s = v === null || v === undefined ? "" : String(v).trim();
  return s ? s : null;
}

function numberOf(v: WriteValue): number | null {
  if (typeof v === "number") {
    return v;
  }
  const s = v === null || v === undefined || typeof v === "boolean" ? "" : String(v).trim();
  return s && !isNaN(Number(s)) ? Number(s) : null;
}

// excelSerial mirrors write-docket.main.ts excelSerial: yyyy-mm-dd as an Excel date, days since
// 30 December 1899.
export function excelSerial(v: WriteValue): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v === null || v === undefined ? "" : String(v));
  if (!m) {
    return null;
  }
  return (Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - Date.UTC(1899, 11, 30)) / 86400000;
}
