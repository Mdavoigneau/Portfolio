/* The miniature's charts, hand-drawn. Production draws the email's mini
   charts as table cells (Outlook's Word engine drops SVG) and the combined
   chart as a PNG with Pillow (charts.py); here they are spans and SVG, built
   from the same numbers and laid out by the same rules. */

import { cn } from "@/lib/cn";
import type { Board, Spark, Tier } from "./logic";

/** template.py, TIER_COLOURS: each grade's line, its swatch and its tag text. High is the masthead's gold. */
export const TIER_STROKE: Record<Tier, string> = {
  High: "stroke-series-2",
  Mid: "stroke-ink",
  Low: "stroke-series-3",
  "": "stroke-ink",
};
const TIER_FILL: Record<Tier, string> = {
  High: "fill-series-2",
  Mid: "fill-ink",
  Low: "fill-series-3",
  "": "fill-ink",
};
export const TIER_SWATCH: Record<Tier, string> = {
  High: "bg-series-2",
  Mid: "bg-ink",
  Low: "bg-series-3",
  "": "bg-ink",
};

/** template.py, _spark, drawn: grey bars and a gold one for the latest price, bottom-aligned in a 20px row. */
export function SparkBars({ spark, label }: { spark: Spark; label: string }) {
  const last = spark.heights.length - 1;
  return (
    <span role="img" aria-label={label} className="inline-flex h-5 items-end" style={{ gap: spark.gap }}>
      {spark.heights.map((h, i) => (
        <span key={i} className={i === last ? "bg-series-2" : "bg-ink-3/40"} style={{ width: spark.bar, height: h }} />
      ))}
    </span>
  );
}

/** A small line of a quote's two-week trend, with a dot on the latest price. */
export function Sparkline({
  values,
  label,
  width = 84,
  height = 22,
  className,
}: {
  values: readonly number[];
  label: string;
  width?: number;
  height?: number;
  className?: string;
}) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = 2.5;
  const x = (i: number) => pad + (i * (width - 2 * pad)) / (values.length - 1);
  const y = (v: number) => (hi === lo ? height / 2 : pad + ((hi - v) / (hi - lo)) * (height - 2 * pad));
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = values[values.length - 1] ?? lo;
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`} width={width} height={height} className={cn("shrink-0 overflow-visible", className)}>
      <path d={d} fill="none" className="stroke-ink-2" strokeWidth={1.25} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(last)} r={2.25} className="fill-series-2" />
    </svg>
  );
}

const CHART_W = 576;
const CHART_H = 132;

/**
 * charts.py, draw: every quote on a graded board as one line chart over the
 * board's days. Three faint rules mark the top, middle and bottom of the
 * range, which is padded by a tenth; each line starts with a small round
 * and ends with a dot for today. There is no text in it: the rows above are
 * the legend, and the dates sit under it. None under three days.
 */
export function CombinedChart({ board, alt }: { board: Board; alt: string }) {
  const days = board.days;
  if (days.length < 3) return null;
  const at = new Map(days.map((d, i) => [d, i]));
  const series = board.quotes.map((q) => ({
    tier: q.tier,
    points: q.history.flatMap(([d, v]) => {
      const i = at.get(d);
      return i === undefined ? [] : [[i, v] as const];
    }),
  }));
  const values = series.flatMap((s) => s.points.map(([, v]) => v));
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.01 || 1;
  lo -= pad;
  hi += pad;
  const [left, right, top, bottom] = [4, 10, 8, 8];
  const x = (i: number) => left + (i * (CHART_W - left - right)) / (days.length - 1);
  const y = (v: number) => top + ((hi - v) / (hi - lo)) * (CHART_H - top - bottom);

  return (
    <svg role="img" aria-label={alt} viewBox={`0 0 ${CHART_W} ${CHART_H}`} className="block h-auto w-full">
      {[0, 0.5, 1].map((f) => {
        const rule = top + f * (CHART_H - top - bottom);
        return <line key={f} x1={left} x2={CHART_W - right} y1={rule} y2={rule} className="stroke-line" strokeWidth={1} />;
      })}
      {series.map((s, k) => {
        const xy = s.points.map(([i, v]) => [x(i), y(v)] as const);
        const first = xy[0];
        const last = xy[xy.length - 1];
        if (!first || !last) return null;
        return (
          <g key={k}>
            {xy.length > 1 ? (
              <path
                d={xy.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ")}
                fill="none"
                className={TIER_STROKE[s.tier]}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null}
            <circle cx={first[0]} cy={first[1]} r={1} className={TIER_FILL[s.tier]} />
            <circle cx={last[0]} cy={last[1]} r={3.5} className={TIER_FILL[s.tier]} />
          </g>
        );
      })}
    </svg>
  );
}

export type Origin = "stored" | "source" | "revised";

export interface HistoryPoint {
  readonly date: string;
  readonly value: number;
  readonly origin: Origin;
}

/**
 * One quote's held history after history.merge: hollow dots are days only
 * the stored history had, filled dots came from the source this morning, and
 * a ringed dot is a day the source restated. The shaded band is the
 * two-week trend the email charts.
 */
export function HistoryChart({ points, trendStart, label }: { points: readonly HistoryPoint[]; trendStart: string; label: string }) {
  if (points.length < 2) return null;
  const W = 560;
  const H = 120;
  const [left, right, top, bottom] = [6, 8, 8, 8];
  const values = points.map((p) => p.value);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.01 || 1;
  lo -= pad;
  hi += pad;
  const x = (i: number) => left + (i * (W - left - right)) / (points.length - 1);
  const y = (v: number) => top + ((hi - v) / (hi - lo)) * (H - top - bottom);
  const trendFrom = points.findIndex((p) => p.date >= trendStart);
  const band = trendFrom < 0 ? null : Math.max(left, x(trendFrom) - (W - left - right) / (points.length - 1) / 2);

  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
      {band !== null ? <rect x={band} y={2} width={W - right + 4 - band} height={H - 4} rx={4} className="fill-brand-tint" /> : null}
      {[0, 0.5, 1].map((f) => {
        const rule = top + f * (H - top - bottom);
        return <line key={f} x1={left} x2={W - right} y1={rule} y2={rule} className="stroke-line" strokeWidth={1} />;
      })}
      <path
        d={points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ")}
        fill="none"
        className="stroke-ink-3"
        strokeWidth={1.25}
        strokeLinejoin="round"
      />
      {points.map((p, i) => (
        <g key={p.date}>
          {p.origin === "revised" ? <circle cx={x(i)} cy={y(p.value)} r={6} fill="none" className="stroke-brand" strokeWidth={1.25} /> : null}
          <circle
            cx={x(i)}
            cy={y(p.value)}
            r={p.origin === "stored" ? 2.5 : 3}
            strokeWidth={1.25}
            className={p.origin === "stored" ? "fill-surface stroke-ink-3" : "fill-brand stroke-brand"}
          />
        </g>
      ))}
    </svg>
  );
}
