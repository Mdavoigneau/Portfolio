/**
 * The invented harvest the miniature runs on: two farms of an agricultural group, their Docket
 * Names, their Hectare Logs from the first days of harvest, and four docket photos waiting in
 * Dockets To Check. Every name is invented: the farms, paddocks, machines, operators, and the
 * contractor whose docket book it is. Every figure is written out by hand, so nothing is random
 * and nothing needs a seed.
 *
 * The day is fixed: the photos were read on 20 Nov 2026, in the 2026 season.
 *
 * What Document Intelligence returned for each photo is precomputed below, already placed in its
 * boxes by the printed labels (production's layout.ts does that placing). Everything after the
 * words, from the numbers to the amber cells, is worked out live by logic.ts.
 */

import { excelSerial, type Box, type NameRow, type Placed, type Word } from "./logic";
import { recalc, setFormulaR1C1, setNumberFormat, setValue, type CellValue, type Sheet } from "./sheet";

/** The day the photos were read, and the year being harvested. */
export const TODAY = "2026-11-20";
export const SEASON = 2026;
/** Who presses Confirm in the miniature: the person checking, which is you. */
export const CHECKED_BY = "You";

export const CONTRACTOR = "Hollowbrook Contract Harvesting";
export const FARMS = ["Tellwood Downs", "Mallowfield"] as const;
export type Farm = (typeof FARMS)[number];

// ---- Docket Names: the office's lists ----

/** A row of Docket Names. A retired name stays on the list for the record; the flow passes only
    the active ones to the reader. */
export interface NameEntry extends NameRow {
  active: boolean;
}

const name = (kind: string, farm: string, nameText: string, also: string | null = null, active = true): NameEntry =>
  ({ name: nameText, kind, farm, also, active });

export const DOCKET_NAMES: NameEntry[] = [
  name("Farm", "", "Tellwood Downs"),
  name("Farm", "", "Mallowfield"),

  name("Machine", "Tellwood Downs", "Header 3"),
  name("Machine", "Tellwood Downs", "Header 8"),
  name("Machine", "Tellwood Downs", "Header 11"),
  name("Machine", "Mallowfield", "Header 5"),
  name("Machine", "Mallowfield", "Header 6"),
  name("Machine", "Mallowfield", "Header 14"),

  name("Paddock", "Tellwood Downs", "Bore East"),
  name("Paddock", "Tellwood Downs", "Bore West"),
  name("Paddock", "Tellwood Downs", "Lignum Flat", "Lignum"),
  name("Paddock", "Tellwood Downs", "Middle Block", "Middle Blk"),
  name("Paddock", "Tellwood Downs", "Pine Ridge", "Pine Rdg"),
  name("Paddock", "Tellwood Downs", "Pump 14"),
  name("Paddock", "Tellwood Downs", "Pump 15"),
  name("Paddock", "Tellwood Downs", "Old Orchard", null, false),
  // Mallowfield lists every paddock under its initials; operators leave them off.
  name("Paddock", "Mallowfield", "MF Back Flat"),
  name("Paddock", "Mallowfield", "MF Creek 2"),
  name("Paddock", "Mallowfield", "MF Creek 3"),
  name("Paddock", "Mallowfield", "MF River Block", "River Blk"),
  name("Paddock", "Mallowfield", "MF Top Dam"),
  name("Paddock", "Mallowfield", "MF Old Lucerne", null, false),

  name("Operator", "", "Declan Brennock", "Dec Brennock"),
  name("Operator", "", "Fergus Lanyon", "F Lanyon"),
  name("Operator", "", "Kai Ostrowski", "Kai O"),
  name("Operator", "", "Rhett Cutmore", "R Cutmore"),
  name("Operator", "", "Ruben Quist", "R Quist; Ruben Q"),
  name("Operator", "", "Doug Wraight", null, false),
];

/** What the flow passes the reader: the active names. */
export const ACTIVE_NAMES: NameRow[] = DOCKET_NAMES.filter((n) => n.active);

// ---- the Hectare Logs: each farm's Dockets sheet ----

/** The Dockets sheet's headings, left to right, as production's logColumns finds them: the
    machine, Docket No., Date and Paddock, then each meter's Hrs, Start and Finish. Ha/Hr is a
    formula too; Operator and Crop are the office's own columns. */
export const HEADINGS: string[] = ["Machine ID", "Docket No.", "Date", "Paddock", "Rotor Hrs", "Start", "Finish",
  "Engine Hrs", "Start", "Finish", "Total Hectares", "Start", "Finish", "Ha/Hr", "Operator", "Crop"];

