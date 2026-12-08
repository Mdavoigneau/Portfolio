/* How the app loads, behind a toggle: the queries App.OnStart runs together at the start, the paid history
   that waits for the Paid tab (scr_Paid OnVisible), and the figures measured on the production traces,
   drawn by hand as before and after bars. */

import * as React from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { longDate, nfDirTag, paidSince, type PaymentsState } from "./logic";
import { FOCUS_RING, Pill, REVEAL, SectionLabel } from "./controls";

/** Measured with Power Apps Monitor on the production app, before and after the paid history moved out
    of the start. These are the published figures, not the miniature's. */
const MEASURED = [
  { label: "Start", before: 3.45, after: 0.8, show: ["3.45 s", "about 0.8 s"] },
  { label: "Requests", before: 70, after: 14, show: ["70", "14"] },
  { label: "Payload", before: 18.9, after: 5, show: ["18.9 MB", "5 MB"] },
] as const;

function Bar({ word, value, frac, fill }: { word: string; value: string; frac: number; fill: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-9 shrink-0 text-[10.5px] text-ink-3">{word}</span>
      <svg width="100%" height={8} className="min-w-0 flex-1" aria-hidden>
        <rect width={`${(frac * 100).toFixed(1)}%`} height={8} rx={2} fill={fill} />
      </svg>
      <span className="tnum w-[5.5rem] shrink-0 text-right font-mono text-[10.5px] text-ink">{value}</span>
    </div>
  );
}

function Query({ what, filter, count }: { what: string; filter: string; count: string }) {
  return (
    <li className="grid gap-x-3 gap-y-0.5 sm:grid-cols-[8.5rem_minmax(0,1fr)_max-content]">
      <span className="text-[11.5px] text-ink">{what}</span>
      <code className="min-w-0 break-words font-mono text-[10.5px] text-ink-2">{filter}</code>
      <span className="font-mono text-[10.5px] text-ink-3">{count}</span>
    </li>
  );
}

export default function LoadModel({ state, paidCount }: { state: PaymentsState; paidCount: number }) {
  const id = React.useId();
  const [open, setOpen] = React.useState(false);
  const sites = state.config.sites.length;
  const perSite = `${sites} queries, one per site`;

  return (
    <div className="rounded-lg border border-line bg-surface">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex w-full items-center gap-1.5 rounded-lg px-3.5 py-2.5 text-left text-[13px] font-medium text-ink hover:bg-sunken",
          FOCUS_RING
        )}
      >
        <ChevronRight
          className={cn("size-3.5 shrink-0 text-ink-3 motion-safe:transition-transform", open && "rotate-90")}
          aria-hidden
        />
        How the app loads, and why Paid waits
      </button>

      {open ? (
        <div id={id} className={cn("flex flex-col gap-3 border-t border-line px-3.5 py-3", REVEAL)}>
          <div>
            <SectionLabel>At the start, all at once inside one Concurrent</SectionLabel>
            <ul className="flex flex-col gap-2">
              <Query what="Approved invoices" filter={`Filter(Documents_n, Payment.Value = "Approved")`} count={perSite} />
              <Query
                what="Direct requests"
                filter={`Filter(Documents_n, Payment.Value = "Pending Approval", StartsWith('Approval Comment', "${nfDirTag}"))`}
                count={perSite}
              />
              <Query what="Settings" filter="managers, overdue ignores, paid months" count="1 query" />
            </ul>
          </div>

          <div>
            <SectionLabel>The first time Paid opens</SectionLabel>
            <ul className="flex flex-col gap-2">
              <Query
                what="Paid history"
                filter={`Filter(Documents_n, Payment.Value = "Paid", Modified >= ${longDate(paidSince(state.config))})`}
                count={perSite}
              />
            </ul>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-2">
              {state.paidLoaded ? (
                <>
                  <Pill tone="pos">loaded</Pill>
                  {paidCount} paid invoices in memory. Mark paid, or a write from the Explorer, sets it to load again.
                </>
              ) : (
                <>
                  <Pill tone="outline">not loaded</Pill>
                  It loads when Paid next opens.
                </>
              )}
            </div>
          </div>

          <div>
            <SectionLabel>Measured in production, on Power Apps Monitor traces</SectionLabel>
            <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-2.5">
              {MEASURED.map((m) => (
                <React.Fragment key={m.label}>
                  <dt className="pt-0.5 text-[11.5px] text-ink-2">{m.label}</dt>
                  <dd className="flex min-w-0 flex-col gap-1">
                    <Bar word="before" value={m.show[0]} frac={1} fill="var(--color-series-3)" />
                    <Bar word="after" value={m.show[1]} frac={m.after / m.before} fill="var(--color-series-1)" />
                  </dd>
                </React.Fragment>
              ))}
            </dl>
            <p className="mt-2 text-[11.5px] leading-relaxed text-ink-2">
              As the app grew to every site, I traced its start. The number of sites was not the cost: their
              requests ran in parallel. One query, head office&rsquo;s paid history, was 94% of the start, so I made
              the paid history wait for the Paid tab. Here the same plan runs on {sites} invented libraries in
              memory, so there is nothing to time.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
