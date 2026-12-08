/**
 * Pasture biomass from satellite: the production rules as pure TypeScript.
 * No React here; the miniature's components only read what these return.
 *
 * Each port keeps its production name, camelCased, and its comment names the
 * function and file it mirrors. The prototype is Python and numpy:
 *
 *   prototype/biomass_pipeline/paddocks.py  smooth, _weighted_line, _round, paddock_report
 *   prototype/biomass_pipeline/tsdm.py      CoverProxyTSDM.predict, partition_green_dead
 *   prototype/biomass_pipeline/config.py    TSDM_CLASSES (the class breaks)
 *   prototype/biomass_pipeline/render.py    classify, legend
 *   prototype/biomass_pipeline/run.py       the skip for cloudy passes, the map dates
 *   tools/feed_budget.py                    to_fixed, available, days_row, days_outcomes,
 *                                           stock_row, stock_outcomes
 *
 * One difference runs through it: a miniature capture is already one cover
 * split per paddock, where production models every pixel and takes medians.
 */

export type Iso = string; // "2026-11-02": ISO dates compare as strings

/** Ground cover from the fractional-cover model, in percent: bare soil, green
    (photosynthetic) and dead (non-photosynthetic) vegetation. */
export interface Cover {
  bare: number;
  green: number;
  dead: number;
}

export type Signal = "good" | "low" | "poor" | "none";
export type Trend = "Increasing" | "Steady" | "Decreasing";

const DAY_MS = 86_400_000;

