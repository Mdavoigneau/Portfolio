/* Rank: one call over the summarised candidates picks the stories the email
   carries, best first, and names same-event duplicates. The answer follows
   a precomputed order (data.ts, RANK_ORDER and SAME_EVENT); parsing it,
   skipping duplicates and falling back to the order the candidates came in
   are production's rank(). */

import { TriangleAlert } from "lucide-react";
import { SAME_EVENT } from "./data";
import type { Item, RankResult } from "./logic";
import { CodeBlock, NOTE, Pill, count, plural } from "./ui";

export default function RankPanel({ candidates, rank }: { candidates: readonly Item[]; rank: RankResult | null }) {
  if (rank === null) {
    return <p className={NOTE}>Nothing to rank on a quiet day: the email says so, and still carries the markets.</p>;
  }

  const chosen = new Set(rank.chosen.map((it) => it.id));
  const dupesOf = new Map(rank.picks.map((p) => [p.id, p.duplicates.flatMap((d) => candidates[d] ?? [])]));
  const droppedIds = new Set([...rank.dropped].flatMap((d) => candidates[d]?.id ?? []));
  const cut = candidates.filter((it) => !chosen.has(it.id) && !droppedIds.has(it.id));
  const twice = SAME_EVENT.filter((event) => event.filter((id) => chosen.has(id)).length > 1);
  const byId = new Map(candidates.map((it) => [it.id, it]));

  const answer =
    rank.call === "ok" || rank.call === "empty"
      ? `{"picks": [${rank.picks.map((p) => `{"id": ${p.id}, "duplicates": [${p.duplicates.join(", ")}]}`).join(", ")}]}`
      : rank.call === "failed"
        ? "TimeoutError: the rank call timed out"
        : null;
  // Production logs nothing when it skips the call, or when the picks hold nothing usable.
  const log =
    rank.call === "ok"
      ? `ranked to ${rank.chosen.length} items`
      : rank.call === "failed"
        ? "rank fail: the rank call timed out; falling back to feed order"
        : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium text-ink">
          {rank.call === "skipped"
            ? `No call: ${plural(candidates.length, "candidate")} for ${plural(rank.n, "place")}`
            : `One call ${rank.call === "failed" ? "to pick" : "picks"} ${count(rank.n)} of ${plural(candidates.length, "candidate")}`}
        </div>
        {rank.call === "ok" ? (
          <Pill tone="done">answered</Pill>
        ) : rank.call === "skipped" ? (
          <Pill tone="draft">no call needed</Pill>
        ) : rank.call === "empty" ? (
          <Pill tone="blocked">nothing usable, unranked</Pill>
        ) : (
          <Pill tone="blocked">failed, unranked</Pill>
        )}
      </div>
      <p className={NOTE}>
        The call reads each candidate&rsquo;s source, headline and summary, with a policy mark on what the summariser
        flagged. It weighs impact on Australian producers, prices and trade, how many people a story reaches and whether
        it is new; Australian stories come first unless an overseas one clearly moves Australian markets. Where several
        stories cover one event it keeps the best and lists the rest as duplicates, which are skipped. If the call fails,
        the first {count(rank.n)} candidates go out in the order they arrived: triage&rsquo;s order when triage answered,
        newest first when it did not. Production&rsquo;s log calls both feed order.
      </p>

      {answer === null ? (
        <p className={NOTE}>
          No call and no log line: rank hands on the {plural(candidates.length, "candidate")} in the order they arrived.
        </p>
      ) : (
        <div className="grid gap-2 @lg:grid-cols-2">
          <CodeBlock label={rank.call === "failed" ? "The call" : "Precomputed answer"}>{answer}</CodeBlock>
          {log === null ? null : <CodeBlock label="Log line">{log}</CodeBlock>}
        </div>
      )}

      {twice.length ? (
        <div className="flex items-start gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-[11.5px] leading-snug text-ink-2">
          <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0 text-neg" />
          <span>
            The same event twice in the email:{" "}
            {twice.map((event) => event.flatMap((id) => (chosen.has(id) ? (byId.get(id)?.source ?? []) : [])).join(" and ")).join("; ")}.
            Only the rank call removes duplicates, and{" "}
            {rank.call === "skipped"
              ? "with nothing to cut it was not made"
              : rank.call === "empty"
                ? "its answer held nothing usable"
                : "it failed"}
            .
          </span>
        </div>
      ) : null}

      <ol className="overflow-hidden rounded-lg border border-line bg-surface">
        {rank.chosen.map((it, i) => {
          const pick = rank.picks.find((p) => candidates[p.id]?.id === it.id);
          const dupes = pick ? (dupesOf.get(pick.id) ?? []) : [];
          return (
            <li key={it.id} className="flex gap-3 border-t border-line px-3.5 py-2.5 first:border-t-0">
              <span className="tnum w-5 shrink-0 font-mono text-[12px] font-semibold text-ink-3">{String(i + 1).padStart(2, "0")}</span>
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium leading-snug text-ink">
                  {it.title} {it.policy ? <Pill tone="brand" className="ml-1 align-[1px]">policy</Pill> : null}
                </div>
                <div className="mt-0.5 text-[10.5px] text-ink-3">
                  {it.source} · {it.feed.kind}
                </div>
                {dupes.length ? (
                  <div className="mt-1 text-[11px] leading-snug text-ink-2">
                    Same event, skipped:{" "}
                    {dupes.map((d, k) => (
                      <span key={d.id}>
                        {k ? "; " : null}
                        <span className="text-ink">{d.source}</span>, &ldquo;{d.title}&rdquo;
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>

      {cut.length ? (
        <div className="text-[11.5px] leading-relaxed text-ink-3">
          <span className="font-medium text-ink-2">Cut at {count(rank.n)}:</span> {cut.map((it) => it.title).join(" · ")}
        </div>
      ) : null}
    </div>
  );
}