/** The sheet's own formulas by column, in R1C1 (what getFormulasR1C1 returns), with their number
    formats. Each Hrs column is its Finish less its Start; Ha/Hr is Total Hectares over Rotor Hrs. */
const FORMULAS: [column: number, formula: string, format: string][] = [
  [4, "=RC[2]-RC[1]", "0.0"],
  [7, "=RC[2]-RC[1]", "0.0"],
  [10, "=RC[2]-RC[1]", "0.0"],
  [13, '=IFERROR(RC[-3]/RC[-9],"")', "0.00"],
];

type LogEntry = [date: string, docketNo: number, machine: string, paddock: string, operator: string,
  rotorStart: number, rotorFinish: number, engineStart: number, engineFinish: number,
  areaStart: number, areaFinish: number, crop: string];

function logSheet(entries: LogEntry[]): Sheet {
  const sheet: Sheet = { values: [HEADINGS.slice()], formulas: [HEADINGS.map(() => "")], formats: [HEADINGS.map(() => "General")] };
  entries.forEach(([date, docketNo, machine, paddock, operator, rs, rf, es, ef, as, af, crop], i) => {
    const r = i + 1;
    const typed: CellValue[] = [machine, docketNo, excelSerial(date) ?? "", paddock, "", rs, rf, "", es, ef, "", as, af, "",
      operator, crop];
    typed.forEach((v, c) => setValue(sheet, r, c, v));
    setNumberFormat(sheet, r, 2, "d/mm/yyyy");
    for (const [c, formula, format] of FORMULAS) {
      setFormulaR1C1(sheet, r, c, formula);
      setNumberFormat(sheet, r, c, format);
    }
  });
  recalc(sheet);
  return sheet;
}

/** Tellwood Downs: three headers, each with its own docket book. Header 8 and Header 11 zero their
    area meter each day, so their area start is 0. */
const TELLWOOD_LOG: LogEntry[] = [
  ["2026-11-10", 4731, "Header 3", "Bore East", "Declan Brennock", 1452.6, 1461.8, 2049.6, 2060.4, 2788.4, 2823.9, "Wheat"],
  ["2026-11-10", 6152, "Header 8", "Pump 14", "Rhett Cutmore", 2307.2, 2316.4, 3011.8, 3022.9, 0, 36.4, "Wheat"],
  ["2026-11-10", 2918, "Header 11", "Middle Block", "Fergus Lanyon", 718.3, 726.6, 902.5, 912.4, 0, 31.2, "Barley"],
  ["2026-11-11", 6153, "Header 8", "Pump 14", "Rhett Cutmore", 2316.4, 2326.1, 3022.9, 3034.6, 0, 39.1, "Wheat"],
  ["2026-11-12", 4732, "Header 3", "Bore East", "Declan Brennock", 1461.8, 1471.3, 2060.7, 2071.9, 2823.9, 2861.2, "Wheat"],
  ["2026-11-12", 2919, "Header 11", "Middle Block", "Fergus Lanyon", 726.6, 735.9, 912.4, 923.7, 0, 35.8, "Barley"],
  ["2026-11-13", 6154, "Header 8", "Pump 15", "Rhett Cutmore", 2326.1, 2334.5, 3034.8, 3044.9, 0, 32.2, "Wheat"],
  ["2026-11-14", 4733, "Header 3", "Bore West", "Declan Brennock", 1471.3, 1479.9, 2071.9, 2082.3, 2861.2, 2898.1, "Wheat"],
  ["2026-11-16", 2920, "Header 11", "Bore West", "Fergus Lanyon", 735.9, 743.7, 923.9, 933.5, 0, 29.1, "Barley"],
  ["2026-11-17", 4734, "Header 3", "Pine Ridge", "Declan Brennock", 1479.9, 1489.7, 2082.6, 2094.1, 2898.1, 2937.4, "Wheat"],
  ["2026-11-17", 6155, "Header 8", "Lignum Flat", "Kai Ostrowski", 2334.5, 2344.3, 3044.9, 3056.7, 0, 40.6, "Wheat"],
];

