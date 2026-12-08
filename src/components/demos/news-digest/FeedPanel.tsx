/* Fetch, dedupe and the 24-hour cutoff: what fetch_feeds did with every
   entry of every feed, in the order it read them. */

import * as React from "react";
import { cn } from "@/lib/cn";
import { clean, clockLabel, parseDate, type EntryTrace, type Feed, type FetchResult } from "./logic";
import { MoreButton, NOTE, Pill, ROW, Segmented, TABLE, TABLE_WRAP, TD, TDR, TH, THR, count, type PillTone } from "./ui";

/** A feed's section, from its address: "news", "markets", "media". */
export function section(feed: Feed): string {
  return new URL(feed.url).pathname.split("/").filter((p) => p && p !== "feed" && p !== "rss").join("/");
}

function age(now: number, when: number): string {
  const minutes = Math.floor((now - when) / 60_000);
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min old`;
  return `${Math.floor(minutes / (24 * 60))} days old`;
}

const FATE: Record<EntryTrace["fate"], { tone: PillTone; label: string }> = {
  kept: { tone: "done", label: "kept" },
  duplicate: { tone: "draft", label: "duplicate" },
  older: { tone: "pending", label: "older than 24 h" },
  undated: { tone: "blocked", label: "undated" },
  "no link": { tone: "blocked", label: "no link" },
};

/** The link as the feed wrote it, with the part dedupe ignores struck through. */
function LinkLine({ trace }: { trace: EntryTrace }) {
  const raw = trace.entry.link;
  const kept = raw.startsWith(trace.link) ? trace.link : raw;
  const extra = raw.slice(kept.length);
  return (
    <div className="mt-1 break-all font-mono text-[10px] leading-snug text-ink-3">
      {kept.replace(/^https?:\/\//, "")}
      {extra ? (
        <del className="text-neg decoration-neg/60" title="ignored by dedupe">
          {extra}
        </del>
      ) : null}
    </div>
  );
}

type Filter = "dropped" | "kept" | "all";
const FIRST = 14;

export default function FeedPanel({ fetched, now, cutoff }: { fetched: FetchResult; now: number; cutoff: number }) {
  const [filter, setFilter] = React.useState<Filter>("dropped");
  const [open, setOpen] = React.useState(false);
  const listId = React.useId();

  const dropped = fetched.entries.filter((e) => e.fate !== "kept");
  const rows = filter === "all" ? fetched.entries : filter === "kept" ? fetched.entries.filter((e) => e.fate === "kept") : dropped;
  const shown = open ? rows : rows.slice(0, FIRST);

  return (
    <div className="flex flex-col gap-3">
      <p className={NOTE}>
        Feeds are read in priority order: trade press, then industry bodies and a government department, general news
        last. When two feeds carry the same link the earlier feed keeps it, and a link is compared without its query
        string or a trailing slash. Only stories since the cutoff, <span className="font-mono">{clockLabel(cutoff)}</span>{" "}
        AEST, go on.
      </p>

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <caption className="sr-only">Each feed, in the order it is read</caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>#</th>
              <th scope="col" className={TH}>Feed</th>
              <th scope="col" className={TH}>Kind</th>
              <th scope="col" className={THR}>Read</th>
              <th scope="col" className={THR}>New</th>
              <th scope="col" className={TH}>Log line</th>
            </tr>
          </thead>
          <tbody>
            {fetched.feeds.map((f, i) => (
              <tr key={f.feed.id} className={ROW}>
                <td className={cn(TD, "tnum font-mono text-ink-3")}>{i + 1}</td>
                <td className={cn(TD, "min-w-[11rem]")}>
                  <div className="font-medium text-ink">{f.feed.source}</div>
                  <div className="font-mono text-[10px] text-ink-3">{section(f.feed) || "all items"}</div>
                </td>
                <td className={cn(TD, "whitespace-nowrap text-ink-2")}>{f.feed.kind}</td>
                <td className={TDR}>{f.entries}</td>
                <td className={TDR}>{f.kept}</td>
                <td className={cn(TD, "min-w-[12rem] font-mono text-[10.5px]")}>
                  {f.status === "EMPTY" ? (
                    <span className="text-neg">EMPTY, 200 OK with nothing inside</span>
                  ) : (
                    <span className="text-ink-2">
                      ok, {f.kept} new of {f.entries}
                    </span>
                  )}
                  {f.feed.note ? <div className="mt-0.5 font-sans text-[10.5px] leading-snug text-ink-3">{f.feed.note}</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-medium text-ink">Every entry, as read</div>
        <Segmented
          label="Which entries to show"
          value={filter}
          onChange={(f) => {
            setFilter(f);
            setOpen(false);
          }}
          options={[
            { id: "dropped", label: `Dropped ${count(dropped.length)}` },
            { id: "kept", label: `Kept ${count(fetched.items.length)}` },
            { id: "all", label: `All ${count(fetched.entries.length)}` },
          ]}
        />
      </div>

      {rows.length ? (
        <div className={TABLE_WRAP}>
          <table className={TABLE} id={listId}>
            <caption className="sr-only">Entries and what happened to each</caption>
            <thead>
              <tr>
                <th scope="col" className={TH}>Feed</th>
                <th scope="col" className={TH}>Story</th>
                <th scope="col" className={TH}>Published, AEST</th>
                <th scope="col" className={TH}>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => {
                const raw = e.entry.published ?? "";
                const when = e.when ?? parseDate(e.entry);
                const fate = FATE[e.fate];
                return (
                  <tr key={e.entry.id} className={ROW}>
                    <td className={cn(TD, "min-w-[7.5rem] text-ink-2")}>
                      {e.feed.source}
                      <div className="font-mono text-[10px] text-ink-3">{section(e.feed)}</div>
                    </td>
                    <td className={cn(TD, "min-w-[15rem] text-ink")}>
                      {clean(e.entry.title)}
                      {e.fate === "duplicate" ? <LinkLine trace={e} /> : null}
                    </td>
                    <td className={cn(TD, "whitespace-nowrap")}>
                      <span className="tnum font-mono text-[11px] text-ink-2">{when === null ? "unreadable" : clockLabel(when, now)}</span>
                      {/\bSept\b/i.test(raw) ? (
                        <div className="mt-0.5 text-[10.5px] text-brand-700">
                          written <span className="font-mono">Sept</span>, read as <span className="font-mono">Sep</span>
                        </div>
                      ) : null}
                    </td>
                    <td className={cn(TD, "min-w-[9rem]")}>
                      <Pill tone={fate.tone}>{fate.label}</Pill>
                      <div className="mt-1 text-[10.5px] leading-snug text-ink-3">
                        {e.fate === "duplicate" && e.keptBy
                          ? `${e.keptBy.source} ${section(e.keptBy)} read it first`
                          : e.fate === "older" && when !== null
                            ? age(now, when)
                            : e.fate === "undated"
                              ? "no date it can read"
                              : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-line-strong px-4 py-3 text-xs text-ink-3">
          Nothing kept: every entry is older than 24 hours.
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
