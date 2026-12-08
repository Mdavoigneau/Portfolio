/* The date control: every pass in the window as a bar as tall as the share of
   the station it saw clear. The bars are the slider's track, so a stop sits
   exactly on its pass. Drag or click it, use the arrow keys, or step. Passes
   production skipped are drawn hollow, and the slider steps over them. */

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { MIN_PASS_CAPTURED, type Signal } from "./logic";
import { fmtDate, fmtMonth, fmtPct } from "./format";
import { LAST_INDEX, MAP_DATES, PASS_BY_DATE, WINDOW } from "./season";
import { FOCUS_RING, SIGNAL_WORD, SignalPill } from "./controls";

const SLOTS = WINDOW.length;
const SIGNALS: readonly Signal[] = ["good", "low", "poor", "none"];

/** The used pass nearest a slot of the track; a skipped slot gives way to its neighbours. */
function nearestStop(slot: number, fallback: number): number {
  for (let d = 0; d < SLOTS; d++) {
    for (const s of [slot - d, slot + d]) {
      const stop = WINDOW[s]?.index;
      if (stop !== undefined && stop !== null) return stop;
    }
  }
  return fallback;
}

/** Where each month's label goes: the first pass of the month. */
const MONTH_TICKS = WINDOW.flatMap((w, slot) => {
  const month = fmtMonth(w.pass.date);
  const prev = WINDOW[slot - 1];
  return prev === undefined || fmtMonth(prev.pass.date) !== month ? [{ slot, month }] : [];
});

function PassTrack({
  index,
  onIndex,
  valueText,
}: {
  index: number;
  onIndex: (i: number) => void;
  valueText: string;
}) {
  const track = React.useRef<HTMLDivElement>(null);
  const dragging = React.useRef(false);

  function fromPointer(clientX: number) {
    const el = track.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const slot = Math.min(SLOTS - 1, Math.max(0, Math.floor(((clientX - box.left) / box.width) * SLOTS)));
    onIndex(nearestStop(slot, index));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 };
    let next: number;
    if (e.key === "Home") next = 0;
    else if (e.key === "End") next = LAST_INDEX;
    else if (e.key in step) next = Math.min(LAST_INDEX, Math.max(0, index + (step[e.key] ?? 0)));
    else return;
    e.preventDefault();
    onIndex(next);
  }

  return (
    <div className="min-w-0 flex-1">
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Satellite pass"
        aria-valuemin={1}
        aria-valuemax={MAP_DATES.length}
        aria-valuenow={index + 1}
        aria-valuetext={valueText}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          fromPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (dragging.current) fromPointer(e.clientX);
        }}
        onPointerUp={(e) => {
          dragging.current = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
        className={cn("flex h-10 cursor-pointer touch-pan-y select-none items-end rounded-md", FOCUS_RING)}
      >
        {WINDOW.map((w) => {
          const skipped = w.index === null;
          const current = w.index === index;
          const height = skipped ? 6 : 7 + (w.pass.stationCaptured / 100) * 29;
          return (
            <div key={w.pass.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end px-[1.5px]">
              <div
                className={cn(
                  "w-full max-w-3.5 rounded-[3px] motion-safe:transition-colors",
                  skipped
                    ? "border border-dashed border-ink-3/60 bg-surface"
                    : current
                      ? "bg-brand"
                      : "bg-line-strong hover:bg-ink-3/50"
                )}
                style={{ height }}
              />
            </div>
          );
        })}
      </div>
      <div className="relative mt-1 h-3.5 font-mono text-[9.5px] text-ink-3" aria-hidden>
        {MONTH_TICKS.map((t) => (
          <span
            key={t.month}
            className={cn("absolute top-0", t.slot > SLOTS - 3 ? "-translate-x-full" : "")}
            style={{ left: `${((t.slot + (t.slot > SLOTS - 3 ? 1 : 0)) / SLOTS) * 100}%` }}
          >
            {t.month}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function Scrubber({
  index,
  onIndex,
  signals,
}: {
  index: number;
  onIndex: (i: number) => void;
  /** how many paddocks have each signal on this date */
  signals: Record<Signal, number>;
}) {
  const date = MAP_DATES[index] ?? "";
  const pass = PASS_BY_DATE.get(date);
  const slot = WINDOW.findIndex((w) => w.index === index);
  const skippedNear = WINDOW.slice(Math.max(0, slot - 1), slot + 2).filter((w) => w.index === null);
  const counts = SIGNALS.filter((s) => signals[s] > 0).map((s) => `${signals[s]} ${s}`);
  const valueText = `${fmtDate(date)}, ${pass ? fmtPct(pass.stationCaptured) : ""} of the station clear. Signal: ${counts.join(", ")}.`;

  return (
    <div className="rounded-lg border border-line bg-surface px-3.5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <div className="text-[13px] font-semibold text-ink">
          {fmtDate(date)}
          <span className="ml-2 font-mono text-[10.5px] font-normal text-ink-3">
            {pass?.platform} · pass {index + 1} of {MAP_DATES.length}
          </span>
        </div>
        <div className="tnum font-mono text-[11px] text-ink-2">
          {pass ? fmtPct(pass.stationCaptured) : ""} of the station clear
        </div>
      </div>

      <div className="mt-2 flex items-start gap-1.5">
        <Button
          variant="outline"
          className="mt-1.5 size-8 rounded-full p-0"
          aria-label="Previous pass"
          disabled={index === 0}
          onClick={() => onIndex(index - 1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <PassTrack index={index} onIndex={onIndex} valueText={valueText} />
        <Button
          variant="outline"
          className="mt-1.5 size-8 rounded-full p-0"
          aria-label="Next pass"
          disabled={index === LAST_INDEX}
          onClick={() => onIndex(index + 1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 font-mono text-[10px] uppercase tracking-wider text-ink-3">Signal</span>
          {SIGNALS.map((s) => (
            <SignalPill key={s} signal={s}>
              <span className="tnum">{signals[s]}</span> {SIGNAL_WORD[s].toLowerCase()}
            </SignalPill>
          ))}
        </div>
        <p className="font-mono text-[10px] leading-snug text-ink-3">
          {skippedNear.length > 0
            ? `Skipped beside this one: ${skippedNear
                .map((w) => `${fmtDate(w.pass.date)}, ${fmtPct(w.pass.stationCaptured)} clear`)
                .join("; ")}. Under ${MIN_PASS_CAPTURED}%, production drops the pass.`
            : `Bar height: share of the station clear. Hollow: under ${MIN_PASS_CAPTURED}% clear, so skipped.`}
        </p>
      </div>
    </div>
  );
}
