/* The email as the test inbox receives it. logic.render decides the
   sections and their order, as template.py's render does: the masthead, the
   lead story as an ink panel, the Markets table, the Policy rail or its
   "none today" line, then Also today, numbered on from the policy stories.
   Production writes table-based HTML with inline styles for Outlook; this is
   React, laid out the same way in the site's colours. The text part beside
   it is render_text's output, character for character. */

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  BRAND,
  domainOf,
  sourceLine,
  SENDER,
  TAGLINE,
  WORDMARK,
  type BoardView,
  type Digest,
  type Email,
  type Item,
  type SaveResult,
  type Section,
  type Tier,
} from "./logic";
import { CombinedChart, SparkBars, TIER_SWATCH } from "./charts";
import { AMBER_TEXT, BTN, Change, FOCUS_RING, Segmented, plural } from "./ui";

const PAD_X = "px-4 @lg:px-7";

const TIER_TEXT: Record<Tier, string> = { High: AMBER_TEXT, Mid: "text-ink", Low: "text-series-3", "": "text-ink" };

function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn(PAD_X, "pb-2.5 pt-6 text-[9.5px] font-bold uppercase tracking-[0.2em]", className)}>{children}</div>;
}

/** template.py, _lead_panel: items[0] as a full-width ink panel. */
function Lead({ eyebrow, item }: { eyebrow: string; item: Item }) {
  return (
    <div className={cn(PAD_X, "bg-ink pb-6 pt-5")}>
      <div className="text-[9.5px] font-bold uppercase tracking-[0.2em] text-series-2">{eyebrow}</div>
      <div className="mt-3 text-[18px] font-bold leading-[1.22] tracking-[-0.02em] text-white @lg:text-[21px]">{item.title}</div>
      <p className="mt-3 text-[13px] leading-relaxed text-white/75 @lg:text-[14px]">{item.summary}</p>
      <div className="mt-3.5 text-[9.5px] font-bold uppercase tracking-[0.1em] text-white/60">{sourceLine(item)}</div>
      <div className="mt-4">
        <span className="inline-block bg-series-2 px-4 py-2.5 text-[12px] font-bold text-ink">Read at {domainOf(item.link)} →</span>
      </div>
    </div>
  );
}

/** template.py, _tag: a grade behind a swatch of its line's colour, so the rows are the chart's legend. */
function Tag({ tier, swatch }: { tier: Tier; swatch: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      {swatch ? <span aria-hidden className={cn("h-[3px] w-2", TIER_SWATCH[tier])} /> : null}
      {tier ? (
        <span className={cn("text-[9px] font-bold uppercase tracking-[0.12em]", swatch ? TIER_TEXT[tier] : "text-ink-3")}>{tier}</span>
      ) : null}
    </span>
  );
}

