/**
 * The invented feedlot behind the miniature: the movements of Jan to Apr 2026,
 * plus the first inductions of May. Every advice number, lot, class, buyer and
 * figure is made up, at believable magnitudes. Each cattle class has a small
 * per-head profile, and the rows are drawn from it with a seeded PRNG
 * (mulberry32), so the data is identical on every visit.
 *
 * The edge cases are seeded on purpose; each one puts a rule in logic.ts to work:
 *   730517  moved 30 Jan, killed 2 Feb: a different month on each basis
 *   731597  moved 31 Mar, killed 1 Apr: the same across a quarter end
 *   732014  moved 30 Apr, killed 1 May, in the open month
 *   731266  a condemned carcase: killed, no carcase weight, no proceeds
 *   730955  dispatched, but the kill sheet never arrived (no kill date)
 *   730690  a reversal row carrying negative head days
 *   731104  one row keyed with a stray move date, 20 Feb for 2 Mar
 *   730811  sold without a carcase weight, so per-kg falls back to pay weight
 *   April   not allocated yet: its movements are in the pending table
 */

import type { Basis, Database, IsoDate, Movement, PendingMove, Reference } from "./logic";

/** The fixed "today": the miniature never reads the visitor's clock. */
export const TODAY: IsoDate = "2026-05-12";

/** The last day the month-end allocation has run for. Movements after it are
    in the pending table, and their allocated columns are still empty. */
export const ALLOCATED_THROUGH: IsoDate = "2026-03-31";

/** periods.FIRST_DATA_YEAR: the month picker offers no earlier year. */
export const FIRST_DATA_YEAR = 2026;

export const TOOL_VERSION = "0.7.3";

/** mulberry32: a tiny seeded PRNG, so the figures never drift between visits. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** Two classes share the number 5, so "Group" alone cannot tell them apart:
    the reason the CSV carries the full Cattle Class as well. TRIAL has no
    number at all. */
type ClassId = "2: Domestic heifers" | "3: Domestic steers" | "5: Export steers" | "5: Export heifers" | "TRIAL";

interface Profile {
  /** in-weight, kg per head */
  inKg: number;
  /** pay weight at dispatch, kg per head */
  payKg: number;
  /** carcase kg over pay kg */
  yield: number;
  /** days on feed */
  dof: number;
  /** ration eaten as fed, kg per head per day */
  asFedKg: number;
  /** ration cost, $ per tonne as fed */
  rationPerT: number;
  /** sale price, $ per carcase kg */
  pricePerKg: number;
  /** purchase cost, $ per kg of in-weight */
  cattlePerKg: number;
  /** hospital treatments, $ per head */
  medicine: number;
}

const PROFILES: Record<ClassId, Profile> = {
  "2: Domestic heifers": { inKg: 318, payKg: 468, yield: 0.546, dof: 76, asFedKg: 11.1, rationPerT: 392, pricePerKg: 8.1, cattlePerKg: 4.55, medicine: 6.4 },
  "3: Domestic steers": { inKg: 362, payKg: 545, yield: 0.552, dof: 92, asFedKg: 12.2, rationPerT: 392, pricePerKg: 8.05, cattlePerKg: 4.4, medicine: 5.9 },
  "5: Export steers": { inKg: 428, payKg: 712, yield: 0.561, dof: 138, asFedKg: 13.3, rationPerT: 405, pricePerKg: 7.45, cattlePerKg: 4.1, medicine: 8.2 },
  "5: Export heifers": { inKg: 377, payKg: 604, yield: 0.548, dof: 121, asFedKg: 12.6, rationPerT: 405, pricePerKg: 7.3, cattlePerKg: 4.05, medicine: 7.1 },
  TRIAL: { inKg: 351, payKg: 548, yield: 0.553, dof: 104, asFedKg: 12.4, rationPerT: 428, pricePerKg: 8.0, cattlePerKg: 4.3, medicine: 4.8 },
};

const DM_SHARE = 0.86; // dry matter in the ration
const PROCESSING = 23.5; // induction processing, $ per head
const YARDAGE = 0.55; // $ per head per day
const LEVY = 5; // transaction levy, $ per head sold

type Buyer = "Tallowmere Meats" | "Brindlegate Processing";
const FREIGHT: Record<Buyer, number> = { "Tallowmere Meats": 24.8, "Brindlegate Processing": 31.2 };

type Quirk = "negativeHeadDays" | "noCarcaseWeight" | "condemned";

interface SaleLine {
  lot: string;
  cls: ClassId;
  head: number;
  quirk?: Quirk;
  /** a move date keyed differently from the rest of the consignment */
  moved?: IsoDate;
  /** a one-off cost on this line, $ */
  misc?: number;
}

