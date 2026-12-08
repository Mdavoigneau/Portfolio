/* The sale consignments of Jan to May 2026, each drawn from the day it left
   the feedlot to the day it was killed, with the window laid over them. The
   rows the selection would put in the file are highlighted, and the ones the
   date basis moves between files are named. Hand-drawn SVG; the converter
   itself has no chart, only the counts in its log. */

import * as React from "react";
import { cn } from "@/lib/cn";
import { BASIS_TITLE, addDays, daysBetween, longDate, plural, type Basis, type IsoDate, type Movement, type Window } from "./logic";
import { RELATION_WORD, inFile, relation, saleLines, shortDate, type Relation, type SaleLine } from "./view";
import { AMBER_FILL, SectionLabel } from "./controls";

const PLOT_START: IsoDate = "2026-01-01";
const PLOT_END: IsoDate = "2026-05-31";
const MONTHS: ReadonlyArray<[IsoDate, string]> = [
  ["2026-01-01", "Jan"], ["2026-02-01", "Feb"], ["2026-03-01", "Mar"], ["2026-04-01", "Apr"], ["2026-05-01", "May"],
];

const W = 700;
const LEFT = 22; // the in-file markers sit in this gutter
const RIGHT = 10;
const TOP = 30;
const ROW_H = 13;
const DOT_R = 2.6;
const DAYS = daysBetween(PLOT_START, PLOT_END) + 1;
const K = (W - LEFT - RIGHT) / DAYS;

/** the left edge of a day, clamped to the plot */
function x(d: IsoDate): number {
  const n = Math.min(DAYS, Math.max(0, daysBetween(PLOT_START, d)));
  return LEFT + n * K;
}
/** the middle of a day, where a dot goes */
const cx = (d: IsoDate) => x(d) + K / 2;

const TONE = {
  file: { stroke: "stroke-brand", fill: "fill-brand", text: "fill-brand-700" },
  near: { stroke: "stroke-ink-2", fill: "fill-ink-2", text: "fill-ink-2" },
  far: { stroke: "stroke-ink-3", fill: "fill-ink-3", text: "fill-ink-3" },
} as const;

const RELATION_NOTE: Record<Relation, string> = {
  both: "moved and killed inside the window",
  borrowed: "borrowed: killed inside the window, moved before it",
  lent: "lent: moved inside the window, killed after it",
  unkilled: "moved inside the window, and the kill sheet never arrived",
  outside: "outside the window",
};