/** Whole days since 1970-01-01, so Python's (day - d).days is a subtraction. */
export function dayNumber(date: Iso): number {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/**
 * numpy's sum of float64s, in numpy's order: under eight items one after the
 * other, up to 128 in eight running sums combined pairwise, and longer runs
 * split in half first. Production's sums run this way, so the last bits match,
 * and with them which way a rounding tie falls (a cover trend of exactly
 * -0.045 a day, say).
 */
function sum(xs: readonly number[]): number {
  const n = xs.length;
  const at = (i: number): number => xs[i] ?? 0;
  if (n < 8) {
    let total = 0;
    for (const x of xs) total += x;
    return total;
  }
  if (n <= 128) {
    const r = xs.slice(0, 8);
    let i = 8;
    for (; i < n - (n % 8); i += 8) for (let j = 0; j < 8; j++) r[j] = (r[j] ?? 0) + at(i + j);
    const [r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0, r5 = 0, r6 = 0, r7 = 0] = r;
    let total = ((r0 + r1) + (r2 + r3)) + ((r4 + r5) + (r6 + r7));
    for (; i < n; i++) total += at(i);
    return total;
  }
  let half = Math.floor(n / 2);
  half -= half % 8;
  return sum(xs.slice(0, half)) + sum(xs.slice(half));
}

/** np.clip for one value. */
const clip = (x: number, lo: number, hi: number): number => Math.min(Math.max(x, lo), hi);

/* ── Smoothing and signal strength: paddocks.py ──────────────────────────── */

export const SHORT_DAYS = 15; // the window for a plain weighted mean
export const LONG_DAYS = 45; // the furthest back a pass can count
export const MIN_CAPTURED = 10.0; // % of the paddock a pass must see to count
export const GOOD_MIN_OBS = 5; // passes that count, for a "good" signal
export const RECENT_DAYS = 5; // and one of them this recent
export const TREND_THRESHOLD = 5.0; // kg/ha/day either way, else "Steady"

interface LinePoint {
  daysBefore: number;
  value: number;
  weight: number;
}

/**
 * _weighted_line() in paddocks.py: a weighted least-squares line through the
 * passes, with x the days before the date, so x = 0 is the date itself.
 * Returns the line's value at the date and its slope per day.
 */
export function weightedLine(points: readonly LinePoint[]): { value: number; slope: number } {
  const total = sum(points.map((p) => p.weight));
  const rows = points.map((p) => ({ w: p.weight / total, x: -p.daysBefore, v: p.value }));
  const xm = sum(rows.map((r) => r.w * r.x));
  const ym = sum(rows.map((r) => r.w * r.v));
  const variance = sum(rows.map((r) => r.w * ((r.x - xm) * (r.x - xm))));
  const slope = variance > 0 ? sum(rows.map((r) => r.w * (r.x - xm) * (r.v - ym))) / variance : 0.0;
  return { value: ym - slope * xm, slope };
}

/** Not in production's result: which branch of smooth() ran, on how many
    passes, so the miniature can say why an estimate is what it is. */
export interface Basis {
  method: "mean" | "line" | "single" | null;
  /** passes that count: at least 10% seen, in the last 45 days */
  passes: number;
  /** of those, how many are from the last 15 days */
  recent: number;
  /** days since the newest pass that counts */
  newestAge: number | null;
  /** the fitted line was held to 0.75 to 1.25 times the range seen */
  held: boolean;
}

export interface Smoothed {
  estimate: number | null;
  error: number | null;
  /** per day, from a line through every pass that counts */
  changeRate: number | null;
  trend: Trend | null;
  signal: Signal;
  basis: Basis;
}

/**
 * smooth() in paddocks.py: the estimate for one paddock on the date of pass
 * `atIndex`, from that pass and the ones before it.
 *
 * A pass counts when it saw at least 10% of the paddock and is less than 45
 * days old, and each counts in proportion to how much it saw. Three or more in
 * the last 15 days give their weighted mean. Fewer, and a line is fitted
 * through all 45 days with weights fading by exp(-age/30), read off at the
 * date and held within 0.75 to 1.25 times the range actually seen.
 *
 * The signal is "good" with at least 5 passes that count, one in the last 5
 * days. Otherwise it is "low" when this pass saw half the paddock or more,
 * "poor" when it saw less, and "none" when it saw nothing.
 */
export function smooth(
  dates: readonly Iso[],
  captured: readonly number[],
  values: readonly (number | null)[],
  atIndex: number
): Smoothed {
  const date = dates[atIndex];
  const capturedNow = captured[atIndex];
  if (date === undefined || capturedNow === undefined) throw new RangeError(`no pass at index ${atIndex}`);
  const day = dayNumber(date);

  // The passes that count, oldest first.
  const obs: { age: number; weight: number; value: number }[] = [];
  for (let i = 0; i <= atIndex; i++) {
    const d = dates[i];
    const c = captured[i];
    const v = values[i];
    if (d === undefined || c === undefined || v === undefined || v === null) continue;
    const age = day - dayNumber(d);
    if (c >= MIN_CAPTURED && age < LONG_DAYS) obs.push({ age, weight: c / 100.0, value: v });
  }

  const good = obs.length >= GOOD_MIN_OBS && obs.some((o) => o.age < RECENT_DAYS);
  let signal: Signal;
  if (capturedNow <= 0) signal = "none";
  else if (good) signal = "good";
  else signal = capturedNow >= 50.0 ? "low" : "poor";

  const ages = obs.map((o) => o.age);
  const basis: Basis = {
    method: null,
    passes: obs.length,
    recent: 0,
    newestAge: ages.length > 0 ? Math.min(...ages) : null,
    held: false,
  };
  const result: Smoothed = { estimate: null, error: null, changeRate: null, trend: null, signal, basis };
  const newest = obs.at(-1);
  if (newest === undefined) return result;

  const vals = obs.map((o) => o.value);
  const recent = obs.filter((o) => o.age < SHORT_DAYS);
  basis.recent = recent.length;
  let estimate: number;
  let error: number | null;

  if (recent.length >= 3) {
    const w = sum(recent.map((o) => o.weight));
    const mean = sum(recent.map((o) => o.value * o.weight)) / w;
    const nEff = (w * w) / sum(recent.map((o) => o.weight * o.weight));
    estimate = mean;
    error = Math.sqrt(sum(recent.map((o) => (o.value - mean) * (o.value - mean) * o.weight)) / w / nEff);
    basis.method = "mean";
  } else if (obs.length >= 2) {
    const decay = obs.map((o) => ({ daysBefore: o.age, value: o.value, weight: o.weight * Math.exp(-o.age / 30.0) }));
    const line = weightedLine(decay);
    const held = clip(line.value, Math.min(...vals) * 0.75, Math.max(...vals) * 1.25);
    estimate = held;
    const spread = decay.map((p) => (p.value - held) * (p.value - held) * p.weight);
    error = Math.sqrt(sum(spread) / sum(decay.map((p) => p.weight)));
    basis.method = "line";
    basis.held = held !== line.value;
  } else {
    estimate = newest.value;
    error = null;
    basis.method = "single";
  }
  result.estimate = Math.max(estimate, 0.0);
  result.error = error;

  if (obs.length >= 3 && Math.max(...ages) - Math.min(...ages) >= 10) {
    const { slope } = weightedLine(obs.map((o) => ({ daysBefore: o.age, value: o.value, weight: o.weight })));
    result.changeRate = slope;
    result.trend = slope > TREND_THRESHOLD ? "Increasing" : slope < -TREND_THRESHOLD ? "Decreasing" : "Steady";
  }
  return result;
}

/**
 * _round() in paddocks.py, which is Python's round(): the float's exact binary
 * value is rounded and a true tie goes to the even digit (0.5 to 0, 1.5 to 2).
 * The forage budget below rounds ties away from zero instead, as JavaScript's
 * toFixed does; the report rounds like Python because it is Python.
 */
export function round(value: number | null, digits = 0): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  // toFixed(100) writes out every digit of the double, so no tie is invented.
  const [whole = "0", fraction = ""] = Math.abs(value).toFixed(100).split(".");
  const rest = fraction.slice(digits);
  const first = rest.charAt(0);
  const pastHalf = /[1-9]/.test(rest.slice(1));
  let scaled = BigInt(whole + fraction.slice(0, digits));
  const odd = scaled % 2n === 1n; // on a tie, an odd last digit goes up to even
  if (first > "5" || (first === "5" && (pastHalf || odd))) scaled += 1n;
  const scale = 10n ** BigInt(digits);
  const text = digits === 0 ? `${scaled}` : `${scaled / scale}.${`${scaled % scale}`.padStart(digits, "0")}`;
  const rounded = Number(text);
  return value < 0 ? -rounded || 0 : rounded;
}

