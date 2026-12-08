/**
 * The miniature's glue between the photos and the screen. Each photo goes through production's
 * read path (fromLayout, decideNames, check) in the order the photos arrived, against its farm's
 * log and the dockets read before it, as the flow runs it. A cell a person has typed is read as
 * typed, so every edit runs the same rules again on the cells as they stand. The desk below holds
 * what a visitor changes; Confirm hands the docket to production's writeDocket. No React here.
 */

import {
  LIST_FIELD,
  METERS,
  NUMBER_FIELDS,
  check,
  decideNames,
  fixed2,
  fromLayout,
  getText,
  lastBefore,
  listRow,
  listsFor,
  nameFor,
  numberAt,
  otherSpellings,
  prefixSpellings,
  readLog,
  REVIEW_BELOW,
  snap,
  waitingRows,
  writeDocket,
  type DocketLog,
  type DocketRecord,
  type DocketToWrite,
  type Flag,
  type ListRow,
  type NameLists,
  type Num,
  type Placed,
  type WaitingRow,
  type Written,
} from "./logic";
import { ACTIVE_NAMES, CHECKED_BY, FARMS, INITIAL_SHEETS, PHOTOS, SEASON, TODAY, type Farm, type Photo } from "./data";
import type { Sheet } from "./sheet";

export type Status = { kind: "to-check" } | { kind: "written"; row: number } | { kind: "ignored" };

/** What a person has typed: by photo, then by field. */
export type Edits = Record<string, Record<string, string>>;

export interface Reviewed {
  photo: Photo;
  rec: DocketRecord;
  /** The cells the reader asked about, before the lists and the log had their say. */
  readerAsked: string[];
  /** The photo's row of Dockets To Check: the values, Asked and Why. */
  row: ListRow;
  lists: NameLists;
  /** The history this photo was checked against: the log and the dockets read before it. */
  log: DocketLog;
  /** What the person has typed on this docket, by field. */
  typed: Record<string, string>;
}

export const statusOf = (statuses: Record<string, Status>, id: string): Status => statuses[id] ?? { kind: "to-check" };

/** What the reader made of each photo's words before anyone typed: the text and confidence of each
    cell, as production's AsRead keeps them. */
export const AS_READ: Record<string, { raw: Record<string, string>; confidence: Record<string, number> }> =
  Object.fromEntries(PHOTOS.map((p) => {
    const rec = fromLayout(p.placed, SEASON, TODAY);
    return [p.id, { raw: rec.raw, confidence: rec.confidence }];
  }));

/** A cell a person typed reads as typed, surely: one word at confidence 1, nothing above its line.
    A cell cleared reads as a blank box. */
export function withEdits(placed: Placed, typed: Record<string, string>): Placed {
  const located = { ...placed.located };
  const names = placed.names.slice();
  for (const [f, text] of Object.entries(typed)) {
    if (!text.trim()) {
      delete located[f];
      continue;
    }
    const word = { text: text.trim(), conf: 1 };
    located[f] = { words: [word], runs: [[word]], lines: 1 };
    if (names.indexOf(f) < 0) {
      names.push(f);
    }
  }
  return {
    names: names.filter((f) => f in located),
    located,
    aboveNames: placed.aboveNames.filter((f) => !(f in typed)),
    above: placed.above,
  };
}

/** A docket read earlier, as the flow passes it back for the next photo of the same farm. */
function waitingRow(v: Reviewed, status: Status): WaitingRow {
  const r = v.row;
  return { docketNo: r.Title, machine: r.MachineId, date: r.DocketDate, rotorFinish: r.RotorFinish,
    engineFinish: r.EngineFinish, areaFinish: r.AreaFinish, asked: r.Asked,
    status: status.kind === "written" ? "Written" : "To check" };
}

/** Every photo, read in the order it arrived. An ignored docket is still shown, but it is nobody's
    history: the photos after it are checked as if it had never been read. */
