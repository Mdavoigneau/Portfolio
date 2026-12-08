/** Plane geometry for the station map: paddock rings and cloud ellipses, in
    map units (one unit is 25 m on the ground). */

export type Pt = readonly [x: number, y: number];

/** Shoelace area of a ring, in square map units. */
export function ringArea(ring: readonly Pt[]): number {
  let twice = 0;
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length] ?? ring[0] ?? [0, 0];
    twice += x1 * y2 - x2 * y1;
  });
  return Math.abs(twice) / 2;
}

/** Area-weighted centroid of a ring: where a paddock's label sits. */
export function ringCentroid(ring: readonly Pt[]): Pt {
  let twice = 0;
  let cx = 0;
  let cy = 0;
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length] ?? ring[0] ?? [0, 0];
    const cross = x1 * y2 - x2 * y1;
    twice += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  });
  return [cx / (3 * twice), cy / (3 * twice)];
}

/** Even-odd test: is the point inside the ring? */
export function inRing([x, y]: Pt, ring: readonly Pt[]): boolean {
  let inside = false;
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length] ?? ring[0] ?? [0, 0];
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
  });
  return inside;
}

export function ringBounds(ring: readonly Pt[]): { x0: number; y0: number; x1: number; y1: number } {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** An SVG path for a ring. */
export function ringPath(ring: readonly Pt[]): string {
  return `${ring.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(" ")} Z`;
}

/** A cloud as the map draws it: an ellipse, turned by `rotate` degrees. */
export interface Ellipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotate: number;
}

export function inEllipse([x, y]: Pt, e: Ellipse): boolean {
  const t = (e.rotate * Math.PI) / 180;
  const dx = x - e.cx;
  const dy = y - e.cy;
  const u = (dx * Math.cos(t) + dy * Math.sin(t)) / e.rx;
  const v = (-dx * Math.sin(t) + dy * Math.cos(t)) / e.ry;
  return u * u + v * v <= 1;
}