/* ── Biomass from cover: tsdm.py ─────────────────────────────────────────── */

/**
 * CoverProxyTSDM in tsdm.py, production's UNCALIBRATED placeholder, so the
 * pipeline runs end to end before any field data exists. It inverts a
 * negative-exponential cover-yield curve, cover = 1 - exp(-k * TSDM), with k
 * set so that 50% cover reads as 800 kg DM/ha. Its numbers are illustrative.
 */
export class CoverProxyTSDM {
  readonly name = "cover-proxy (UNCALIBRATED placeholder)";
  readonly calibrated = false;
  readonly k: number;
  readonly maxCover: number;
  readonly maxTsdm: number;

  constructor(coverAt800 = 0.5, maxCover = 0.99, maxTsdm = 6000.0) {
    this.k = -Math.log(1.0 - coverAt800) / 800.0; // ln 2 / 800
    this.maxCover = maxCover;
    this.maxTsdm = maxTsdm;
  }

  /** predict(): total standing dry matter, kg DM/ha, from green plus dead
      cover. With cover held at 99% the curve tops out near 5,315 kg, so the
      6,000 kg cap is a backstop. */
  predict(fc: Cover): number {
    const cover = clip((fc.green + fc.dead) / 100.0, 0.0, this.maxCover);
    return Math.min(-Math.log1p(-cover) / this.k, this.maxTsdm);
  }
}

