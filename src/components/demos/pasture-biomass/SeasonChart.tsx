/* One paddock's season, hand-drawn SVG: the smoothed estimate on every map
   date, each pass's own reading marked by how much of the paddock it saw, and
   behind the cursor the 15 and 45 days smooth() looks back over. Click the
   chart to move to the nearest pass. */

import * as React from "react";
import { MAP_END, MAP_START } from "./data";
import { dayNumber, LONG_DAYS, MIN_CAPTURED, SHORT_DAYS } from "./logic";
import { fmtDate, fmtInt, fmtMonth } from "./format";
import { MAP_DATES, SEASON, WINDOW } from "./season";
import { useWidth } from "./controls";

const H = 156;
const M = { left: 38, right: 8, top: 16, bottom: 18 };
const DAY0 = dayNumber(MAP_START) - 3;
const DAY1 = dayNumber(MAP_END) + 3;

/** Tick step and top of the y axis, for a season peaking at `max`. */
function yAxis(max: number): { top: number; step: number } {
  const step = max <= 1600 ? 500 : 1000;
  return { top: Math.max(1000, Math.ceil((max * 1.06) / step) * step), step };
}

export default function SeasonChart({
  paddockId,
  index,
  onIndex,
}: {
  paddockId: string;
  index: number;
  onIndex: (i: number) => void;
}) {
  const [box, measured] = useWidth<HTMLDivElement>();
  const width = measured > 0 ? measured : 320;
  const report = SEASON.paddocks.find((p) => p.paddockId === paddockId);
  const stats = report?.stats.tsdm;

  const chart = React.useMemo(() => {
    if (!stats) return null;
    const perDay = (width - M.left - M.right) / (DAY1 - DAY0);
    const x = (date: string) => M.left + (dayNumber(date) - DAY0) * perDay;
    const values = [...stats.median, ...stats.capturedMedian].filter((v): v is number => v !== null);
    const { top, step } = yAxis(Math.max(...values));
    const y = (v: number) => M.top + (1 - v / top) * (H - M.top - M.bottom);
    const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
    const points = stats.dates.map((date, i) => ({ date, i, est: stats.median[i] ?? null }));
    const line = (from: number, to: number) =>
      points
        .filter((p) => p.i >= from && p.i <= to && p.est !== null)
        .map((p, k) => `${k === 0 ? "M" : "L"}${x(p.date).toFixed(1)} ${y(p.est ?? 0).toFixed(1)}`)
        .join(" ");
    const months = WINDOW.flatMap((w, slot) => {
      const prev = WINDOW[slot - 1];
      return prev && fmtMonth(prev.pass.date) !== fmtMonth(w.pass.date)
        ? [{ month: fmtMonth(w.pass.date), x: x(`${w.pass.date.slice(0, 8)}01`) }]
        : [];
    });
    return { x, y, perDay, ticks, line, months };
  }, [stats, width]);

  if (!stats || !chart || !report) return null;
  const { x, y, perDay, ticks, line, months } = chart;
  const date = MAP_DATES[index] ?? MAP_END;
  const cx = x(date);
  const est = stats.median[index] ?? null;
  /** where a window reaching `days` back from the cursor starts */
  const back = (days: number) => Math.max(M.left, cx - days * perDay);
  const plotBottom = H - M.bottom;
  const hidden = stats.captured.filter((c) => c === 0).length + WINDOW.filter((w) => w.index === null).length;

  function jump(e: React.PointerEvent<SVGSVGElement>) {
    const left = e.currentTarget.getBoundingClientRect().left;
    const px = e.clientX - left;
    let best = index;
    let bestGap = Infinity;
    MAP_DATES.forEach((d, i) => {
      const gap = Math.abs(x(d) - px);
      if (gap < bestGap) {
        best = i;
        bestGap = gap;
      }
    });
    onIndex(best);
  }

  return (
    <div>
      <div ref={box} className="w-full">
        <svg
          width={width}
          height={H}
          className="block max-w-full cursor-crosshair touch-pan-y select-none"
          role="img"
          aria-label={`${report.paddockName} over the season: the estimate is ${fmtInt(stats.median[0] ?? 0)} kg DM/ha on ${fmtDate(MAP_START)} and ${fmtInt(stats.median.at(-1) ?? 0)} on ${fmtDate(MAP_END)}, and ${hidden} passes saw none of it. The cursor is on ${fmtDate(date)}.`}
          onPointerDown={jump}
        >
          {/* the windows smooth() reads, ending at the cursor */}
          <rect x={back(LONG_DAYS)} y={M.top} width={Math.max(0, cx - back(LONG_DAYS))} height={plotBottom - M.top} fill="var(--color-brand-tint)" opacity={0.55} />
          <rect x={back(SHORT_DAYS)} y={M.top} width={Math.max(0, cx - back(SHORT_DAYS))} height={plotBottom - M.top} fill="var(--color-brand-tint)" />
          <text x={back(LONG_DAYS) + 3} y={M.top - 4} className="fill-[var(--color-brand-700)] font-mono text-[9px]">
            {cx - back(LONG_DAYS) > 46 ? `${LONG_DAYS} days` : ""}
          </text>

          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeDasharray={t === 0 ? undefined : "2 4"} />
              <text x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="tnum fill-[var(--color-ink-3)] font-mono text-[9.5px]">
                {fmtInt(t)}
              </text>
            </g>
          ))}
          {months.map((m) => (
            <text key={m.month} x={m.x} y={H - 5} textAnchor="middle" className="fill-[var(--color-ink-3)] font-mono text-[9.5px]">
              {m.month}
            </text>
          ))}

          {/* the season ahead of the cursor, faint; the season so far, solid */}
          <path d={line(index, stats.dates.length - 1)} fill="none" stroke="var(--color-series-1)" strokeWidth={1.5} strokeDasharray="3 3" opacity={0.4} />
          <path d={line(0, index)} fill="none" stroke="var(--color-series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

          {/* each pass's own reading */}
          {stats.dates.map((d, i) => {
            const seen = stats.captured[i] ?? 0;
            const obs = stats.capturedMedian[i] ?? null;
            const faint = i > index ? 0.35 : 1;
            if (seen === 0 || obs === null) return <Cross key={d} x={x(d)} y={plotBottom - 5} opacity={faint} />;
            return (
              <circle
                key={d}
                cx={x(d)}
                cy={y(obs)}
                r={2.6}
                fill={seen >= MIN_CAPTURED ? "var(--color-series-2)" : "var(--color-surface)"}
                stroke="var(--color-series-2)"
                strokeWidth={1.3}
                opacity={faint}
              />
            );
          })}
          {WINDOW.filter((w) => w.index === null).map((w) => (
            <Cross key={w.pass.date} x={x(w.pass.date)} y={plotBottom - 5} opacity={w.pass.date > date ? 0.35 : 1} />
          ))}

          <line x1={cx} x2={cx} y1={M.top - 2} y2={plotBottom} stroke="var(--color-ink)" strokeWidth={1} opacity={0.55} />
          {est !== null ? (
            <circle cx={cx} cy={y(est)} r={4} fill="var(--color-surface)" stroke="var(--color-series-1)" strokeWidth={2} />
          ) : null}
        </svg>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-ink-3" aria-hidden>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 rounded bg-[var(--color-series-1)]" /> estimate
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block size-1.5 rounded-full bg-[var(--color-series-2)]" /> a pass that counts
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block size-1.5 rounded-full border border-[var(--color-series-2)]" /> under {MIN_CAPTURED}% seen
        </span>
        <span>× all cloud</span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-3 bg-brand-tint" /> last {SHORT_DAYS} and {LONG_DAYS} days
        </span>
      </div>
    </div>
  );
}

function Cross({ x, y, opacity }: { x: number; y: number; opacity: number }) {
  const r = 2.6;
  return (
    <g stroke="var(--color-ink-3)" strokeWidth={1.3} strokeLinecap="round" opacity={opacity}>
      <line x1={x - r} y1={y - r} x2={x + r} y2={y + r} />
      <line x1={x - r} y1={y + r} x2={x + r} y2={y - r} />
    </g>
  );
}
