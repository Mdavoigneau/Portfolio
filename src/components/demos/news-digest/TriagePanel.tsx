/* Triage: one cheap call over every headline in the window and the first
   200 characters of its excerpt. The answer is precomputed (data.ts,
   TRIAGE_KEEP); what the pipeline does with it, and without it, is
   production's triage(). */

import * as React from "react";
import { cn } from "@/lib/cn";
import { KEPT_WHEN_UNSURE, TRIAGE_KEEP } from "./data";
import type { Item, TriageResult } from "./logic";
import type { Settings } from "./morning";
import { factor } from "./Controls";
import { CodeBlock, MoreButton, NOTE, Pill, ROW, Segmented, TABLE, TABLE_WRAP, TD, TH, count, plural } from "./ui";

type Filter = "kept" | "dropped" | "all";
const FIRST = 14;

export default function TriagePanel({ inWindow, triage, settings }: { inWindow: readonly Item[]; triage: TriageResult | null; settings: Settings }) {
  const [filter, setFilter] = React.useState<Filter>("kept");
  const [open, setOpen] = React.useState(false);
  const listId = React.useId();

  if (triage === null) {
    return (
      <p className={NOTE}>
        Nothing reached triage: with no stories in the last 24 hours the run stops before any model call, and sends the
        quiet-day email.
      </p>
    );
  }

  const index = new Map(inWindow.map((it, i) => [it.id, i]));
  const kept = new Set(triage.candidates.map((it) => it.id));
  const order = new Map(triage.candidates.map((it, i) => [it.id, i + 1]));
  const keptRows = triage.call === "ok" ? triage.candidates : inWindow.filter((it) => kept.has(it.id));
  const droppedRows = inWindow.filter((it) => !kept.has(it.id));
  const rows = filter === "kept" ? keptRows : filter === "dropped" ? droppedRows : inWindow;
  const shown = open ? rows : rows.slice(0, FIRST);
  const limit = `round(${settings.maxItems} × ${factor(settings.triageFactor)}) = ${triage.n}`;

  const answer =
    triage.call === "ok" || triage.call === "empty"
      ? `{"keep": [${triage.keep.join(", ")}]}`
      : triage.call === "failed"
        ? "TimeoutError: the triage call timed out"
        : null;
  // Production logs nothing when it skips the call.
  const log =
    triage.call === "ok"
      ? `triaged ${inWindow.length} → ${triage.candidates.length} candidates`
      : triage.call === "empty"
        ? "triage returned nothing usable; keeping all"
        : triage.call === "failed"
          ? `triage fail: the triage call timed out; keeping all ${inWindow.length}`
          : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium text-ink">
          {triage.call === "skipped" ? "No call: " : "One call over "}
          {plural(inWindow.length, "headline")}
          {triage.call === "skipped" ? " fit within " : ", keeping up to "}
          <span className="font-mono text-[13px]">{limit}</span>
        </div>
        {triage.call === "ok" ? (
          <Pill tone="done">answered</Pill>
        ) : triage.call === "skipped" ? (
          <Pill tone="draft">no call needed</Pill>
        ) : triage.call === "empty" ? (
          <Pill tone="blocked">nothing usable, kept all</Pill>
        ) : (
          <Pill tone="blocked">failed open, kept all</Pill>
        )}
      </div>
      <p className={NOTE}>
        The call reads each story as its source, headline and the first 200 characters of its excerpt, about 55 tokens a
        story, and is told to keep a story when it is unsure: a wrong keep costs one summary, a wrong drop loses the
        story. It over-selects on purpose, because the rank call makes the final cut once it can read real summaries. If
        the call fails, or answers with nothing usable, every story goes on.
      </p>

      {answer === null || log === null ? (
        <p className={NOTE}>
          No call and no log line: triage hands all {plural(inWindow.length, "story", "stories")} on to be summarised.
        </p>
      ) : (
        <div className="grid gap-2 @lg:grid-cols-2">
          <CodeBlock label={triage.call === "failed" ? "The call" : "Precomputed answer"}>{answer}</CodeBlock>
          <CodeBlock label="Log line">{log}</CodeBlock>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-medium text-ink">The window, as the call numbers it</div>
        <Segmented
          label="Which stories to show"
          value={filter}
          onChange={(f) => {
            setFilter(f);
            setOpen(false);
          }}
          options={[
            { id: "kept", label: `Kept ${count(keptRows.length)}` },
            { id: "dropped", label: `Dropped ${count(droppedRows.length)}` },
            { id: "all", label: `All ${count(inWindow.length)}` },
          ]}
        />
      </div>

      {rows.length ? (
        <div className={TABLE_WRAP}>
          <table className={TABLE} id={listId}>
            <caption className="sr-only">Stories in the window and the triage verdict on each</caption>
            <thead>
              <tr>
                <th scope="col" className={TH}>Id</th>
                <th scope="col" className={TH}>What the call reads</th>
                <th scope="col" className={TH}>Verdict</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((it) => {
                const isKept = kept.has(it.id);
                const wanted = TRIAGE_KEEP.indexOf(it.id) + 1;
                const note = isKept ? KEPT_WHEN_UNSURE[it.id] : undefined;
                return (
                  <tr key={it.id} className={ROW}>
                    <td className={cn(TD, "tnum font-mono text-ink-3")}>[{index.get(it.id)}]</td>
                    <td className={cn(TD, "min-w-[17rem]")}>
                      <div className="font-medium text-ink">{it.title}</div>
                      <div className="mt-0.5 text-[10.5px] text-ink-3">
                        {it.source} · {it.feed.kind}
                      </div>
                      <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-ink-2">{it.excerpt.slice(0, 200)}</div>
                      {note ? (
                        <div className="mt-1 text-[11px] leading-snug text-brand-700">
                          <span className="font-medium">Kept when unsure.</span> {note}
                        </div>
                      ) : null}
                    </td>
                    <td className={cn(TD, "min-w-[8.5rem]")}>
                      {isKept ? (
                        <>
                          <Pill tone="done">kept</Pill>
                          <div className="mt-1 text-[10.5px] leading-snug text-ink-3">
                            {triage.call === "ok"
                              ? `#${order.get(it.id)} of ${triage.candidates.length}, most promising first`
                              : triage.call === "skipped"
                                ? "no call, so kept"
                                : "the call failed, so kept"}
                          </div>
                        </>
                      ) : (
                        <>
                          <Pill tone="draft">dropped</Pill>
                          <div className="mt-1 text-[10.5px] leading-snug text-ink-3">
                            {wanted ? `kept from a limit of ${wanted}` : "not chosen at any limit"}
                          </div>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-line-strong px-4 py-3 text-xs text-ink-3">
          Nothing dropped: every story in the window goes on to be summarised.
        </p>
      )}
      {rows.length > FIRST ? (
        <div>
          <MoreButton open={open} onToggle={() => setOpen((o) => !o)} controls={listId}>
            {open ? "Show fewer" : `Show all ${count(rows.length)}`}
          </MoreButton>
        </div>
      ) : null}
    </div>
  );
}