export function reviewAll(edits: Edits, sheets: Record<Farm, Sheet>, statuses: Record<string, Status>): Map<string, Reviewed> {
  const out = new Map<string, Reviewed>();
  const history: Reviewed[] = [];
  for (const photo of PHOTOS) {
    const lists = listsFor(ACTIVE_NAMES, photo.farm);
    const earlier = history.filter((v) => v.photo.farm === photo.farm);
    const log = readLog(sheets[photo.farm], waitingRows(earlier.map((v) => waitingRow(v, statusOf(statuses, v.photo.id)))));
    // read-docket.main.ts readDocket, a step at a time, to keep what the reader asked before the
    // lists and the log had their say.
    const typed = edits[photo.id] ?? {};
    const rec = fromLayout(withEdits(photo.placed, typed), SEASON, TODAY);
    const readerAsked = rec.needs_review.slice();
    decideNames(rec, lists);
    check(rec, log);
    const v: Reviewed = { photo, rec, readerAsked, row: listRow(rec, photo.farm), lists, log, typed };
    out.set(photo.id, v);
    if (statusOf(statuses, photo.id).kind !== "ignored") {
      history.push(v);
    }
  }
  return out;
}

/** The docket as Confirm sends it to writeDocket: Confirm adds who checked it. */
export function toWrite(v: Reviewed, confirmed: boolean): DocketToWrite {
  const r = v.row;
  const d: DocketToWrite = { docketNo: r.Title, machine: r.MachineId, date: r.DocketDate, paddock: r.Paddock,
    operator: r.Operator, rotorStart: r.RotorStart, rotorFinish: r.RotorFinish, engineStart: r.EngineStart,
    engineFinish: r.EngineFinish, areaStart: r.AreaStart, areaFinish: r.AreaFinish, farm: r.Farm, columns: "" };
  return confirmed ? { ...d, checkedBy: CHECKED_BY } : d;
}

// ---- what the screen shows of each cell ----

export const NAME_CELLS = ["machine_id", "operator", "paddock"] as const;
export type NameCell = (typeof NAME_CELLS)[number];
const isNameCell = (f: string): f is NameCell => (NAME_CELLS as readonly string[]).indexOf(f) >= 0;

export const LABEL: Record<string, string> = {
  machine_id: "Machine", operator: "Operator", paddock: "Paddock", date: "Date", docket_no: "Docket",
  rotor_finish: "Rotor finish", rotor_start: "Rotor start", rotor_total: "Rotor total",
  engine_finish: "Engine finish", engine_start: "Engine start", engine_total: "Engine total",
  area_finish: "Area finish", area_start: "Area start", area_total: "Area total",
};

export const METER_LABEL: Record<string, { name: string; unit: string }> = {
  rotor: { name: "Rotor", unit: "h" },
  engine: { name: "Engine", unit: "h" },
  area: { name: "Area", unit: "ha" },
};

export interface CellView {
  field: string;
  /** The cell as the record holds it: what the input shows until someone types. */
  value: string;
  /** What the reader made of the photo's words, and how surely, before anyone typed. */
  read: string | null;
  conf: number | null;
  /** What the person typed, if they did. */
  typed: string | null;
  asked: boolean;
  /** Asked by the reader, then answered by a list or the log: what answered it, in the miniature's
      words. */
  settled: string | null;
  /** Production's Why lines about this cell. */
  lines: Flag[];
  /** For a cell asked with no Why line of its own: the rule that asked, in the miniature's words. */
  quiet: string | null;
  /** For a name: how it was matched to the list, in the miniature's words. */
  match: string | null;
}

/** yyyy-mm-dd as the log shows a date: 19/11/2026. */
export function showDate(iso: string): string {
  return Number(iso.slice(8, 10)) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4);
}

/** A cell's value as the record holds it, as the screen shows it. */
export function shown(rec: DocketRecord, f: string): string {
  if (NUMBER_FIELDS.indexOf(f) >= 0) {
    const n = numberAt(rec, f);
    const raw = rec.raw[f] ?? "";
    // A plain reading stays as written (2353.7, 9.40); anything the reader had to make sense of
    // shows as the number it made.
    return n === null ? "" : /^\d+(\.\d+)?$/.test(raw) && Number(raw) === n ? raw : String(n);
  }
  const text = getText(rec, f);
  return text === null ? "" : f === "date" ? showDate(text) : text;
}

