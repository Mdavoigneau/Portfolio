/**
 * The invented station the miniature runs on. Everything is synthetic and
 * seeded, so it is the same on every visit: the station and its eighteen
 * paddocks, a dry season running into the first storms of the wet, the cloud
 * over each pass, and what each pass saw of each paddock.
 *
 * A Sentinel-2 pass comes every five days, alternating between two satellites,
 * from 15 Jun 2026. The map window runs from 9 Aug to 2 Dec 2026; the passes
 * before it are the history production reads in first (its lead-in), so the
 * first map date already has passes behind it. The day is fixed at 4 Dec 2026.
 */

import { dayNumber, type Capture, type Cover, type Iso, type SeasonPass } from "./logic";
import { inEllipse, inRing, ringArea, ringBounds, ringCentroid, type Ellipse, type Pt } from "./geometry";

export const STATION_NAME = "Larkspur Downs";
export const TODAY: Iso = "2026-12-04";
export const FIRST_PASS: Iso = "2026-06-15";
export const MAP_START: Iso = "2026-08-09";
export const MAP_END: Iso = "2026-12-02";
export const PASS_EVERY_DAYS = 5;

/** One map unit is 25 m, so a square unit is 625 m2, 0.0625 ha. */
const HA_PER_SQUARE_UNIT = (25 * 25) / 10_000;

/* ── The station: fence corners, then paddocks as rings of them ──────────── */

/** Fence corners in map units (x east, y south): five rows a to e of the main
    fence lines, plus boundary bends (n, r, w, s) and the corners of the small
    paddocks by the homestead (m). Paddocks that share a fence list the same
    corners, so the map has no slivers or overlaps. */
const V = {
  a0: [28, 44], a1: [166, 30], n1: [242, 22], a2: [316, 38], a3: [468, 26], n2: [540, 32], a4: [606, 50],
  b0: [20, 140], b1: [170, 132], b2: [322, 138], b3: [462, 128], b4: [622, 142], r1: [632, 190],
  c0: [24, 236], m1: [78, 233], c1: [164, 228], c2: [314, 234], c3: [470, 224], c4: [614, 240],
  w1: [16, 270], m3: [80, 268],
  d0: [30, 316], m2: [84, 313], d1: [168, 310], d2: [320, 314], d3: [464, 306], d4: [608, 320],
  e0: [44, 380], s1: [108, 386], e1: [172, 388], e2: [318, 382], s2: [392, 394], e3: [460, 390], e4: [596, 372],
} as const satisfies Record<string, Pt>;
type Corner = keyof typeof V;

/**
 * How each paddock's pasture runs through the season, as ground cover (the
 * satellite sees cover; biomass is modelled from it):
 *   cover0  total cover on 15 Jun, 0 to 1
 *   floor   what grazing and decay wear it down towards
 *   tau     how fast, in days
 *   green0  green share of the cover on 15 Jun, drying off over the season
 *   onset   the first storm rain over the paddock
 *   flush   the share of the bare ground new green growth covers once the
 *           storms take hold
 */
interface Pasture {
  cover0: number;
  floor: number;
  tau: number;
  green0: number;
  onset: Iso;
  flush: number;
}

interface PaddockSpec {
  id: string;
  name: string;
  ring: readonly Corner[];
  pasture: Pasture;
}

