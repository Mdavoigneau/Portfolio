/* The selected paddock on the chosen date: the estimate and its green and dead
   split, then the trend, how the estimate was made and why the signal is what
   it is, then its season. */

import * as React from "react";
import { cn } from "@/lib/cn";
import { fmtDate, fmtHa, fmtInt, fmtPct } from "./format";
import { methodText, SIGNAL_RULE, signalReason, trendText } from "./explain";
import type { PaddockView } from "./season";
import { AMBER_TEXT, REVEAL, SIGNAL_WORD, SignalPill, TrendWord } from "./controls";
import SeasonChart from "./SeasonChart";

function SplitBar({ green, dead }: { green: number; dead: number }) {
  const total = green + dead;
  const share = total > 0 ? (green / total) * 100 : 0;
  return (
    <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-sunken" aria-hidden>
      <div className="bg-pos motion-safe:transition-[width] motion-safe:duration-300" style={{ width: `${share}%` }} />
      <div className="flex-1 bg-[var(--color-series-2)]" />
    </div>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-2 py-1.5">
      <dt className="pt-px font-mono text-[10px] uppercase tracking-wider text-ink-3">{term}</dt>
      <dd className="m-0 text-xs leading-relaxed text-ink-2">{children}</dd>
    </div>
  );
}

export default function PaddockPanel({
  view,
  index,
  onIndex,
}: {
  view: PaddockView;
  /** the map date's position, for the chart's cursor */
  index: number;
  onIndex: (i: number) => void;
}) {
  const { tsdm, green, dead, cover } = view;
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg border border-line bg-elevated px-3.5 py-3">
        <div className="flex items-baseline justify-between gap-2">
          <div className="font-serif text-[15px] leading-tight text-ink">{view.paddock.name}</div>
          <div className="tnum font-mono text-[10.5px] text-ink-3">{fmtHa(view.areaHa)} ha</div>
        </div>
        <p role="status" className="sr-only">
          {view.paddock.name} on {fmtDate(view.date)}: {tsdm === null ? "no estimate" : `${fmtInt(tsdm)} kg DM/ha`},
          signal {SIGNAL_WORD[view.signal].toLowerCase()}
          {view.trend ? `, ${view.trend.toLowerCase()}` : ""}.
        </p>
        <div key={`${view.paddock.id}-${view.date}`} className={cn("mt-1.5", REVEAL)}>
          {tsdm === null ? (
            <div className="text-sm text-ink-2">No estimate on this date.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline gap-x-1.5">
                <span className="tnum font-mono text-[1.6rem] font-semibold leading-none text-ink">{fmtInt(tsdm)}</span>
                <span className="text-xs text-ink-2">kg DM/ha</span>
                {view.error !== null ? (
                  <span className="tnum font-mono text-[11px] text-ink-3">± {fmtInt(view.error)}</span>
                ) : null}
              </div>
              {green !== null && dead !== null ? (
                <>
                  <SplitBar green={green} dead={dead} />
                  <div className="tnum mt-1 flex justify-between font-mono text-[10.5px]">
                    <span className="text-pos">green {fmtInt(green)}</span>
                    <span className={AMBER_TEXT}>dead {fmtInt(dead)}</span>
                  </div>
                </>
              ) : null}
              <div className="mt-2 text-[11px] leading-snug text-ink-3">
                Feed on offer {view.foo === null ? "unknown" : `${fmtInt(view.foo)} kg DM`}. Ground cover, smoothed
                the same way: {cover.green ?? 0}% green, {cover.dead ?? 0}% dead, {cover.bare ?? 0}% bare. This pass
                saw {fmtPct(view.captured)} of the paddock.
              </div>
            </>
          )}
        </div>
      </div>

      <dl className="m-0 divide-y divide-line">
        <Row term="Trend">
          <TrendWord trend={view.trend} className="font-medium" />
          {view.trend !== null ? `, ${trendText(view)}` : ` ${trendText(view)}`}
        </Row>
        <Row term="Estimate">{methodText(view)}</Row>
        <Row term="Signal">
          <SignalPill signal={view.signal} /> <span className="ml-0.5">{signalReason(view)}</span>
          <span className="mt-1 block text-[11px] leading-snug text-ink-3">{SIGNAL_RULE}</span>
        </Row>
      </dl>

      <div>
        <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-ink-3">Its season</div>
        <SeasonChart paddockId={view.paddock.id} index={index} onIndex={onIndex} />
      </div>
    </div>
  );
}
