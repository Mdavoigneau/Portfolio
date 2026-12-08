/**
 * The season the miniature shows, worked out once when it loads: the invented
 * passes run through the ported pipeline, then read back one paddock and one
 * date at a time. No React here.
 */

import { MAP_END, MAP_START, PADDOCKS, PASSES, type Paddock, type Pass } from "./data";
import type { Ellipse } from "./geometry";
import { classify, runSeason, type Basis, type Iso, type Signal, type Trend } from "./logic";

export const SEASON = runSeason(PADDOCKS, PASSES, MAP_START, MAP_END);

/** Map dates, the slider's stops: one per pass used inside the window. */
export const MAP_DATES: readonly Iso[] = SEASON.mapDates;
export const LAST_INDEX = MAP_DATES.length - 1;

/** Every pass inside the window, skipped ones too, for the pass track. */
export interface WindowPass {
  pass: Pass;
  /** its stop on the slider, or null if production skipped it */
  index: number | null;
}

export const WINDOW: readonly WindowPass[] = PASSES.filter((p) => p.date >= MAP_START && p.date <= MAP_END).map(
  (pass) => {
    const i = MAP_DATES.indexOf(pass.date);
    return { pass, index: i < 0 ? null : i };
  }
);

export const PASS_BY_DATE: ReadonlyMap<Iso, Pass> = new Map(PASSES.map((p) => [p.date, p]));

export const STATION_HA = SEASON.paddocks.reduce((total, p) => total + p.areaHa, 0);

export const DEFAULT_PADDOCK = "creek-flat";

/** The paddocks in name order, for the picker. */
export const PADDOCKS_BY_NAME = [...SEASON.paddocks].sort((a, b) => a.paddockName.localeCompare(b.paddockName));

/** The cloud over the pass on one map date. */
export function cloudsAt(index: number): readonly Ellipse[] {
  return PASS_BY_DATE.get(MAP_DATES[index] ?? "")?.clouds ?? [];
}

/** One paddock on one map date, as the panels read it. */
export interface PaddockView {
  paddock: Paddock;
  /** rounded to 0.1 ha, as the report gives it */
  areaHa: number;
  date: Iso;
  tsdm: number | null;
  error: number | null;
  green: number | null;
  dead: number | null;
  cover: { green: number | null; dead: number | null; bare: number | null };
  /** feed on offer, kg DM */
  foo: number | null;
  /** % of the paddock this pass saw */
  captured: number;
  /** this pass's own reading, before smoothing */
  observed: number | null;
  trend: Trend | null;
  changeRate: number | null;
  signal: Signal;
  basis: Basis;
  classIndex: number | null;
}

const EMPTY_BASIS: Basis = { method: null, passes: 0, recent: 0, newestAge: null, held: false };

export function viewAt(paddockId: string, index: number): PaddockView {
  const report = SEASON.paddocks.find((p) => p.paddockId === paddockId) ?? SEASON.paddocks[0];
  const paddock = PADDOCKS.find((p) => p.id === report?.paddockId) ?? PADDOCKS[0];
  if (report === undefined || paddock === undefined) throw new Error("the season has no paddocks");
  const s = report.stats;
  const at = <T,>(xs: readonly T[], fallback: T): T => xs[index] ?? fallback;
  const tsdm = at(s.tsdm.median, null);
  return {
    paddock,
    areaHa: report.areaHa,
    date: at(s.tsdm.dates, MAP_START),
    tsdm,
    error: at(s.tsdm.medianError, null),
    green: at(s.tsdmgreen.median, null),
    dead: at(s.tsdmdead.median, null),
    cover: { green: at(s.fcgreen.median, null), dead: at(s.fcdead.median, null), bare: at(s.fcbare.median, null) },
    foo: s.tsdm.foo ? at(s.tsdm.foo, null) : null,
    captured: at(s.tsdm.captured, 0),
    observed: at(s.tsdm.capturedMedian, null),
    trend: at(s.tsdm.trend, null),
    changeRate: at(s.tsdm.changeRate, null),
    signal: at(s.tsdm.signalStrength, "none"),
    basis: at(s.tsdm.basis, EMPTY_BASIS),
    classIndex: classify(tsdm),
  };
}

/** Every paddock on one map date. */
export function stationAt(index: number): PaddockView[] {
  return PADDOCKS.map((p) => viewAt(p.id, index));
}

/** How many paddocks have each signal on one map date. */
export function signalCounts(station: readonly PaddockView[]): Record<Signal, number> {
  const counts: Record<Signal, number> = { good: 0, low: 0, poor: 0, none: 0 };
  for (const v of station) counts[v.signal] += 1;
  return counts;
}