/** load_tsdm_model() with no trained model given: the cover proxy. */
export const TSDM_MODEL = new CoverProxyTSDM();

/** partition_green_dead() in tsdm.py: split TSDM by the green share of the
    vegetation cover, green = TSDM * PV / (PV + NPV). */
export function partitionGreenDead(tsdm: number, fc: Cover): { green: number; dead: number } {
  const vegetation = fc.green + fc.dead;
  const greenShare = vegetation > 0 ? fc.green / vegetation : 0;
  const green = tsdm * greenShare;
  return { green, dead: tsdm - green };
}

/* ── Map classes: config.py and render.py ────────────────────────────────── */

/** TSDM_CLASSES in config.py: twelve classes of kg DM/ha. Production pairs
    each with a colour; the miniature keeps the breaks and draws its own. */
export const TSDM_CLASSES: readonly (readonly [low: number, high: number])[] = [
  [0, 250],
  [250, 500],
  [500, 750],
  [750, 1000],
  [1000, 1250],
  [1250, 1500],
  [1500, 1750],
  [1750, 2000],
  [2000, 3000],
  [3000, 4000],
  [4000, 5000],
  [5000, Infinity],
];

/** classify() in render.py, for one value: the index of the class whose range
    holds it, low <= value < high, or null for no value. Production colours
    raster cells this way; the miniature colours each paddock's estimate. */
export function classify(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const i = TSDM_CLASSES.findIndex(([low, high]) => value >= low && value < high);
  return i < 0 ? null : i;
}

const thousands = (n: number): string => n.toLocaleString("en-AU");

/** legend() in render.py, in the site's words. Production writes "<=250",
    "250 - 500" and "> 5000"; 250 itself falls in the second class. */
export function legendLabel(classIndex: number): string {
  const [low, high] = TSDM_CLASSES[classIndex] ?? [0, 0];
  if (low === 0) return `under ${thousands(high)}`;
  if (high === Infinity) return `${thousands(low)} and over`;
  return `${thousands(low)} to ${thousands(high)}`;
}

/* ── One season, assembled as run.py and paddock_report() do ─────────────── */

/** run.py skips a pass when less than 5% of the area of interest is clear
    (--min-captured). It also skips hazy passes; the miniature has no haze. */
export const MIN_PASS_CAPTURED = 5.0;

export const MEASURES = [
  ["tsdm", "kg/ha"],
  ["tsdmgreen", "kg/ha"],
  ["tsdmdead", "kg/ha"],
  ["fcbare", "%"],
  ["fcgreen", "%"],
  ["fcdead", "%"],
] as const;
export type Measure = (typeof MEASURES)[number][0];

/** One paddock on one pass: the share of it seen, and each layer's value
    over what was seen (null when nothing was). */
export type DateStats = { captured: number } & Record<Measure, number | null>;

/** A miniature capture: the share of the paddock seen, and its cover split. */
export interface Capture {
  seen: number;
  cover: Cover | null;
}

/**
 * date_stats() in paddocks.py takes the share of a paddock's pixels that are
 * clear, and the median of each layer over them, after run.py has modelled
 * every pixel. A miniature capture is one split for the whole paddock, so the
 * layers come from that split through the same two model calls.
 */
export function dateStats(capture: Capture | undefined): DateStats {
  const captured = capture?.seen ?? 0;
  const fc = capture?.cover ?? null;
  if (fc === null) {
    return { captured, tsdm: null, tsdmgreen: null, tsdmdead: null, fcbare: null, fcgreen: null, fcdead: null };
  }
  const tsdm = TSDM_MODEL.predict(fc);
  const { green, dead } = partitionGreenDead(tsdm, fc);
  return { captured, tsdm, tsdmgreen: green, tsdmdead: dead, fcbare: fc.bare, fcgreen: fc.green, fcdead: fc.dead };
}

