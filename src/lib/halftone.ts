/**
 * The site's dot screen: a 45 degree halftone in one ink (the brand teal), drawn on a canvas.
 * Shared by the halftone under the rail (Halftone.astro) and the band behind the headline
 * numbers on the home page, so both are the same print.
 */

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Soft diagonal folds that drift with t. Returns 0..1. */
export const fold = (x: number, y: number, t: number) =>
  0.5 + 0.5 * Math.sin(6 * (x * 0.72 + y * 0.6) + 1.6 * Math.sin(3 * y - 1.6 * x + t) + t * 0.6);

/** Under the rail: nothing at the top, pooling toward the bottom-left corner. */
export const railField = (x: number, y: number, t: number) => {
  const a = smooth(0, 1, y * 1.18 - x * 0.42 - 0.03);
  return a === 0 ? 0 : a * (0.28 + 0.72 * fold(x, y, t));
};

/** Behind the numbers: empty at the top left, gathering toward the bottom right. The folds keep one size at any width. */
export const bandField = (x: number, y: number, w: number, h: number) => {
  const a = smooth(0, 1, y * 1.3 + x * 0.45 - 0.42);
  return a === 0 ? 0 : a * (0.3 + 0.7 * fold((x * w) / 380, (y * h) / 380, 0));
};

/** Paints the dots of `field` (coverage 0..1 at a point given as fractions of w and h) over a w × h box. */
export function drawDots(g: CanvasRenderingContext2D, w: number, h: number, cell: number, ink: string, field: (x: number, y: number) => number) {
  const sx = cell * Math.SQRT2;
  const sy = cell / Math.SQRT2;
  g.clearRect(0, 0, w, h);
  g.fillStyle = ink;
  g.beginPath();
  for (let j = 0, y = 0; y < h + sy; y = ++j * sy) {
    for (let x = ((j & 1) * sx) / 2; x < w + sx; x += sx) {
      const v = field(x / w, y / h);
      if (v < 0.012) continue;
      const r = 0.72 * cell * Math.sqrt(v); // r = 0.707 x cell is full coverage on this lattice
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, Math.PI * 2);
    }
  }
  g.fill();
}