/* Storms reach the east first and the homestead paddocks in the south-west last. */
const SPECS: readonly PaddockSpec[] = [
  { id: "north-bore", name: "North Bore", ring: ["a0", "a1", "b1", "b0"],
    pasture: { cover0: 0.82, floor: 0.45, tau: 160, green0: 0.2, onset: "2026-11-07", flush: 0.6 } },
  { id: "breakaway", name: "Breakaway", ring: ["a1", "n1", "a2", "b2", "b1"],
    pasture: { cover0: 0.74, floor: 0.38, tau: 140, green0: 0.18, onset: "2026-11-07", flush: 0.55 } },
  { id: "top-paddock", name: "Top Paddock", ring: ["a2", "a3", "b3", "b2"],
    pasture: { cover0: 0.86, floor: 0.5, tau: 160, green0: 0.22, onset: "2026-11-02", flush: 0.65 } },
  { id: "east-bore", name: "East Bore", ring: ["a3", "n2", "a4", "b4", "b3"],
    pasture: { cover0: 0.8, floor: 0.44, tau: 140, green0: 0.2, onset: "2026-10-28", flush: 0.65 } },
  { id: "saddle", name: "Saddle", ring: ["b0", "b1", "c1", "m1", "c0"],
    pasture: { cover0: 0.7, floor: 0.34, tau: 120, green0: 0.18, onset: "2026-11-12", flush: 0.5 } },
  { id: "ironbark", name: "Ironbark", ring: ["b1", "b2", "c2", "c1"],
    pasture: { cover0: 0.88, floor: 0.52, tau: 150, green0: 0.22, onset: "2026-11-02", flush: 0.65 } },
  { id: "bullock", name: "Bullock", ring: ["b2", "b3", "c3", "c2"],
    pasture: { cover0: 0.84, floor: 0.3, tau: 95, green0: 0.2, onset: "2026-10-28", flush: 0.65 } },
  { id: "plover-flat", name: "Plover Flat", ring: ["b3", "b4", "r1", "c4", "c3"],
    pasture: { cover0: 0.93, floor: 0.6, tau: 150, green0: 0.28, onset: "2026-10-28", flush: 0.8 } },
  { id: "sandy-rise", name: "Sandy Rise", ring: ["c0", "m1", "m3", "w1"],
    pasture: { cover0: 0.64, floor: 0.36, tau: 110, green0: 0.25, onset: "2026-11-17", flush: 0.55 } },
  { id: "holding", name: "Holding", ring: ["w1", "m3", "m2", "d0"],
    pasture: { cover0: 0.55, floor: 0.25, tau: 90, green0: 0.2, onset: "2026-11-17", flush: 0.5 } },
  { id: "weaner", name: "Weaner", ring: ["m1", "c1", "d1", "m2", "m3"],
    pasture: { cover0: 0.94, floor: 0.68, tau: 220, green0: 0.24, onset: "2026-11-12", flush: 0.65 } },
  { id: "creek-flat", name: "Creek Flat", ring: ["c1", "c2", "d2", "d1"],
    pasture: { cover0: 0.92, floor: 0.55, tau: 130, green0: 0.3, onset: "2026-11-02", flush: 0.7 } },
  { id: "turkey-nest", name: "Turkey Nest", ring: ["c2", "c3", "d3", "d2"],
    pasture: { cover0: 0.82, floor: 0.36, tau: 110, green0: 0.2, onset: "2026-11-02", flush: 0.6 } },
  { id: "back-paddock", name: "Back Paddock", ring: ["c3", "c4", "d4", "d3"],
    pasture: { cover0: 0.78, floor: 0.42, tau: 150, green0: 0.18, onset: "2026-10-28", flush: 0.6 } },
  { id: "old-dairy", name: "Old Dairy", ring: ["d0", "m2", "s1", "e0"],
    pasture: { cover0: 0.7, floor: 0.38, tau: 120, green0: 0.24, onset: "2026-11-17", flush: 0.55 } },
  { id: "cooler", name: "Cooler", ring: ["m2", "d1", "e1", "s1"],
    pasture: { cover0: 0.6, floor: 0.12, tau: 70, green0: 0.18, onset: "2026-11-17", flush: 0.6 } },
  { id: "south-bore", name: "South Bore", ring: ["d1", "d2", "d3", "e3", "s2", "e2", "e1"],
    pasture: { cover0: 0.8, floor: 0.42, tau: 150, green0: 0.18, onset: "2026-11-12", flush: 0.55 } },
  { id: "soak", name: "Soak", ring: ["d3", "d4", "e4", "e3"],
    pasture: { cover0: 0.86, floor: 0.5, tau: 140, green0: 0.24, onset: "2026-11-02", flush: 0.65 } },
];

export interface Paddock {
  id: string;
  name: string;
  ring: readonly Pt[];
  /** from the polygon, unrounded, as production takes it from the geometry */
  areaHa: number;
  label: Pt;
  bounds: { x0: number; y0: number; x1: number; y1: number };
}

export const PADDOCKS: readonly Paddock[] = SPECS.map((s) => {
  const ring = s.ring.map((c) => V[c]);
  return {
    id: s.id,
    name: s.name,
    ring,
    areaHa: ringArea(ring) * HA_PER_SQUARE_UNIT,
    label: ringCentroid(ring),
    bounds: ringBounds(ring),
  };
});

export const MAP_VIEWBOX = { x: 6, y: 12, width: 636, height: 392 } as const;

/** The creek, drawn under the cloud; decoration only. */
export const CREEK_PATH = "M572 41 C560 84 540 122 520 160 S468 226 400 250 S262 268 222 300 S194 362 190 387";

/* ── The passes and their cloud ──────────────────────────────────────────── */

/** Cloud over each pass, by date. A pass not listed was clear. Two passes in
    the wet are all but overcast, and production would skip them. */