function quietReason(v: Reviewed, f: string): string | null {
  const raw = v.rec.raw[f];
  const conf = v.rec.confidence[f];
  if (raw && shown(v.rec, f) === "") {
    return "\u201c" + raw + "\u201d makes no " + (f === "date" ? "date" : "number");
  }
  if (isNameCell(f) && snap(getText(v.rec, f), v.lists[f]).status !== "exact") {
    return "not on the farm's list, and the list is complete";
  }
  if (conf !== undefined && conf < REVIEW_BELOW) {
    return "read at " + fixed2(conf) + ", under the reader's bar of " + fixed2(REVIEW_BELOW);
  }
  return null;
}

/** Where a listed spelling comes from: the name's Also Written As, or the farm's shared first word. */
function spellingOf(spelling: string, name: string): string {
  const row = ACTIVE_NAMES.find((n) => n.name === name);
  return row && otherSpellings(row.also).indexOf(spelling) >= 0 ?
    "Also Written As for " + name : name + ", with the list's shared first word left off";
}

function matchNote(v: Reviewed, f: NameCell): string | null {
  const raw = v.rec.raw[f];
  if (!raw) {
    return null;
  }
  const list = v.lists[f];
  const s = snap(raw, list);
  if (s.value === null) {
    return null;
  }
  const name = nameFor(list, s.value);
  if (s.status === "exact") {
    return name !== s.value ? "\u201c" + s.value + "\u201d is " + spellingOf(s.value, name) : null;
  }
  if (s.status === "snapped") {
    return "snapped to \u201c" + s.value + "\u201d at " + fixed2(s.score) + (name !== s.value ? ", " + spellingOf(s.value, name) : "");
  }
  return null;
}

/** What answered a cell the reader asked about, in the miniature's words. */
function settledBy(v: Reviewed, f: string): string {
  const rec = v.rec;
  if (f === "machine_id" && rec.flags.some((fl) => fl.about.indexOf(f) >= 0 && fl.why.indexOf("by its rotor meter") >= 0)) {
    return "the log: the one machine whose last rotor finish is this rotor start";
  }
  if (isNameCell(f)) {
    return "the farm's list";
  }
  if (f === "date") {
    const last = lastBefore(v.log, rec.machine_id, rec.docket_no);
    return last !== null && last.date !== null ?
      "the log: within two weeks after the machine's last docket, " + last.docketNo + " on " + showDate(last.date) +
        ", which vouches for the year, never the day" :
      "the log";
  }
  const meter = f.split("_")[0] ?? "";
  const total = meterTotals(rec).find((t) => t.meter === meter);
  if (total?.agrees) {
    return "the docket's own arithmetic: finish less start is the written total";
  }
  return "the log: the machine's last " + meter + " finish";
}

export function cellView(v: Reviewed, f: string): CellView {
  const asked = v.rec.needs_review.indexOf(f) >= 0;
  const lines = v.rec.flags.filter((fl) => fl.about.indexOf(f) >= 0);
  return {
    field: f,
    value: shown(v.rec, f),
    read: AS_READ[v.photo.id]?.raw[f] ?? null,
    conf: AS_READ[v.photo.id]?.confidence[f] ?? null,
    typed: v.typed[f] ?? null,
    asked,
    settled: !asked && v.readerAsked.indexOf(f) >= 0 ? settledBy(v, f) : null,
    lines,
    quiet: asked && lines.length === 0 ? quietReason(v, f) : null,
    match: isNameCell(f) ? matchNote(v, f) : null,
  };
}

/** The 13 cells a person checks, in Dockets To Check's order. */
export const CELLS: string[] = Object.keys(LIST_FIELD);

/** The amber cells: those of the 13 the record asks about. */
export function askedFields(v: Reviewed): string[] {
  return v.rec.needs_review.filter((f) => f in LIST_FIELD);
}

/** Why lines not about any of the 13 cells: about the docket as a whole. */
export function docketLines(v: Reviewed): Flag[] {
  return v.rec.flags.filter((fl) => !fl.about.some((f) => f in LIST_FIELD) && !/^property\b/.test(fl.why));
}

export interface MeterTotal {
  meter: string;
  /** Finish less start, as the sheet's formula will work it out. */
  less: number | null;
  written: Num;
  /** Whether the written total agrees, within production's 0.051. */
  agrees: boolean | null;
}