interface Consignment {
  advice: string;
  buyer: Buyer;
  moved: IsoDate;
  /** null: dispatched, and the kill sheet never arrived */
  killed: IsoDate | null;
  /** $ per head */
  discount?: number;
  /** $ per head */
  commission?: number;
  lines: SaleLine[];
}

const SALES: Consignment[] = [
  { advice: "730118", buyer: "Tallowmere Meats", moved: "2026-01-08", killed: "2026-01-09", lines: [
    { lot: "412", cls: "3: Domestic steers", head: 34 },
    { lot: "418", cls: "2: Domestic heifers", head: 18 },
  ] },
  { advice: "730342", buyer: "Brindlegate Processing", moved: "2026-01-20", killed: "2026-01-21", commission: 15, lines: [
    { lot: "425", cls: "5: Export steers", head: 41 },
    { lot: "426", cls: "5: Export heifers", head: 12 },
  ] },
  { advice: "730517", buyer: "Tallowmere Meats", moved: "2026-01-30", killed: "2026-02-02", lines: [
    { lot: "431", cls: "3: Domestic steers", head: 28 },
  ] },
  { advice: "730690", buyer: "Brindlegate Processing", moved: "2026-02-10", killed: "2026-02-11", discount: 12, lines: [
    { lot: "436", cls: "5: Export steers", head: 38 },
    { lot: "440", cls: "5: Export steers", head: 2, quirk: "negativeHeadDays" },
  ] },
  { advice: "730811", buyer: "Tallowmere Meats", moved: "2026-02-17", killed: "2026-02-18", lines: [
    { lot: "447", cls: "2: Domestic heifers", head: 22, quirk: "noCarcaseWeight" },
    { lot: "449", cls: "3: Domestic steers", head: 15 },
  ] },
  { advice: "730955", buyer: "Brindlegate Processing", moved: "2026-02-24", killed: null, lines: [
    { lot: "452", cls: "3: Domestic steers", head: 19 },
  ] },
  { advice: "731104", buyer: "Tallowmere Meats", moved: "2026-03-02", killed: "2026-03-03", lines: [
    { lot: "458", cls: "5: Export heifers", head: 30 },
    { lot: "459", cls: "5: Export steers", head: 26 },
    { lot: "463", cls: "5: Export steers", head: 2, moved: "2026-02-20" },
  ] },
  { advice: "731266", buyer: "Brindlegate Processing", moved: "2026-03-12", killed: "2026-03-13", lines: [
    { lot: "466", cls: "3: Domestic steers", head: 31 },
    { lot: "466", cls: "3: Domestic steers", head: 1, quirk: "condemned" },
  ] },
  { advice: "731420", buyer: "Tallowmere Meats", moved: "2026-03-24", killed: "2026-03-25", lines: [
    { lot: "471", cls: "TRIAL", head: 12, misc: 38.5 },
    { lot: "474", cls: "2: Domestic heifers", head: 25 },
  ] },
  { advice: "731597", buyer: "Brindlegate Processing", moved: "2026-03-31", killed: "2026-04-01", lines: [
    { lot: "478", cls: "5: Export steers", head: 36 },
    { lot: "479", cls: "5: Export heifers", head: 9 },
  ] },
  { advice: "731733", buyer: "Tallowmere Meats", moved: "2026-04-08", killed: "2026-04-09", lines: [
    { lot: "481", cls: "3: Domestic steers", head: 40 },
  ] },
  { advice: "731880", buyer: "Brindlegate Processing", moved: "2026-04-21", killed: "2026-04-22", lines: [
    { lot: "485", cls: "2: Domestic heifers", head: 27 },
    { lot: "486", cls: "3: Domestic steers", head: 11 },
  ] },
  { advice: "732014", buyer: "Tallowmere Meats", moved: "2026-04-30", killed: "2026-05-01", lines: [
    { lot: "488", cls: "5: Export steers", head: 33 },
  ] },
];

const DEADS: { advice: string; date: IsoDate; lot: string; cls: ClassId; cause: string; dof: number }[] = [
  { advice: "730260", date: "2026-01-14", lot: "418", cls: "2: Domestic heifers", cause: "Pneumonia", dof: 41 },
  { advice: "730602", date: "2026-02-06", lot: "436", cls: "5: Export steers", cause: "Bloat", dof: 97 },
  { advice: "731388", date: "2026-03-19", lot: "471", cls: "TRIAL", cause: "Lameness", dof: 66 },
  { advice: "731812", date: "2026-04-15", lot: "481", cls: "3: Domestic steers", cause: "Pneumonia", dof: 80 },
];

/** Moved back to a backgrounding block before finishing: weighed out, and
    never on the ration, so no as-fed kg. */