const CLOUDS: Record<Iso, readonly Ellipse[]> = {
  "2026-08-19": [{ cx: 566, cy: 64, rx: 88, ry: 42, rotate: -10 }],
  "2026-09-08": [{ cx: 66, cy: 150, rx: 84, ry: 58, rotate: 20 }],
  "2026-10-18": [
    { cx: 252, cy: 92, rx: 40, ry: 24, rotate: 0 },
    { cx: 418, cy: 204, rx: 36, ry: 22, rotate: 30 },
    { cx: 556, cy: 300, rx: 46, ry: 28, rotate: -20 },
  ],
  "2026-10-28": [{ cx: 196, cy: 168, rx: 250, ry: 118, rotate: -10 }],
  "2026-11-02": [{ cx: 528, cy: 150, rx: 150, ry: 128, rotate: 10 }],
  "2026-11-07": [{ cx: 326, cy: 186, rx: 336, ry: 162, rotate: 0 }],
  "2026-11-12": [{ cx: 320, cy: 208, rx: 420, ry: 270, rotate: 0 }],
  "2026-11-17": [{ cx: 190, cy: 210, rx: 230, ry: 232, rotate: 0 }],
  "2026-11-22": [{ cx: 296, cy: 196, rx: 368, ry: 212, rotate: 0 }],
  "2026-11-27": [{ cx: 520, cy: 200, rx: 172, ry: 232, rotate: 0 }],
  "2026-12-02": [{ cx: 578, cy: 76, rx: 70, ry: 48, rotate: 0 }],
};

export interface Pass extends SeasonPass {
  platform: string;
  clouds: readonly Ellipse[];
}

function isoAfter(date: Iso, days: number): Iso {
  return new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10);
}

/* ── Seeded noise ────────────────────────────────────────────────────────── */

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

const random = mulberry32(20261204);

/** A standard normal draw (Box-Muller). */
function gauss(): number {
  const u = 1 - random();
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const oneDecimal = (x: number): number => Math.round(x * 10) / 10;

/* ── What each pass saw ──────────────────────────────────────────────────── */

/** Sample points every 6 units (150 m) inside each paddock: the share of them
    under no cloud is the share of the paddock the pass saw. */
const SAMPLES: Record<string, Pt[]> = Object.fromEntries(
  PADDOCKS.map((p) => {
    const points: Pt[] = [];
    for (let x = Math.floor(p.bounds.x0 / 6) * 6 + 3; x < p.bounds.x1; x += 6) {
      for (let y = Math.floor(p.bounds.y0 / 6) * 6 + 3; y < p.bounds.y1; y += 6) {
        if (inRing([x, y], p.ring)) points.push([x, y]);
      }
    }
    return [p.id, points];
  })
);

/** The cover a clear pass would see, from the paddock's pasture path. */
function trueCover(p: Pasture, date: Iso): { cover: number; greenShare: number } {
  const t = dayNumber(date) - dayNumber(FIRST_PASS);
  const sinceRain = dayNumber(date) - dayNumber(p.onset);
  const dry = p.floor + (p.cover0 - p.floor) * Math.exp(-t / p.tau);
  const greenLeft = p.green0 * Math.exp(-t / 60);
  const growth = sinceRain > 0 ? p.flush * (1 - dry) * (1 - Math.exp(-sinceRain / 12)) : 0;
  const cover = dry + growth;
  return { cover, greenShare: (dry * greenLeft + growth) / cover };
}

/** A pass's view of one paddock: noisier the less of it was seen, because a
    corner of a paddock is a poorer sample of it than the whole. */
function observe(p: Pasture, date: Iso, seen: number): Cover {
  const truth = trueCover(p, date);
  const blur = 1 - seen / 100;
  const cover = Math.min(0.97, Math.max(0.03, truth.cover + gauss() * (0.012 + 0.05 * blur)));
  const share = Math.min(0.95, Math.max(0.01, truth.greenShare + gauss() * (0.015 + 0.04 * blur)));
  const green = oneDecimal(cover * share * 100);
  const dead = oneDecimal(cover * (1 - share) * 100);
  return { green, dead, bare: oneDecimal(100 - green - dead) };
}

function buildPasses(): Pass[] {
  const passes: Pass[] = [];
  const total = PADDOCKS.reduce((n, p) => n + (SAMPLES[p.id]?.length ?? 0), 0);
  for (let date = FIRST_PASS, i = 0; date <= MAP_END; date = isoAfter(date, PASS_EVERY_DAYS), i++) {
    const clouds = CLOUDS[date] ?? [];
    const captures: Record<string, Capture> = {};
    let clear = 0;
    SPECS.forEach((spec) => {
      const points = SAMPLES[spec.id] ?? [];
      const seenPoints = points.filter((pt) => !clouds.some((c) => inEllipse(pt, c))).length;
      clear += seenPoints;
      const seen = points.length > 0 ? (100 * seenPoints) / points.length : 0;
      captures[spec.id] = { seen, cover: seen > 0 ? observe(spec.pasture, date, seen) : null };
    });
    passes.push({
      date,
      platform: i % 2 === 0 ? "Sentinel-2C" : "Sentinel-2B",
      clouds,
      stationCaptured: (100 * clear) / total,
      captures,
    });
  }
  return passes;
}

/** Every pass from the first, history included. */
export const PASSES: readonly Pass[] = buildPasses();