export function meterTotals(rec: DocketRecord): MeterTotal[] {
  return METERS.map((m) => {
    const s = numberAt(rec, m + "_start");
    const f = numberAt(rec, m + "_finish");
    const t = numberAt(rec, m + "_total");
    const less = s !== null && f !== null ? Math.round((f - s) * 100) / 100 : null;
    return { meter: m, less, written: t, agrees: s !== null && f !== null && t !== null ? Math.abs((f - s) - t) <= 0.051 : null };
  });
}

/** The names a type-ahead offers for a cell: the farm's active names of that kind. */
export function nameOptions(farm: Farm, f: NameCell): string[] {
  const kind = f === "machine_id" ? "Machine" : f === "paddock" ? "Paddock" : "Operator";
  return ACTIVE_NAMES.filter((n) => n.kind === kind && (!n.farm || n.farm === farm)).map((n) => n.name);
}

/** The spellings production's prefixSpellings adds for each farm: each name without the first word
    the farm's whole list shares. */
export function shortForms(): { farm: Farm; kind: string; forms: string[] }[] {
  const out: { farm: Farm; kind: string; forms: string[] }[] = [];
  for (const farm of FARMS) {
    for (const kind of ["Machine", "Paddock"]) {
      const names = ACTIVE_NAMES.filter((n) => n.kind === kind && (!n.farm || n.farm === farm)).map((n) => n.name);
      const forms = prefixSpellings(names).order;
      if (forms.length) {
        out.push({ farm, kind, forms });
      }
    }
  }
  return out;
}

// ---- the desk: what a visitor changes ----

/** writeDocket's last answer for a docket, numbered so that each new one is announced. */
export interface Answer {
  result: Written;
  seq: number;
}

/** Everything the miniature changes: what was typed, the two logs, each docket's status, and
    writeDocket's last answer for each docket. */
export interface Desk {
  edits: Edits;
  sheets: Record<Farm, Sheet>;
  statuses: Record<string, Status>;
  answers: Record<string, Answer>;
  seq: number;
}

export const START: Desk = { edits: {}, sheets: INITIAL_SHEETS, statuses: {}, answers: {}, seq: 0 };

export function reviewDesk(desk: Desk): Map<string, Reviewed> {
  return reviewAll(desk.edits, desk.sheets, desk.statuses);
}

/** A cell typed over. */
export function edit(desk: Desk, id: string, field: string, text: string): Desk {
  return { ...desk, edits: { ...desk.edits, [id]: { ...desk.edits[id], [field]: text } } };
}

/** A meter's finish and start, written in each other's boxes, put back where they belong. */
export function swap(desk: Desk, v: Reviewed, meter: string): Desk {
  const finish = cellView(v, meter + "_finish");
  const start = cellView(v, meter + "_start");
  return {
    ...desk,
    edits: {
      ...desk.edits,
      [v.photo.id]: {
        ...desk.edits[v.photo.id],
        [meter + "_finish"]: start.typed ?? start.value,
        [meter + "_start"]: finish.typed ?? finish.value,
      },
    },
  };
}

/** Confirm, or a write nobody confirmed: production's writeDocket on the farm's log. A docket it
    writes is in the log from then on, and the photos after it are checked against it there. */
export function write(desk: Desk, v: Reviewed, confirmed: boolean): Desk {
  const farm = v.photo.farm;
  const { result, sheet } = writeDocket(desk.sheets[farm], toWrite(v, confirmed));
  const seq = desk.seq + 1;
  const answers = { ...desk.answers, [v.photo.id]: { result, seq } };
  if (!result.written || result.row === null) {
    return { ...desk, answers, seq };
  }
  const status: Status = { kind: "written", row: result.row };
  return { ...desk, sheets: { ...desk.sheets, [farm]: sheet }, statuses: { ...desk.statuses, [v.photo.id]: status }, answers, seq };
}

/** Ignore: the docket comes off Dockets To Check, and nothing is written. */
export function ignore(desk: Desk, id: string): Desk {
  return { ...desk, statuses: { ...desk.statuses, [id]: { kind: "ignored" } } };
}

/** The log rows Confirm has written for a farm, as Excel numbers them. */
export function writtenRows(desk: Desk, farm: Farm): number[] {
  const rows: number[] = [];
  for (const p of PHOTOS) {
    const s = statusOf(desk.statuses, p.id);
    if (p.farm === farm && s.kind === "written") {
      rows.push(s.row);
    }
  }
  return rows;
}
