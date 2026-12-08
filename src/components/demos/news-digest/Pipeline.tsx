/* The pipeline strip: the nine steps of one run, each with its count, read
   from the Digest that ./morning.ts built. Every count follows the controls
   as they move, and the line under the strip says what changed. */

import { ChevronRight, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Morning } from "./morning";
import { count, plural, REVEAL } from "./ui";

type StepState = "ok" | "skipped" | "failed" | "idle";

interface Step {
  readonly label: string;
  readonly value: string;
  readonly unit: string;
  readonly note: string;
  readonly state: StepState;
}

export function steps({ digest: d }: Morning): Step[] {
  const entries = d.fetched.entries;
  const fate = (f: string) => entries.filter((e) => e.fate === f).length;
  const empty = d.fetched.feeds.filter((f) => f.status === "EMPTY").length;
  const unique = entries.length - fate("duplicate") - fate("no link");
  const late = fate("older") + fate("undated");
  const quiet = d.triage === null;

  const targets = d.scrape.filter((s) => s.outcome !== "in the feed" && s.outcome !== "not scrapable").length;
  const scraped = d.scrape.filter((s) => s.outcome === "scraped").length;
  const calls = d.summaries.filter((s) => s.called).length;
  const skipped = d.summaries.length - calls;
  const policy = d.items.filter((it) => it.policy).length;

  const notRun: Omit<Step, "label"> = { value: "0", unit: "", note: "not run, nothing new", state: "idle" };

  const triage: Omit<Step, "label"> =
    d.triage === null ? notRun
    : d.triage.call === "skipped" ? { value: count(d.triage.candidates.length), unit: "kept", note: `no call, limit ${d.triage.n}`, state: "skipped" }
    : d.triage.call === "ok" ? { value: count(d.triage.candidates.length), unit: "kept", note: `limit ${d.triage.n}, 1 call`, state: "ok" }
    : { value: count(d.triage.candidates.length), unit: "kept", note: "call failed, kept all", state: "failed" };

  const rank: Omit<Step, "label"> =
    d.rank === null ? notRun
    : d.rank.call === "skipped" ? { value: count(d.rank.chosen.length), unit: "picked", note: "no call, nothing to cut", state: "skipped" }
    : d.rank.call === "ok" ? { value: count(d.rank.chosen.length), unit: "picked", note: `${plural(d.rank.dropped.size, "duplicate")} dropped`, state: "ok" }
    : { value: count(d.rank.chosen.length), unit: "picked", note: "call failed, unranked", state: "failed" };

  return [
    { label: "Fetch", value: count(entries.length), unit: "entries", note: `${d.fetched.feeds.length} feeds${empty ? `, ${empty} empty` : ""}`, state: "ok" },
    { label: "Dedupe", value: count(unique), unit: "unique", note: `${plural(fate("duplicate"), "duplicate")} out`, state: "ok" },
    { label: "24-hour cutoff", value: count(d.fetched.items.length), unit: "in window", note: `${count(late)} older out`, state: "ok" },
    { label: "Triage", ...triage },
    quiet ? { label: "Scrape", ...notRun } : { label: "Scrape", value: count(scraped), unit: "scraped", note: `of ${plural(targets, "page")} tried`, state: "ok" },
    quiet
      ? { label: "Summarise", ...notRun }
      : { label: "Summarise", value: count(calls), unit: calls === 1 ? "call" : "calls", note: skipped ? `${count(skipped)} too short to call` : "one per story", state: "ok" },
    { label: "Rank", ...rank },
    quiet
      ? { label: "Render", value: "0", unit: "stories", note: "a quiet-day email", state: "ok" }
      : { label: "Render", value: count(d.items.length), unit: d.items.length === 1 ? "story" : "stories", note: `${count(policy)} policy`, state: "ok" },
    { label: "Send", value: "1", unit: "email", note: "accepted, then prices saved", state: "ok" },
  ];
}

export default function Pipeline({ morning }: { morning: Morning }) {
  const d = morning.digest;
  const list = steps(morning);
  const summary =
    d.triage === null
      ? "Nothing in the last 24 hours: a quiet day. No model calls are made, and the email still goes out with the markets."
      : `${plural(d.fetched.items.length, "story", "stories")} in the window. Triage kept ${count(d.triage.candidates.length)}, ` +
        `and the email carries ${count(d.items.length)}. ${plural(morning.cost.calls, "model call")}.`;

  return (
    <div>
      <ol aria-label="The pipeline, step by step" className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line @3xl:grid-cols-9">
        {list.map((s, i) => (
          <li key={s.label} className="relative min-w-0 bg-surface px-2.5 py-2 @3xl:px-2">
            {i > 0 ? (
              <ChevronRight aria-hidden className="absolute top-2 -left-[7px] hidden size-3 text-ink-3 @3xl:block" strokeWidth={2.25} />
            ) : null}
            <div className="min-h-[2.5em] font-mono text-[9px] uppercase leading-[1.25] @lg:min-h-0 @3xl:min-h-[2.5em] tracking-[0.12em] text-ink-3">{s.label}</div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1">
              <span className={cn("tnum text-[15px] font-semibold leading-tight", s.state === "idle" ? "text-ink-3" : "text-ink")}>{s.value}</span>
              {s.unit ? <span className="text-[10.5px] text-ink-3">{s.unit}</span> : null}
            </div>
            <div
              className={cn(
                "mt-0.5 flex items-start gap-1 text-[10.5px] leading-snug",
                s.state === "failed" ? "font-medium text-neg" : s.state === "ok" ? "text-ink-2" : "text-ink-3"
              )}
            >
              {s.state === "failed" ? <TriangleAlert aria-hidden className="mt-px size-3 shrink-0" /> : null}
              <span>{s.note}</span>
            </div>
          </li>
        ))}
      </ol>
      <p role="status" className="mt-2 font-mono text-[11px] leading-relaxed text-ink-2">
        <span key={summary} className={cn("block", REVEAL)}>
          {summary}
        </span>
      </p>
    </div>
  );
}