const TRANSFERS: { advice: string; date: IsoDate; lot: string; cls: ClassId; head: number; days: number }[] = [
  { advice: "730984", date: "2026-02-26", lot: "452", cls: "3: Domestic steers", head: 3, days: 18 },
  { advice: "731958", date: "2026-04-27", lot: "485", cls: "2: Domestic heifers", head: 4, days: 12 },
];

/** Cattle coming in. The extractor never selects inductions, but they sit in
    the pending table like any other unallocated movement. */
const INDUCTIONS: { advice: string; date: IsoDate; lot: string; cls: ClassId; head: number; origin: string }[] = [
  { advice: "731790", date: "2026-04-13", lot: "491", cls: "3: Domestic steers", head: 64, origin: "Saleyard" },
  { advice: "732101", date: "2026-05-04", lot: "494", cls: "5: Export steers", head: 58, origin: "Saleyard" },
  { advice: "732155", date: "2026-05-07", lot: "497", cls: "2: Domestic heifers", head: 46, origin: "Backgrounding block" },
];

const BLANK_SALE = { grossValue: 0, discount: 0, freight: 0, levy: 0, commission: 0, miscCosts: 0 };

function feedTotal(m: Pick<Movement, "allocRation" | "allocProcessing" | "allocMedicine" | "allocYardage">): number {
  return cents(m.allocRation + m.allocProcessing + m.allocMedicine + m.allocYardage);
}

function generate(): Movement[] {
  const rnd = mulberry32(20260512);
  const jitter = (spread: number) => 1 + (rnd() * 2 - 1) * spread;
  const out: Movement[] = [];

  for (const c of SALES) {
    for (const l of c.lines) {
      const p = PROFILES[l.cls];
      const dof = Math.round(p.dof * jitter(0.06));
      const headDays = l.head * dof;
      const inKg = Math.round(l.head * p.inKg * jitter(0.03));
      const payKg = Math.round(l.head * p.payKg * jitter(0.03));
      const hscKg = Math.round(payKg * p.yield * jitter(0.015));
      const asFed = Math.round(headDays * p.asFedKg * jitter(0.04));
      const treated = rnd() >= 0.3;
      const parts = {
        allocRation: cents((asFed / 1000) * p.rationPerT),
        allocProcessing: cents(l.head * PROCESSING),
        allocMedicine: treated ? cents(l.head * p.medicine * jitter(0.25)) : 0,
        allocYardage: cents(headDays * YARDAGE),
      };
      let m: Movement = {
        stockAdviceNo: c.advice, cattleClassId: l.cls, lotNo: l.lot, moveType: "OD", originDestCause: c.buyer,
        moveDate: l.moved ?? c.moved, killDate: c.killed, head: l.head, allocHeadDays: headDays,
        hscWgt: hscKg, payWgt: payKg, allocPayWgtIn: inKg, allocAsFed: asFed, allocDm: Math.round(asFed * DM_SHARE),
        allocCostCattle: cents(inKg * p.cattlePerKg * jitter(0.02)), ...parts, allocCostFeed: feedTotal(parts),
        grossValue: cents(hscKg * p.pricePerKg * jitter(0.02)),
        discount: cents(l.head * (c.discount ?? 0)), freight: cents(l.head * FREIGHT[c.buyer]),
        levy: cents(l.head * LEVY), commission: cents(l.head * (c.commission ?? 0)), miscCosts: l.misc ?? 0,
      };
      if (c.killed === null) m = { ...m, ...BLANK_SALE, freight: m.freight, hscWgt: 0 };
      if (l.quirk === "negativeHeadDays") m = { ...m, allocHeadDays: -23 * l.head };
      if (l.quirk === "noCarcaseWeight") m = { ...m, hscWgt: 0, grossValue: cents(payKg * p.pricePerKg * p.yield) };
      if (l.quirk === "condemned") m = { ...m, ...BLANK_SALE, freight: m.freight, hscWgt: 0 };
      out.push(m);
    }
  }

  for (const d of DEADS) {
    const p = PROFILES[d.cls];
    const inKg = Math.round(p.inKg * jitter(0.04));
    const asFed = Math.round(d.dof * p.asFedKg * 0.8 * jitter(0.05));
    const parts = {
      allocRation: cents((asFed / 1000) * p.rationPerT),
      allocProcessing: PROCESSING,
      allocMedicine: cents(p.medicine * 6 * jitter(0.2)),
      allocYardage: cents(d.dof * YARDAGE),
    };
    out.push({
      stockAdviceNo: d.advice, cattleClassId: d.cls, lotNo: d.lot, moveType: "D", originDestCause: d.cause,
      moveDate: d.date, killDate: null, head: 1, allocHeadDays: d.dof, hscWgt: 0, payWgt: 0, allocPayWgtIn: inKg,
      allocAsFed: asFed, allocDm: Math.round(asFed * DM_SHARE), allocCostCattle: cents(inKg * p.cattlePerKg),
      ...parts, allocCostFeed: feedTotal(parts), ...BLANK_SALE,
    });
  }

  for (const t of TRANSFERS) {
    const p = PROFILES[t.cls];
    const inKg = Math.round(t.head * p.inKg * jitter(0.03));
    const payKg = Math.round(inKg * 1.04);
    const parts = {
      allocRation: 0,
      allocProcessing: cents(t.head * PROCESSING),
      allocMedicine: 0,
      allocYardage: cents(t.head * t.days * YARDAGE),
    };
    out.push({
      stockAdviceNo: t.advice, cattleClassId: t.cls, lotNo: t.lot, moveType: "LTO", originDestCause: "Backgrounding block",
      moveDate: t.date, killDate: null, head: t.head, allocHeadDays: t.head * t.days, hscWgt: 0, payWgt: payKg,
      allocPayWgtIn: inKg, allocAsFed: 0, allocDm: 0, allocCostCattle: cents(inKg * p.cattlePerKg), ...parts,
      allocCostFeed: feedTotal(parts), ...BLANK_SALE, grossValue: cents(payKg * 4.2), freight: cents(t.head * 18),
    });
  }

  for (const i of INDUCTIONS) {
    out.push({
      stockAdviceNo: i.advice, cattleClassId: i.cls, lotNo: i.lot, moveType: "I", originDestCause: i.origin,
      moveDate: i.date, killDate: null, head: i.head, allocHeadDays: 0, hscWgt: 0,
      payWgt: Math.round(i.head * PROFILES[i.cls].inKg), allocPayWgtIn: 0, allocAsFed: 0, allocDm: 0,
      allocCostCattle: 0, allocRation: 0, allocProcessing: 0, allocMedicine: 0, allocYardage: 0, allocCostFeed: 0,
      ...BLANK_SALE,
    });
  }

  // After ALLOCATED_THROUGH the month-end allocation has not run: the cattle,
  // feed and yardage costs, weights and head days are not spread yet.
  return out.map((m) =>
    m.moveDate <= ALLOCATED_THROUGH
      ? m
      : {
          ...m, allocHeadDays: 0, allocPayWgtIn: 0, allocAsFed: 0, allocDm: 0, allocCostCattle: 0,
          allocRation: 0, allocProcessing: 0, allocMedicine: 0, allocYardage: 0, allocCostFeed: 0,
        }
  );
}