export default function Timeline({
  movements,
  window: w,
  basis,
  today,
  allocatedThrough,
}: {
  movements: readonly Movement[];
  window: Window | null;
  basis: Basis;
  today: IsoDate;
  allocatedThrough: IsoDate;
}) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const lines = React.useMemo(() => saleLines(movements), [movements]);
  const rowsBottom = TOP + lines.length * ROW_H;
  const H = rowsBottom + 36;

  const placed = lines.map((line) => {
    const rel: Relation = w ? relation(line.sample, w) : "outside";
    const inside = w ? inFile(line, w, basis) : false;
    return { line, rel, inside };
  });
  const inView = w !== null && w.end >= PLOT_START && w.start <= PLOT_END;
  const fileRows = placed.reduce((n, p) => n + (p.inside ? p.line.rows : 0), 0);
  const pendingFrom = addDays(allocatedThrough, 1);

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <SectionLabel className="mb-1.5">Sale consignments, moved to killed</SectionLabel>
        <span className="mb-1.5 font-mono text-[10px] text-ink-3">
          {w ? `${plural(fileRows, "sale row")} in this file, on ${BASIS_TITLE[basis].toLowerCase()}` : "no valid window"}
        </span>
      </div>
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full min-w-[38rem]"
          role="img"
          aria-labelledby={`${uid}-t ${uid}-d`}
        >
          <title id={`${uid}-t`}>Sale consignments from Jan to May 2026, each from move date to kill date</title>
          <desc id={`${uid}-d`}>
            {w
              ? `The window runs ${longDate(w.start)} to ${longDate(w.end)}. On ${BASIS_TITLE[basis].toLowerCase()}, ` +
                `${plural(fileRows, "sale row")} ${fileRows === 1 ? "is" : "are"} in the file. ` +
                placed
                  .filter((p) => p.rel !== "outside")
                  .map((p) => `Advice ${p.line.advice}, ${p.line.head} head, ${RELATION_NOTE[p.rel]}, ${p.inside ? "in" : "not in"} this file.`)
                  .join(" ")
              : "No window is selected."}
          </desc>
          <defs>
            <pattern id={`${uid}-hatch`} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="4" className="stroke-series-2" strokeWidth="1.6" />
            </pattern>
          </defs>

          {/* rows in the file: the highlighter */}
          {placed.map((p, i) =>
            p.inside ? (
              <rect key={`hl-${p.line.key}`} x={LEFT - 2} y={TOP + i * ROW_H + 0.5} width={W - LEFT - RIGHT + 4} height={ROW_H - 1} rx="2" className="fill-mint" />
            ) : null
          )}

          {/* the window */}
          {w && inView ? <WindowBand w={w} top={16} bottom={rowsBottom} /> : null}

          {/* months */}
          {MONTHS.map(([start, label], i) => {
            const next = MONTHS[i + 1]?.[0] ?? addDays(PLOT_END, 1);
            return (
              <g key={start}>
                {i > 0 ? <line x1={x(start)} x2={x(start)} y1={16} y2={rowsBottom} className="stroke-line-strong" strokeWidth="1" /> : null}
                <text x={(x(start) + x(next)) / 2} y={11} textAnchor="middle" className="fill-ink-3 font-mono" fontSize="10">
                  {label}
                </text>
              </g>
            );
          })}

          {/* today */}
          <line x1={cx(today)} x2={cx(today)} y1={16} y2={rowsBottom + 14} className="stroke-ink-3" strokeWidth="1" strokeDasharray="2 2" />

          {/* the consignments */}
          {placed.map((p, i) => (
            <Consignment key={p.line.key} line={p.line} rel={p.rel} inside={p.inside} y={TOP + i * ROW_H + ROW_H / 2} />
          ))}

          {/* what the month-end allocation has reached */}
          <g>
            <rect x={x(PLOT_START)} y={rowsBottom + 8} width={x(pendingFrom) - x(PLOT_START)} height="6" rx="1.5" className="fill-line-strong" />
            <rect x={x(pendingFrom)} y={rowsBottom + 8} width={x(addDays(today, 1)) - x(pendingFrom)} height="6" rx="1.5" fill={`url(#${uid}-hatch)`} />
            <text x={(x(PLOT_START) + x(pendingFrom)) / 2} y={rowsBottom + 26} textAnchor="middle" className="fill-ink-3" fontSize="10">
              allocated through {shortDate(allocatedThrough)}
            </text>
            <text x={(x(pendingFrom) + x(addDays(today, 1))) / 2} y={rowsBottom + 26} textAnchor="middle" className={AMBER_FILL} fontSize="10">
              not allocated yet
            </text>
            <text x={cx(today) + 4} y={rowsBottom + 26} className="fill-ink-3" fontSize="10">
              today
            </text>
          </g>
        </svg>
      </div>
      {w && !inView ? (
        <p className="mt-1.5 text-[11.5px] text-ink-3">
          The window, {longDate(w.start)} to {longDate(w.end)}, is outside the chart: the invented database starts in January 2026.
        </p>
      ) : null}
      <Legend uid={uid} />
    </div>
  );
}

function WindowBand({ w, top, bottom }: { w: Window; top: number; bottom: number }) {
  const x0 = x(w.start);
  const x1 = x(addDays(w.end, 1));
  const clipped = w.start < PLOT_START;
  const label = clipped ? `window from ${longDate(w.start)}` : "window";
  const wide = x1 - x0 > 46;
  return (
    <g>
      <rect x={x0} y={top} width={Math.max(1, x1 - x0)} height={bottom - top} className="fill-brand-tint stroke-brand-line" fillOpacity="0.75" strokeWidth="1" />
      <text
        x={wide ? (x0 + x1) / 2 : x1 + 3}
        y={top + 9}
        textAnchor={wide ? "middle" : "start"}
        className="fill-brand-700 font-mono"
        fontSize="9.5"
      >
        {label}
      </text>
    </g>
  );
}