/** template.py, _board_rows: a header naming unit, source and date, then name, price, change and a right-hand column. */
function BoardRows({ view, first }: { view: BoardView; first: boolean }) {
  const { board } = view;
  return (
    <tbody>
      <tr>
        <td colSpan={4} className={cn("pb-1", first ? "border-t-2 border-ink pt-3" : "border-t border-line pt-4")}>
          <span className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-ink">{board.name}</span>
          <span className="ml-2 text-[11px] text-ink-3">{view.meta}</span>
        </td>
      </tr>
      {view.rows.map((r) => (
        <tr key={r.quote.name}>
          <td className="py-1 pr-2 align-top text-[12.5px] leading-5 text-ink">
            {r.quote.name}
            {r.byName ? <span className="ml-2 text-[9px] font-bold uppercase tracking-[0.12em] text-ink-3">{r.byName}</span> : null}
            {r.quote.note ? <div className="text-[10.5px] leading-snug text-ink-3">{r.quote.note}</div> : null}
          </td>
          <td className="tnum w-14 py-1 text-right align-top text-[13px] font-bold leading-5 text-ink">{r.last}</td>
          <td className="w-[4.25rem] py-1 pl-1 text-right align-top text-[11px] leading-5">
            <Change cell={r.change} />
          </td>
          <td className={cn("w-[4.25rem] py-1 pl-2 align-top leading-5", r.spark ? "text-right" : "text-left")}>
            {r.spark ? <SparkBars spark={r.spark} label={r.sparkLabel} /> : r.tag ? <Tag tier={r.tag.tier} swatch={r.tag.swatch} /> : null}
          </td>
        </tr>
      ))}
      {view.chart ? (
        <tr>
          <td colSpan={4} className="pb-1.5 pt-2">
            <CombinedChart board={board} alt={view.chart.alt} />
            <div className="mt-0.5 flex justify-between text-[10.5px] text-ink-3">
              <span>{view.chart.first}</span>
              <span>{view.chart.last}</span>
            </div>
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}

/** template.py, _story_row: one story in a numbered rail. */
function Story({ number, item, first }: { number: string; item: Item; first: boolean }) {
  return (
    <li className={cn("flex gap-3 py-4", first ? "border-t-2 border-ink" : "border-t border-line")}>
      <span className={cn("tnum w-6 shrink-0 text-[13px] font-bold leading-snug", AMBER_TEXT)}>{number}</span>
      <div className="min-w-0">
        <div className="text-[15px] font-bold leading-snug tracking-[-0.015em] text-ink">{item.title}</div>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-2">{item.summary}</p>
        <div className="mt-2 text-[9.5px] font-bold uppercase tracking-[0.12em] text-ink-3">{sourceLine(item)}</div>
        <div className={cn("mt-1.5 text-[11px] font-bold", AMBER_TEXT)}>Read the full article at {domainOf(item.link)} →</div>
      </div>
    </li>
  );
}

function SectionView({ section }: { section: Section }) {
  switch (section.kind) {
    case "lead":
      return <Lead eyebrow={section.eyebrow} item={section.item} />;
    case "markets":
      return (
        <div>
          <Eyebrow className="text-ink-3">{section.eyebrow}</Eyebrow>
          <div className={cn(PAD_X, "overflow-x-auto")}>
            <table className="w-full min-w-[17rem] border-collapse">
              {section.boards.map((view, i) => (
                <BoardRows key={view.board.name} view={view} first={i === 0} />
              ))}
            </table>
            <p className="mt-2.5 text-[10.5px] leading-relaxed text-ink-3">{section.credits}</p>
          </div>
        </div>
      );
    case "rail":
      return (
        <div>
          <Eyebrow className={section.policy ? AMBER_TEXT : "text-ink-3"}>{section.eyebrow}</Eyebrow>
          <ul className={PAD_X}>
            {section.stories.map((s, i) => (
              <Story key={s.item.id} number={s.number} item={s.item} first={i === 0} />
            ))}
          </ul>
        </div>
      );
    case "policy-quiet":
      return (
        <div>
          <Eyebrow className={AMBER_TEXT}>{section.eyebrow}</Eyebrow>
          <div className={PAD_X}>
            <p className="border-t-2 border-ink pb-1 pt-3.5 text-[12.5px] leading-relaxed text-ink-2">{section.text}</p>
          </div>
        </div>
      );
    case "quiet":
      return (
        <div className={cn(PAD_X, "py-6")}>
          <div className="text-[15px] font-bold tracking-[-0.015em] text-ink">{section.title}</div>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-2">{section.text}</p>
        </div>
      );
  }
}

function HtmlPart({ email }: { email: Email }) {
  return (
    <div className="mx-auto max-w-[40rem] bg-surface shadow-card">
      <div className={cn(PAD_X, "flex items-end justify-between gap-3 bg-series-2 pb-4 pt-5")}>
        <div className="text-[21px] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-ink @lg:text-[26px]">
          {WORDMARK[0]}
          <br />
          {WORDMARK[1]}
        </div>
        <div className="text-right text-[9.5px] font-bold uppercase tracking-[0.18em]">
          <div className="text-ink">{email.weekday}</div>
          <div className="mt-1 text-ink/75">{email.stamp}</div>
        </div>
      </div>
      <div className="h-1.5 bg-ink" />
      {email.sections.map((s, i) => (
        <SectionView key={`${s.kind}-${i}`} section={s} />
      ))}
      <div className={cn(PAD_X, "pt-2")}>
        <div className="h-0.5 bg-ink" />
      </div>
      <div className={cn(PAD_X, "bg-elevated py-5")}>
        <div className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink">{email.stats}</div>
        <p className="mt-2.5 max-w-[28rem] text-[11px] leading-relaxed text-ink-3">
          {TAGLINE} Sent from <span className="underline">{SENDER}</span>. Reply to this email to change the feeds, or{" "}
          <span className="underline">unsubscribe</span>.
        </p>
      </div>
    </div>
  );
}

type Part = "html" | "text";

export default function EmailPreview({
  digest,
  saved,
  quietDay,
  onQuietDay,
}: {
  digest: Digest;
  saved: SaveResult;
  quietDay: boolean;
  onQuietDay: (next: boolean) => void;
}) {
  const [part, setPart] = React.useState<Part>("html");
  const policy = digest.items.filter((it) => it.policy).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          label="Which part of the email to show"
          value={part}
          onChange={setPart}
          options={[
            { id: "html", label: "HTML part" },
            { id: "text", label: "Text part" },
          ]}
        />
        <Button variant="ghost" className={BTN} onClick={() => onQuietDay(!quietDay)}>
          {quietDay ? "Back to the full morning" : "See the quiet-day email"}
        </Button>
      </div>

      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <dl className="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-3 gap-y-1 border-b border-line bg-elevated px-3.5 py-2.5 text-[11.5px] leading-snug">
          <dt className="text-ink-3">From</dt>
          <dd className="min-w-0 text-ink">
            {BRAND} <span className="break-all font-mono text-[10.5px] text-ink-3">&lt;{SENDER}&gt;</span>
          </dd>
          <dt className="text-ink-3">To</dt>
          <dd className="text-ink">one test inbox</dd>
          <dt className="text-ink-3">Subject</dt>
          <dd className="font-semibold text-ink">{digest.subject}</dd>
          <dt className="text-ink-3">Preview</dt>
          <dd className="text-ink-3">{digest.email.preheader}</dd>
        </dl>
        <div
          tabIndex={0}
          role="region"
          aria-label={part === "html" ? "The email, HTML part" : "The email, text part"}
          className={cn("max-h-[34rem] overflow-y-auto bg-sunken p-2 @lg:p-5", FOCUS_RING, "focus-visible:outline-offset-[-2px]")}
        >
          {part === "html" ? (
            <HtmlPart email={digest.email} />
          ) : (
            <pre className="mx-auto max-w-[40rem] whitespace-pre-wrap break-words bg-surface p-4 font-mono text-[11px] leading-relaxed text-ink-2 shadow-card">
              {digest.text}
            </pre>
          )}
        </div>
      </div>

      <p role="status" className="font-mono text-[11px] leading-relaxed text-ink-2">
        {digest.items.length
          ? `${plural(digest.items.length, "story", "stories")}, ${policy} flagged as policy. `
          : "A quiet day still sends: the email is its own heartbeat. "}
        Sent through Resend to one test inbox, simulated here. Once Resend accepts it, history.save writes the
        prices: {plural(saved.added.length, "new row")}, {plural(saved.revised.length, "revised row")}.
      </p>
    </div>
  );
}