export interface MeasureStats {
  measure: Measure;
  unit: "kg/ha" | "%";
  dates: Iso[];
  /** the smoothed estimate, whole units */
  median: (number | null)[];
  medianError: (number | null)[];
  /** % of the paddock that pass saw, one decimal */
  captured: number[];
  /** that pass's own value, before smoothing */
  capturedMedian: (number | null)[];
  changeRate: (number | null)[];
  trend: (Trend | null)[];
  signalStrength: Signal[];
  /** feed on offer, kg: the estimate times the area (kg/ha measures only) */
  foo: (number | null)[] | null;
  /** added for the miniature: see Basis */
  basis: Basis[];
}

export interface PaddockStats {
  paddockId: string;
  paddockName: string;
  areaHa: number;
  stats: Record<Measure, MeasureStats>;
}

export interface ReportPaddock {
  id: string;
  name: string;
  /** unrounded, from the polygon */
  areaHa: number;
}

/**
 * paddock_report() in paddocks.py: for every paddock and every measure, the
 * smoothed estimate on each report date, worked out over all the dates up to
 * it, history before the window included. Production writes it as GeoJSON.
 */
export function paddockReport(
  paddocks: readonly ReportPaddock[],
  dates: readonly Iso[],
  perDate: readonly Record<string, DateStats>[],
  reportDates: readonly Iso[]
): PaddockStats[] {
  return paddocks.map((paddock) => {
    const series = perDate.map((stats) => stats[paddock.id] ?? dateStats(undefined));
    const captured = series.map((s) => s.captured);
    const stats = {} as Record<Measure, MeasureStats>;
    for (const [measure, unit] of MEASURES) {
      const values = series.map((s) => s[measure]);
      const entry: MeasureStats = {
        measure,
        unit,
        dates: [],
        median: [],
        medianError: [],
        captured: [],
        capturedMedian: [],
        changeRate: [],
        trend: [],
        signalStrength: [],
        foo: unit === "kg/ha" ? [] : null,
        basis: [],
      };
      dates.forEach((day, i) => {
        if (!reportDates.includes(day)) return;
        const sm = smooth(dates, captured, values, i);
        entry.dates.push(day);
        entry.median.push(round(sm.estimate));
        entry.medianError.push(round(sm.error));
        entry.captured.push(round(captured[i] ?? 0, 1) ?? 0);
        entry.capturedMedian.push(round(values[i] ?? null));
        entry.changeRate.push(round(sm.changeRate, 2));
        entry.trend.push(sm.trend);
        entry.signalStrength.push(sm.signal);
        entry.foo?.push(sm.estimate !== null ? round(sm.estimate * paddock.areaHa) : null);
        entry.basis.push(sm.basis);
      });
      stats[measure] = entry;
    }
    return { paddockId: paddock.id, paddockName: paddock.name, areaHa: round(paddock.areaHa, 1) ?? 0, stats };
  });
}

export interface SeasonPass {
  date: Iso;
  /** % of the whole station clear on this pass */
  stationCaptured: number;
  captures: Record<string, Capture>;
}

export interface SeasonReport {
  /** every pass used, history before the window included */
  dates: Iso[];
  /** the passes the map can show: used, and inside the window */
  mapDates: Iso[];
  paddocks: PaddockStats[];
}

/**
 * The part of run.py's main() that turns passes into a report: drop the
 * passes too cloudy to use, take each paddock's stats on the rest, and report
 * on the map dates, the used passes between start and end.
 */
export function runSeason(
  paddocks: readonly ReportPaddock[],
  passes: readonly SeasonPass[],
  start: Iso,
  end: Iso
): SeasonReport {
  const used = passes.filter((p) => !(p.stationCaptured < MIN_PASS_CAPTURED));
  const dates = used.map((p) => p.date);
  const perDate = used.map((p) => Object.fromEntries(paddocks.map((pdk) => [pdk.id, dateStats(p.captures[pdk.id])])));
  const mapDates = dates.filter((d) => start <= d && d <= end);
  return { dates, mapDates, paddocks: paddockReport(paddocks, dates, perDate, mapDates) };
}

