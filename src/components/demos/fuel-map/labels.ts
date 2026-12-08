/* Where the words go on the map. The price labels go first, in rank order, then the town names,
   the driver's town and the destination ahead of the rest. Each takes the first place that keeps
   it clear of the pins, the marks and everything already placed, or failing that the place that
   overlaps least. Pure geometry in the drawing's units, no React. */

type At = readonly [number, number];

/** Beside the dot, centred above or below it, or above or below it running off to one side. */
export type Side = "right" | "left" | "above" | "below" | "above-right" | "above-left" | "below-right" | "below-left";
export type MainSide = "right" | "left" | "above" | "below";

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Where a label goes: the side of its dot, and how far from the dot it starts, in CSS px. */
export interface Place {
  side: Side;
  gap: number;
}

/** How far a label running off to one side reaches back past its dot, in CSS px. */
const TUCK = 4;

/** A w by h px label's box in the drawing's units, at px units to the CSS px. */
export function boxAt([x, y]: At, { side, gap }: Place, w: number, h: number, px: number): Box {
  const g = gap * px;
  const t = TUCK * px;
  const W = w * px;
  const H = h * px;
  const beside = { y0: y - H / 2, y1: y + H / 2 };
  const up = { y0: y - g - H, y1: y - g };
  const down = { y0: y + g, y1: y + g + H };
  switch (side) {
    case "right":
      return { x0: x + g, x1: x + g + W, ...beside };
    case "left":
      return { x0: x - g - W, x1: x - g, ...beside };
    case "above":
      return { x0: x - W / 2, x1: x + W / 2, ...up };
    case "below":
      return { x0: x - W / 2, x1: x + W / 2, ...down };
    case "above-right":
      return { x0: x - t, x1: x - t + W, ...up };
    case "above-left":
      return { x0: x + t - W, x1: x + t, ...up };
    case "below-right":
      return { x0: x - t, x1: x - t + W, ...down };
    case "below-left":
      return { x0: x + t - W, x1: x + t, ...down };
  }
}

/** The CSS transform that moves a label whose corner sits on its dot into its place. */
export function shift({ side, gap }: Place): string {
  const back = `calc(-100% - ${gap}px)`; // its whole width or height back, and the gap
  const tucked = `calc(-100% + ${TUCK}px)`;
  switch (side) {
    case "right":
      return `translate(${gap}px, -50%)`;
    case "left":
      return `translate(${back}, -50%)`;
    case "above":
      return `translate(-50%, ${back})`;
    case "below":
      return `translate(-50%, ${gap}px)`;
    case "above-right":
      return `translate(-${TUCK}px, ${back})`;
    case "above-left":
      return `translate(${tucked}, ${back})`;
    case "below-right":
      return `translate(-${TUCK}px, ${gap}px)`;
    case "below-left":
      return `translate(${tucked}, ${gap}px)`;
  }
}

/** A square of side 2r around a point, r in the drawing's units. */
export const around = ([x, y]: At, r: number): Box => ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** How much of a box hangs off a w by h canvas. */
const offCanvas = (b: Box, w: number, h: number) => (b.x1 - b.x0) * (b.y1 - b.y0) - overlap(b, { x0: 0, y0: 0, x1: w, y1: h });

/** Every place in order of preference: the preferred side, its opposite, the other two, then the
    four corners, near before far. */
export function placesFor(prefer: MainSide, gaps: readonly number[]): Place[] {
  const rest: Record<MainSide, Side[]> = {
    right: ["left", "above", "below"],
    left: ["right", "above", "below"],
    above: ["below", "right", "left"],
    below: ["above", "right", "left"],
  };
  const corners: Side[] =
    prefer === "left" ? ["above-left", "below-left", "above-right", "below-right"] : ["above-right", "below-right", "above-left", "below-left"];
  const order = [prefer, ...rest[prefer], ...corners];
  return gaps.flatMap((gap) => order.map((side) => ({ side, gap })));
}

/** The first clear place, else the one that overlaps least; hanging off the canvas counts triple. */
export function pick(
  at: At,
  places: readonly Place[],
  size: { w: number; h: number },
  px: number,
  taken: readonly Box[],
  canvas: { w: number; h: number }
): { place: Place; box: Box; cost: number } {
  let best: { place: Place; box: Box; cost: number } | null = null;
  for (const place of places) {
    const box = boxAt(at, place, size.w, size.h, px);
    const cost = taken.reduce((c, t) => c + overlap(box, t), 0) + 3 * offCanvas(box, canvas.w, canvas.h);
    if (!best || cost < best.cost) best = { place, box, cost };
    if (cost === 0) break;
  }
  const first = places[0] ?? { side: "right", gap: 0 };
  return best ?? { place: first, box: boxAt(at, first, size.w, size.h, px), cost: 0 };
}

export interface LabelInput {
  /** the drawing's units to the CSS px, at the map's width on screen */
  px: number;
  canvas: { w: number; h: number };
  pins: readonly At[];
  /** the pins that show their price, in rank order; the top three carry a rank badge too */
  priced: readonly { id: string; at: At; badge: boolean }[];
  /** each town's name, longest first: a shorter form is tried when the long one will not fit clear */
  towns: readonly { id: string; at: At; texts: readonly string[]; prefer: MainSide; you: boolean; destination: boolean }[];
  me: At | null;
  flag: At | null;
}

export interface LabelPlan {
  price: Map<string, "right" | "left">;
  town: Map<string, Place & { text: string }>;
}

/* The labels' sizes in CSS px, as the map draws them. */
const PRICE = { w: 40, wBadge: 58, h: 16, gap: 11 };
const TOWN = { perChar: 5.7, h: 11, gaps: [5, 10], youGaps: [12, 17] };
/** A pin's mark, with its ring or dashed outline, and the driver's dot with its halo, in CSS px. */
const PIN_R = 7;
const ME_R = 10;

export function planLabels({ px, canvas, pins, priced, towns, me, flag }: LabelInput): LabelPlan {
  const taken: Box[] = [...pins.map((at) => around(at, PIN_R * px)), ...towns.map((t) => around(t.at, 3.5))];
  if (me) taken.push(around(me, ME_R * px));
  if (flag) taken.push({ x0: flag[0] - 2 * px, x1: flag[0] + 13 * px, y0: flag[1] - 15 * px, y1: flag[1] });

  const price = new Map<string, "right" | "left">();
  for (const p of priced) {
    const size = { w: p.badge ? PRICE.wBadge : PRICE.w, h: PRICE.h };
    const places: Place[] = [
      { side: "right", gap: PRICE.gap },
      { side: "left", gap: PRICE.gap },
    ];
    const { place, box } = pick(p.at, places, size, px, taken, canvas);
    price.set(p.id, place.side === "left" ? "left" : "right");
    taken.push(box);
  }

  const town = new Map<string, Place & { text: string }>();
  const order = [...towns].sort((a, b) => Number(b.you) - Number(a.you) || Number(b.destination) - Number(a.destination));
  for (const t of order) {
    let best: (ReturnType<typeof pick> & { text: string }) | null = null;
    for (const text of t.texts) {
      const size = { w: text.length * TOWN.perChar, h: TOWN.h };
      const got = pick(t.at, placesFor(t.prefer, t.you ? TOWN.youGaps : TOWN.gaps), size, px, taken, canvas);
      if (!best || got.cost < best.cost) best = { ...got, text };
      if (got.cost === 0) break;
    }
    if (!best) continue;
    town.set(t.id, { ...best.place, text: best.text });
    taken.push(best.box);
  }
  return { price, town };
}