/** The movements table, as the extractor would find it on TODAY. */
export const MOVEMENTS: readonly Movement[] = generate();

/** The pending-moves table: every movement the allocation has not reached. */
export const PENDING_MOVES: readonly PendingMove[] = MOVEMENTS.filter((m) => m.moveDate > ALLOCATED_THROUGH).map(
  (m) => ({ moveDate: m.moveDate, moveType: m.moveType })
);

/**
 * The one month with report figures on record: February 2026, Sales section,
 * from a report run "FOR Move Dates" and printed on 6 Mar 2026. Every move-dates
 * run that contains February grades its February rows against these. The
 * cattle cost carries a variance recorded when the report was first
 * reconciled, and P/L moves with it.
 */
export const REFERENCE: Reference = {
  period: "2602",
  printed: "2026-03-06",
  figures: [
    { metric: "Rows", report: 5, recorded: null, note: "" },
    { metric: "Head", report: 79, recorded: null, note: "" },
    { metric: "HSCWgt", report: 21373, recorded: null, note: "" },
    { metric: "Pay Wgt", report: 48526, recorded: null, note: "" },
    { metric: "Gross Sales", report: 207974.24, recorded: null, note: "" },
    { metric: "Freight", report: 2215.2, recorded: null, note: "" },
    { metric: "Cattle Cost", report: 129801.39, recorded: 318.4, note: "the movement rows carry more cattle cost than the printed report; open, not investigated" },
    { metric: "Feedlot Cost", report: 53150.03, recorded: null, note: "" },
    { metric: "P/L", report: 21932.62, recorded: -318.4, note: "follows from the Cattle Cost line above" },
  ],
};

export const DATABASE: Database = {
  movements: MOVEMENTS,
  pending: PENDING_MOVES,
  reference: REFERENCE,
  firstMoveDate: MOVEMENTS.reduce((min, m) => (m.moveDate < min ? m.moveDate : min), "9999-12-31"),
};

/** What the output folder already holds: three earlier conversions, run the
    same way after each month closed. */
export const EARLIER_RUNS: ReadonlyArray<{ on: IsoDate; year: number; month: number; basis: Basis }> = [
  { on: "2026-02-09", year: 2026, month: 1, basis: "kill" },
  { on: "2026-03-10", year: 2026, month: 2, basis: "kill" },
  { on: "2026-04-08", year: 2026, month: 3, basis: "move" },
];