/* ── The forage budget: tools/feed_budget.py ─────────────────────────────── */

/** One adult equivalent (AE) eats 8.5 kg of dry matter a day, one dry sheep
    equivalent (DSE) 1 kg: the units the outcomes are counted in. */
export const AE_KG_PER_DAY = 8.5;
export const DSE_KG_PER_DAY = 1.0;
export type CalculationType = "ae" | "dse";

/**
 * to_fixed() in feed_budget.py rebuilds JavaScript's Number.prototype.toFixed
 * in Python with exact decimals, because the budget rounds the JavaScript way
 * to the last digit: the exact binary value is rounded, and a tie goes away
 * from zero. In the browser the port is the original.
 */
export function toFixed(x: number, places: number): number {
  return Number(x.toFixed(places));
}

export interface Available {
  /** kg DM/ha left after wastage and unusable, plus growth */
  useful: number;
  /** kg DM/ha the stock can eat, down to the residual */
  avail: number;
  /** kg DM in the paddock */
  totalKg: number;
  /** the deductions, kg DM/ha: locals in production, returned for the worked lines */
  wastageKg: number;
  unusableKg: number;
  unpalatableKg: number;
}

/**
 * available() in feed_budget.py, shared by both budgets: useful pasture, then
 * what is available above the larger of the residual and the unpalatable
 * part. Percentages are 0 to 100; biomass, growth and residual are kg DM/ha.
 */
export function available(
  sizeHa: number,
  biomass: number,
  wastage: number,
  unusable: number,
  growth: number,
  minResidual: number,
  unpalatable3ps: number
): Available {
  const wastageKg = (biomass * wastage) / 100;
  const unusableKg = ((biomass - wastageKg) * unusable) / 100;
  const useful = biomass - wastageKg - unusableKg + growth;
  const unpalatableKg = ((biomass - wastageKg) * unpalatable3ps) / 100;
  let avail: number;
  if (minResidual > unpalatableKg) avail = useful - minResidual;
  else avail = useful - unpalatableKg;
  return { useful, avail, totalKg: avail * sizeHa, wastageKg, unusableKg, unpalatableKg };
}

/** The inputs both budgets share, with production's defaults. Growth is the
    total for the period, not a daily rate. */
export interface BudgetInputs {
  wastage?: number;
  unusable?: number;
  growth?: number;
  minResidual?: number;
  unpalatable3ps?: number;
  /** kg DM per head per day */
  feedDemand?: number;
}

export interface DaysRow {
  usefulPasture: number;
  totalAvailable: number;
  totalKg: number;
  stockDays: number;
  stockDensity: number;
  grazingDays: number;
  feedDemand: number;
  head: number;
}

/** days_row() in feed_budget.py, one row of the Days budget: how long a herd
    of `head` lasts on the paddock. */
export function daysRow(
  sizeHa: number,
  biomass: number,
  {
    wastage = 0.0,
    unusable = 0.0,
    growth = 0.0,
    minResidual = 1000.0,
    unpalatable3ps = 0.0,
    feedDemand = 8.5,
    head = 0,
  }: BudgetInputs & { head?: number } = {}
): DaysRow {
  const { useful, avail, totalKg } = available(sizeHa, biomass, wastage, unusable, growth, minResidual, unpalatable3ps);
  const hasFeed = avail > 0;
  const stockDays = hasFeed && feedDemand !== 0 ? totalKg / feedDemand : 0;
  const density = hasFeed && sizeHa !== 0 ? head / sizeHa : 0;
  // As production has it: growth is added a second time here, as kg/ha
  // onto a kg total. Kept, because the port follows production.
  const grazingDays = hasFeed && feedDemand !== 0 && head !== 0 ? (totalKg + growth) / (feedDemand * head) : 0;
  return {
    usefulPasture: toFixed(useful, 0),
    totalAvailable: toFixed(avail, 0),
    totalKg: toFixed(totalKg, 0),
    stockDays: toFixed(stockDays, 2),
    stockDensity: toFixed(density, 2),
    grazingDays: toFixed(grazingDays, 0),
    feedDemand,
    head,
  };
}

