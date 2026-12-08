/* The resolved window, always visible so nobody has to infer what a preset
   means, and the bridge between the two date bases for that window: the
   extractor's borrowed and lent counts, arranged as one equation. */

import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { bridge, describe, fmt0, reachesOpenMonth, type Basis, type IsoDate, type Movement, type RowsHead, type Window } from "./logic";
import { AMBER_TEXT, Pill, SectionLabel, TABLE, TD, TDR, TH, THR } from "./controls";

export default function WindowPanel({
  window: w,
  error,
  basis,
  today,
  movements,
}: {
  window: Window | null;
  error: string | null;
  basis: Basis;
  today: IsoDate;
  movements: readonly Movement[];
}) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <SectionLabel>The window</SectionLabel>
        {w ? (
          <>
            <p className="tnum font-mono text-[12.5px] font-medium text-ink">{describe(w)}</p>
            {w.subtitle ? <p className="mt-0.5 text-[11.5px] text-ink-3">{w.subtitle}</p> : null}
            {reachesOpenMonth(w, today) ? (
              <p className={cn("mt-1.5 flex gap-1.5 text-[11.5px] leading-snug", AMBER_TEXT)}>
                <TriangleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
                <span>
                  This range reaches into the current month, which the database has normally not finished allocating.
                  The conversion will most likely stop and say so: that is the check working, not a fault.
                </span>
              </p>
            ) : null}
          </>
        ) : (
          <>
            <p className="font-mono text-[12.5px] font-medium text-neg">That range is not valid.</p>
            <p className="mt-0.5 text-[11.5px] text-ink-3">{error}</p>
          </>
        )}
      </div>
      {w ? <Bridge w={w} basis={basis} movements={movements} /> : null}
    </div>
  );
}

function Bridge({ w, basis, movements }: { w: Window; basis: Basis; movements: readonly Movement[] }) {
  const b = bridge(movements, w);
  const row = (op: string, label: ReactNode, v: RowsHead, opts: { file?: Basis; total?: boolean; muted?: boolean } = {}) => (
    <tr className={cn("border-t", opts.total ? "border-ink/60" : "border-line", opts.file === basis && "bg-brand-tint/60")}>
      <td className={cn(TD, "w-5 pr-0 text-center font-mono text-ink-3")} aria-hidden>
        {op}
      </td>
      <td className={cn(TD, opts.muted ? "text-ink-3" : "text-ink")}>
        {label}
        {opts.file === basis ? (
          <Pill tone="brand" className="ml-1.5 align-[1px]">
            this file
          </Pill>
        ) : null}
      </td>
      <td className={cn(TDR, "font-mono", opts.muted && "text-ink-3")}>{fmt0(v.rows)}</td>
      <td className={cn(TDR, "font-mono", opts.muted && "text-ink-3")}>{fmt0(v.head)}</td>
    </tr>
  );
  return (
    <div>
      <SectionLabel>Kill dates against move dates, sale rows</SectionLabel>
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className={TABLE}>
          <caption className="sr-only">
            The move-dates file, less the rows moved in the window and killed after it, plus the rows killed in it and
            moved before it, equals the kill-dates file.
          </caption>
          <thead>
            <tr>
              <th className={cn(TH, "w-5 pr-0")}>
                <span className="sr-only">Operation</span>
              </th>
              <th className={TH}>For this window</th>
              <th className={THR}>Rows</th>
              <th className={THR}>Head</th>
            </tr>
          </thead>
          <tbody>
            {row("", "Move-dates file", b.moveFile, { file: "move" })}
            {row(
              "−",
              <>
                <span className="font-semibold">lent</span>: moved in, killed after
              </>,
              b.killedAfter
            )}
            {row(
              "+",
              <>
                <span className="font-semibold">borrowed</span>: killed in, moved before
              </>,
              b.movedBefore
            )}
            {row("=", "Kill-dates file", b.killFile, { file: "kill", total: true })}
            {row("", "On neither: moved in, never killed", b.unkilled, { muted: true })}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-ink-3">
        Sales only. Deads and transfers have no kill date, so both bases pick them by move date; they feed the checks
        and stay out of the CSV.
      </p>
    </div>
  );
}
