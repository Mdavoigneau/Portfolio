/* The token meter. Tokens are estimated from one real run's per-story
   rates (morning.ts, MEASURED): about 55 a story to triage its headline and
   excerpt, about 1,270 a story to summarise its article. The same morning
   is also run with no triage limit, so every story in the window is
   summarised, which is what it would have cost without triage. */

import { cn } from "@/lib/cn";
import { MEASURED, type Morning } from "./morning";
import { count, plural } from "./ui";

function Bar({ label, tokens, max, detail, strong }: { label: string; tokens: number; max: number; detail: string; strong: boolean }) {
  const width = max ? Math.max(tokens ? 1.5 : 0, (tokens / max) * 100) : 0;
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 @lg:grid-cols-[7rem_minmax(0,1fr)_10rem]">
      <div className="text-[11.5px] font-medium text-ink">{label}</div>
      <div className="h-2.5 overflow-hidden rounded-full bg-sunken">
        <div
          className={cn("h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300", strong ? "bg-brand" : "bg-ink-3/45")}
          style={{ width: `${width}%` }}
        />
      </div>
      <div className="col-start-2 text-[11px] leading-snug text-ink-3 @lg:col-start-auto @lg:text-right">
        <div>
          <span className="tnum font-mono font-semibold text-ink">{count(tokens)}</span> tokens
        </div>
        <div className="text-[10.5px]">{detail}</div>
      </div>
    </div>
  );
}

export default function TokenMeter({ morning }: { morning: Morning }) {
  const { cost, withoutTriage, digest } = morning;
  const max = Math.max(cost.tokens, withoutTriage.tokens);
  const saved = withoutTriage.tokens - cost.tokens;
  const answered = digest.summaries.filter((s) => s.called && !s.failed).length;
  const call = digest.triage?.call;

  const verdict =
    digest.triage === null
      ? "No model calls on a quiet day: the run stops before a client is made."
      : call === "failed" || call === "empty"
        ? "The triage call failed, so every story was summarised: the same bill as no triage at all."
        : call === "skipped"
          ? `No triage call: the ${count(digest.fetched.items.length)} stories in the window fit within the limit of ${count(digest.triage.n)}.`
          : `Triage saves about ${count(saved)} tokens (${Math.round((saved / withoutTriage.tokens) * 100)}%) and ` +
            `${plural(withoutTriage.calls - cost.calls, "model call")} on this morning.`;

  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <div className="font-mono text-[10px] uppercase tracking-wider text-ink-3">Token meter, estimated</div>
        <div className="text-[10.5px] text-ink-3">
          about {MEASURED.triagePerStory} tokens a story to triage, {count(MEASURED.summaryPerStory)} to summarise
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        <Bar
          label="This morning"
          tokens={cost.tokens}
          max={max}
          strong
          detail={
            digest.triage === null
              ? "no calls"
              : `triage ${count(cost.triageTokens)}, ${plural(answered, "summary", "summaries")} ${count(cost.summaryTokens)}`
          }
        />
        <Bar
          label="Without triage"
          tokens={withoutTriage.tokens}
          max={max}
          strong={false}
          detail={digest.triage === null ? "no calls" : `${plural(withoutTriage.summaryCalls, "summary", "summaries")}`}
        />
      </div>
      <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-2">{verdict}</p>
      <p className="mt-1 text-[10.5px] leading-relaxed text-ink-3">
        The rates come from one real run: {MEASURED.inWindow} stories, {MEASURED.triaged} after triage, {MEASURED.published}{" "}
        published, {MEASURED.calls} model calls, {count(MEASURED.tokensIn)} tokens in and {count(MEASURED.tokensOut)} out, in{" "}
        {MEASURED.seconds} seconds. The rank call&rsquo;s tokens are left out of both bars; the call counts include it.
      </p>
    </div>
  );
}