export interface DaysOutcomes {
  grazingDays: number;
  headPerHa: number;
  totalStockDays: number;
}

/** days_outcomes() in feed_budget.py, the Days budget's outcomes panel, from
    the rows ticked: grazing days add up over the stocked rows, and the stock
    days are counted in AE (or DSE). */
export function daysOutcomes(rows: readonly DaysRow[], calculationType: CalculationType = "ae"): DaysOutcomes | null {
  if (rows.length === 0) return null;
  const stocked = rows.filter((r) => r.head > 0);
  const kg = rows.reduce((total, r) => total + r.stockDays * r.feedDemand, 0);
  const perDay = calculationType === "ae" ? AE_KG_PER_DAY : DSE_KG_PER_DAY;
  const density = stocked.length > 0 ? stocked.reduce((total, r) => total + r.stockDensity, 0) / stocked.length : 0;
  return {
    grazingDays: toFixed(stocked.reduce((total, r) => total + r.grazingDays, 0), 0),
    headPerHa: toFixed(density, 0),
    totalStockDays: toFixed(kg / perDay, 0),
  };
}

export interface StockRow {
  usefulPasture: number;
  totalAvailable: number;
  totalKg: number;
  headAtResidual: number;
  headAtUtilisation: number;
  feedDemand: number;
}

/** stock_row() in feed_budget.py, one row of the Stock budget: the head the
    paddock carries for `grazingDays`, down to the residual and, separately,
    at the utilisation rate. */
export function stockRow(
  sizeHa: number,
  biomass: number,
  {
    wastage = 0.0,
    unusable = 0.0,
    growth = 0.0,
    minResidual = 1000.0,
    unpalatable3ps = 0.0,
    feedDemand = 8.5,
    utilisation = 30.0,
    grazingDays = 183,
  }: BudgetInputs & { utilisation?: number; grazingDays?: number } = {}
): StockRow {
  const { useful, avail, totalKg } = available(sizeHa, biomass, wastage, unusable, growth, minResidual, unpalatable3ps);
  const perHead = feedDemand * grazingDays;
  // Floored and clamped at 0. A zero divisor shows blank, which reads back as 0.
  const head = (kg: number): number => (perHead !== 0 ? Math.max(Math.floor(kg / perHead), 0) : 0);
  return {
    usefulPasture: toFixed(useful, 0),
    totalAvailable: toFixed(avail, 0),
    totalKg: toFixed(totalKg, 0),
    headAtResidual: head(avail * sizeHa),
    // Utilisation applies to useful pasture, ignoring the residual and 3Ps.
    headAtUtilisation: head(useful * ((utilisation || 0) / 100) * sizeHa),
    feedDemand,
  };
}

export interface StockOutcomes {
  atResidual: number;
  atUtilisation: number;
}

/** stock_outcomes() in feed_budget.py, the Stock budget's carrying capacity
    from the rows ticked, each row's head converted to AE (or DSE) by its
    feed demand. */
export function stockOutcomes(rows: readonly StockRow[], calculationType: CalculationType = "ae"): StockOutcomes | null {
  if (rows.length === 0) return null;
  const perDay = calculationType === "ae" ? AE_KG_PER_DAY : DSE_KG_PER_DAY;
  const units = (key: "headAtResidual" | "headAtUtilisation"): number =>
    rows.reduce((total, r) => (r.feedDemand > 0 && r[key] > 0 ? total + (r.feedDemand / perDay) * r[key] : total), 0);
  return { atResidual: toFixed(units("headAtResidual"), 0), atUtilisation: toFixed(units("headAtUtilisation"), 0) };
}