/** Mallowfield: three more headers. Header 6 zeroes its area meter each day. */
const MALLOWFIELD_LOG: LogEntry[] = [
  ["2026-11-11", 3846, "Header 5", "MF Top Dam", "Ruben Quist", 1064.3, 1073.1, 1405.2, 1415.8, 1612.7, 1647.5, "Canola"],
  ["2026-11-11", 5273, "Header 14", "MF Creek 3", "Kai Ostrowski", 486.4, 494.9, 641.7, 652.0, 903.6, 936.4, "Barley"],
  ["2026-11-12", 5274, "Header 14", "MF Creek 3", "Kai Ostrowski", 494.9, 504.2, 652.0, 663.1, 936.4, 972.7, "Barley"],
  ["2026-11-13", 3847, "Header 5", "MF Top Dam", "Ruben Quist", 1073.1, 1082.9, 1415.8, 1427.3, 1647.5, 1686.2, "Canola"],
  ["2026-11-16", 3848, "Header 5", "MF Creek 2", "Ruben Quist", 1082.9, 1091.2, 1427.6, 1437.4, 1686.2, 1718.9, "Canola"],
  ["2026-11-16", 7609, "Header 6", "MF River Block", "Rhett Cutmore", 1806.5, 1815.2, 2318.4, 2328.7, 0, 34.1, "Canola"],
  ["2026-11-17", 3849, "Header 5", "MF Creek 2", "Ruben Quist", 1091.2, 1100.7, 1437.4, 1448.6, 1718.9, 1755.3, "Canola"],
  ["2026-11-18", 7610, "Header 6", "MF River Block", "Rhett Cutmore", 1815.2, 1824.9, 2328.7, 2340.3, 0, 38.5, "Canola"],
];

export const INITIAL_SHEETS: Record<Farm, Sheet> = {
  "Tellwood Downs": logSheet(TELLWOOD_LOG),
  Mallowfield: logSheet(MALLOWFIELD_LOG),
};

// ---- the photos waiting in Dockets To Check ----

/** The docket as the operator wrote it, to draw the photo from. */
export interface Handwriting {
  docketNo: string;
  /** Each box's handwriting, by field. */
  values: Record<string, string>;
  /** A number written, crossed out, and written again beside it: the crossed-out one. */
  crossed?: Record<string, string>;
  /** Boxes whose writing is struck through, with a correction above the line. */
  above?: Record<string, string>;
  /** Dirt over part of a box's writing: the first and last character it covers. */
  smudged?: Record<string, [number, number]>;
}

export interface Photo {
  id: string;
  /** The farm whose folder the photo landed in. */
  farm: Farm;
  /** Shown beside the docket number when there is more than one photo of it. */
  note?: string;
  /** Document Intelligence's words, placed in their boxes (precomputed). */
  placed: Placed;
  written: Handwriting;
  /** How the photo was taken: its tilt in degrees, and whether the docket lay in shade. */
  tilt: number;
  shade: boolean;
}

const w = (text: string, conf: number): Word => ({ text, conf });
/** A box read as one run of words. */
const one = (...words: Word[]): Box => ({ words, runs: [words], lines: 1 });
/** A box read as two runs, with a gap between: two numbers. */
const two = (a: Word[], b: Word[]): Box => ({ words: a.concat(b), runs: [a, b], lines: 1 });
const placed = (located: Record<string, Box>, above: Record<string, string> = {}): Placed =>
  ({ names: Object.keys(located), located, aboveNames: Object.keys(above), above });

const HEADER_8_DOCKET: Handwriting = {
  docketNo: "6156",
  values: { date: "18/11/26", machine_id: "Header 8", property: "Tellwood Downs", paddock: "Lignum Flat",
    operator: "Kai O", rotor_finish: "2353.7", rotor_start: "2344.3", rotor_total: "9.4",
    engine_finish: "3067.8", engine_start: "3056.7", engine_total: "11.1",
    area_finish: "37.9", area_start: "0", area_total: "37.9 ha" },
};

