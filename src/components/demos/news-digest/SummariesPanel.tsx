/* Scrape and summarise: the text each candidate sends to the model, and the
   precomputed answer it gets back (data.ts, ANSWERS), run through
   production's summarise_one() and shorten(). */

import * as React from "react";
import { cn } from "@/lib/cn";
import { NOT_POLICY } from "./data";
import { MAX_BODY_CHARS, POLICY_RULE, textForModel, type ScrapeTrace, type SummaryTrace } from "./logic";
import { MoreButton, NOTE, Pill, count } from "./ui";

const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** scrape_bodies and summarise_one, told per story: where the text came from, and whether it earned a call. */
function bodyLine(s: ScrapeTrace | undefined, called: boolean): string {
  if (!s) return "";
  const sent = textForModel(s.item);
  const excerpt = `the ${count(s.item.excerpt.length)}-character excerpt`;
  const only = called ? `so the model reads ${excerpt}` : `so there is only ${excerpt}`;
  const where =
    s.outcome === "in the feed"
      ? `Full text in the feed: ${count(sent)} characters, nothing to scrape.`
      : s.outcome === "not scrapable"
        ? `Not scrapable, ${only}.`
        : s.outcome === "scraped"
          ? s.item.body > MAX_BODY_CHARS
            ? `Page scraped: ${count(s.item.body)} characters, cut to the first ${count(MAX_BODY_CHARS)}.`
            : `Page scraped: ${count(sent)} characters.`
          : s.outcome === "refused"
            ? `The page answered ${s.page?.status ?? "with an error"}, ${only}.`
            : `The page gave ${count(s.page?.text ?? 0)} characters, no more than the excerpt, ${only}.`;
  return called ? where : `${where} Under 120 characters is not worth a call, so the excerpt is the summary.`;
}

function Story({ trace, scrape }: { trace: SummaryTrace; scrape: ScrapeTrace | undefined }) {
  const [open, setOpen] = React.useState(false);
  const rawId = React.useId();
  const it = trace.item;
  const shortened = trace.raw !== null && trace.raw !== it.summary;
  const notPolicy = !it.policy ? NOT_POLICY[it.id] : undefined;

  return (
    <li className="border-t border-line px-3.5 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[10.5px] text-ink-3">
          {it.source} · {it.feed.kind}
        </span>
        {it.policy ? <Pill tone="brand">policy</Pill> : null}
        {trace.failed ? <Pill tone="blocked">call failed, excerpt used</Pill> : null}
        {!trace.called ? <Pill tone="draft">no call</Pill> : null}
      </div>
      <div className="mt-1 text-[13px] font-medium leading-snug text-ink">{it.title}</div>
      <p className="mt-1 text-[12px] leading-relaxed text-ink-2">
        {it.summary} <span className="tnum font-mono text-[10.5px] text-ink-3">({words(it.summary)} words)</span>
      </p>
      {shortened && trace.raw !== null ? (
        <div className="mt-1 text-[11px] leading-snug text-ink-3">
          The model wrote {words(trace.raw)} words; shorten() held it to {words(it.summary)}
          {it.summary.endsWith("…") ? ", cut mid-sentence because no full stop came early enough" : ", cut at a full stop"}.{" "}
          <MoreButton open={open} onToggle={() => setOpen((o) => !o)} controls={rawId}>
            {open ? "Hide the model's answer" : "Show the model's answer"}
          </MoreButton>
          {open ? (
            <p id={rawId} className="mt-1 border-l-2 border-line-strong pl-2 text-ink-2">
              {trace.raw}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {it.tags.map((t) => (
          <span key={t} className="rounded-md bg-sunken px-1.5 py-0.5 font-mono text-[10px] text-ink-2">
            {t}
          </span>
        ))}
        {notPolicy ? (
          <span className="text-[10.5px] text-ink-3">
            Policy flag false: <span className="text-ink-2">{notPolicy}</span>
          </span>
        ) : null}
      </div>
      <div className="mt-1.5 text-[10.5px] leading-snug text-ink-3">{bodyLine(scrape, trace.called)}</div>
    </li>
  );
}

const FIRST = 6;

export default function SummariesPanel({ summaries, scrape }: { summaries: readonly SummaryTrace[]; scrape: readonly ScrapeTrace[] }) {
  const [open, setOpen] = React.useState(false);
  const listId = React.useId();

  if (!summaries.length) {
    return <p className={NOTE}>Nothing to summarise on a quiet day: the run makes no model calls at all.</p>;
  }

  const byId = new Map(scrape.map((s) => [s.item.id, s]));
  const shown = open ? summaries : summaries.slice(0, FIRST);
  const calls = summaries.filter((s) => s.called).length;
  const policy = summaries.filter((s) => s.item.policy).length;

  return (
    <div className="flex flex-col gap-3">
      <p className={NOTE}>
        Only sources verified as unpaywalled are scraped, and the model reads at most {count(MAX_BODY_CHARS)} characters.
        A story with under 120 characters to go on is not worth a call. Each answer is a 20 to 30 word summary, up to
        three tags and a policy flag; shorten() lets three words over through and otherwise cuts at a full stop. The
        answers below are precomputed: {calls === 1 ? "1 call" : `${count(calls)} calls`}, {count(policy)} flagged as
        policy.
      </p>
      <figure className="rounded-lg border border-line bg-sunken px-3.5 py-2.5">
        <figcaption className="mb-1 font-mono text-[9px] uppercase tracking-[0.12em] text-ink-3">
          The prompt&rsquo;s rule for the policy flag, word for word
        </figcaption>
        <blockquote className="text-[11.5px] leading-relaxed text-ink-2">{POLICY_RULE}</blockquote>
      </figure>
      <ul id={listId} className="overflow-hidden rounded-lg border border-line bg-surface">
        {shown.map((t) => (
          <Story key={t.item.id} trace={t} scrape={byId.get(t.item.id)} />
        ))}
      </ul>
      {summaries.length > FIRST ? (
        <div className={cn("-mt-1")}>
          <MoreButton open={open} onToggle={() => setOpen((o) => !o)} controls={listId}>
            {open ? "Show fewer" : `Show all ${count(summaries.length)}`}
          </MoreButton>
        </div>
      ) : null}
    </div>
  );
}