function Consignment({ line, rel, inside, y }: { line: SaleLine; rel: Relation; inside: boolean; y: number }) {
  const tone = inside ? TONE.file : rel === "outside" ? TONE.far : TONE.near;
  const mx = cx(line.moveDate);
  const kx = line.killDate ? cx(line.killDate) : null;
  const end = kx ?? mx + 16;
  const word = RELATION_WORD[rel];
  const title =
    `Advice ${line.advice}, ${line.head} head: moved ${longDate(line.moveDate)}, ` +
    (line.killDate ? `killed ${longDate(line.killDate)}` : "never killed") +
    `. ${RELATION_NOTE[rel]}; ${inside ? "in" : "not in"} this file.`;
  return (
    <g opacity={rel === "outside" && !inside ? 0.55 : 1}>
      <title>{title}</title>
      {/* the marker column: filled in the file, hollow when the window touches it but the file leaves it out */}
      {inside ? (
        <rect x={7} y={y - 3.5} width="7" height="7" rx="1" className="fill-brand" />
      ) : rel !== "outside" ? (
        <rect x={7.5} y={y - 3} width="6" height="6" rx="1" className="fill-surface stroke-ink-2" strokeWidth="1" />
      ) : null}
      {kx !== null ? (
        <line x1={mx} x2={kx} y1={y} y2={y} className={tone.stroke} strokeWidth="1.4" />
      ) : (
        <line x1={mx + DOT_R} x2={end} y1={y} y2={y} className={tone.stroke} strokeWidth="1.2" strokeDasharray="2 2" />
      )}
      <circle cx={mx} cy={y} r={DOT_R} className={cn("fill-surface", tone.stroke)} strokeWidth="1.3" />
      {kx !== null ? <circle cx={kx} cy={y} r={DOT_R} className={tone.fill} /> : null}
      <text x={Math.max(mx, end) + 6} y={y + 3.3} className={cn("font-mono", tone.text)} fontSize="9.5">
        {line.advice}
        <tspan className="fill-ink-3"> · {line.head} hd</tspan>
        {word ? (
          <tspan dx="6" fontWeight="600">
            {word}
          </tspan>
        ) : null}
      </text>
    </g>
  );
}

function Legend({ uid }: { uid: string }) {
  const item = "inline-flex items-center gap-1.5";
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-3">
      <li className={item}>
        <svg width="26" height="8" aria-hidden className="overflow-visible">
          <line x1="4" x2="22" y1="4" y2="4" className="stroke-ink-2" strokeWidth="1.4" />
          <circle cx="4" cy="4" r="2.6" className="fill-surface stroke-ink-2" strokeWidth="1.3" />
          <circle cx="22" cy="4" r="2.6" className="fill-ink-2" />
        </svg>
        moved, then killed
      </li>
      <li className={item}>
        <svg width="8" height="8" aria-hidden>
          <rect x="0.5" y="0.5" width="7" height="7" rx="1" className="fill-brand" />
        </svg>
        in this file
      </li>
      <li className={item}>
        <svg width="8" height="8" aria-hidden>
          <rect x="1" y="1" width="6" height="6" rx="1" className="fill-surface stroke-ink-2" strokeWidth="1" />
        </svg>
        touched by the window, not in this file
      </li>
      <li>
        <span className="font-semibold text-ink-2">borrowed</span>: killed in the window, moved before it
      </li>
      <li>
        <span className="font-semibold text-ink-2">lent</span>: moved in the window, killed after it
      </li>
      <li className={item}>
        <svg width="14" height="6" aria-hidden>
          <rect x="0" y="0" width="14" height="6" rx="1.5" fill={`url(#${uid}-hatch)`} />
        </svg>
        allocation pending
      </li>
    </ul>
  );
}