/** In the order they were read: each is checked against the log and the dockets read before it. */
export const PHOTOS: Photo[] = [
  {
    // Smudged: the header's number is under the dirt, the operator's name lost its end, the area
    // start's 7 read as a 1, the year's 6 as a 5, and an engine 5 as an S.
    id: "4735",
    farm: "Tellwood Downs",
    placed: placed({
      docket_no: one(w("4735", 0.99)),
      date: one(w("19/11/25", 0.91)),
      machine_id: one(w("Header", 0.58)),
      property: one(w("Tellwood", 0.9)),
      paddock: one(w("Pine", 0.92), w("Rdg", 0.9)),
      operator: one(w("Dec", 0.9), w("Bren", 0.55)),
      rotor_finish: one(w("1499.1", 0.94)),
      rotor_start: one(w("1489.7", 0.95)),
      rotor_total: one(w("9.4", 0.96), w("hrs", 0.88)),
      engine_finish: one(w("210S.4", 0.62)),
      engine_start: one(w("2094.1", 0.93)),
      engine_total: one(w("11.3", 0.95)),
      area_finish: one(w("2973.5", 0.92)),
      area_start: one(w("2931.4", 0.71)),
      area_total: one(w("36.1", 0.94), w("ha", 0.9)),
    }),
    written: {
      docketNo: "4735",
      values: { date: "19/11/26", machine_id: "Header 3", property: "Tellwood", paddock: "Pine Rdg",
        operator: "Dec Brennock", rotor_finish: "1499.1", rotor_start: "1489.7", rotor_total: "9.4 hrs",
        engine_finish: "2105.4", engine_start: "2094.1", engine_total: "11.3",
        area_finish: "2973.5", area_start: "2937.4", area_total: "36.1 ha" },
      smudged: { machine_id: [7, 7], operator: [8, 11], area_start: [3, 3] },
    },
    tilt: -0.8,
    shade: false,
  },
  {
    // Engine finish and start written in each other's boxes, a total crossed out and rewritten,
    // and the paddock corrected above its line.
    id: "3850",
    farm: "Mallowfield",
    placed: placed(
      {
        docket_no: one(w("3850", 0.99)),
        date: one(w("19/11/26", 0.93)),
        machine_id: one(w("5", 0.88)),
        property: one(w("Mallowfield", 0.9)),
        paddock: one(w("Creek", 0.9), w("2", 0.86)),
        operator: one(w("R", 0.86), w("Quist", 0.93)),
        rotor_finish: one(w("1110.3", 0.95)),
        rotor_start: one(w("1100.7", 0.94)),
        rotor_total: two([w("6.9", 0.64)], [w("9.6", 0.91)]),
        engine_finish: one(w("1448.6", 0.93)),
        engine_start: one(w("1459.8", 0.92)),
        engine_total: one(w("11.2", 0.95)),
        area_finish: one(w("1792.1", 0.94)),
        area_start: one(w("1755.3", 0.93)),
        area_total: one(w("36.8", 0.92), w("ha", 0.9)),
      },
      { paddock: "Back Flat" }
    ),
    written: {
      docketNo: "3850",
      values: { date: "19/11/26", machine_id: "5", property: "Mallowfield", paddock: "Creek 2",
        operator: "R Quist", rotor_finish: "1110.3", rotor_start: "1100.7", rotor_total: "9.6",
        engine_finish: "1448.6", engine_start: "1459.8", engine_total: "11.2",
        area_finish: "1792.1", area_start: "1755.3", area_total: "36.8 ha" },
      crossed: { rotor_total: "6.9" },
      above: { paddock: "Back Flat" },
    },
    tilt: 1.6,
    shade: false,
  },
  {
    // Clean: every cell read surely, and the log and the arithmetic agree with each one.
    id: "6156",
    farm: "Tellwood Downs",
    placed: placed({
      docket_no: one(w("6156", 0.99)),
      date: one(w("18/11/26", 0.94)),
      machine_id: one(w("Header", 0.95), w("8", 0.93)),
      property: one(w("Tellwood", 0.92), w("Downs", 0.9)),
      paddock: one(w("Lignum", 0.93), w("Flat", 0.92)),
      operator: one(w("Kai", 0.91), w("O", 0.88)),
      rotor_finish: one(w("2353.7", 0.95)),
      rotor_start: one(w("2344.3", 0.94)),
      rotor_total: one(w("9.4", 0.96)),
      engine_finish: one(w("3067.8", 0.93)),
      engine_start: one(w("3056.7", 0.95)),
      engine_total: one(w("11.1", 0.94)),
      area_finish: one(w("37.9", 0.95)),
      area_start: one(w("0", 0.97)),
      area_total: one(w("37.9", 0.93), w("ha", 0.9)),
    }),
    written: HEADER_8_DOCKET,
    tilt: -1.2,
    shade: false,
  },
  {
    // The clean docket again, photographed a second time in the shade: the "ha" after its area
    // total read as digits.
    id: "6156-2",
    farm: "Tellwood Downs",
    note: "second photo",
    placed: placed({
      docket_no: one(w("6156", 0.97)),
      date: one(w("18/11/26", 0.88)),
      machine_id: one(w("Header", 0.9), w("8", 0.84)),
      property: one(w("Tellwood", 0.86), w("Downs", 0.83)),
      paddock: one(w("Lignum", 0.86), w("Flat", 0.85)),
      operator: one(w("Kai", 0.88), w("O", 0.81)),
      rotor_finish: one(w("2353.7", 0.9)),
      rotor_start: one(w("2344.3", 0.89)),
      rotor_total: one(w("9.4", 0.92)),
      engine_finish: one(w("3067.8", 0.88)),
      engine_start: one(w("3056.7", 0.9)),
      engine_total: one(w("11.1", 0.9)),
      area_finish: one(w("37.9", 0.91)),
      area_start: one(w("0", 0.95)),
      area_total: one(w("37.942", 0.83)),
    }),
    written: HEADER_8_DOCKET,
    tilt: 2.4,
    shade: true,
  },
];
