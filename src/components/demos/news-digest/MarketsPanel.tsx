/* The Markets boards behind the email's table: each quote's daily history,
   its day change and two-week trend, how history.merge tops a stored history
   up with the source's newer days, the cattle source's carried-forward rows,
   and what history.save writes once the send is accepted. */

import * as React from "react";
import { cn } from "@/lib/cn";
import { MARKET_SOURCES } from "./data";
import {
  addDays,
  boardRows,
  day,
  num,
  TREND,
  TREND_SPAN_DAYS,
  type Board,
  type HistoryTrace,
  type IndicatorRow,
  type SaveResult,
} from "./logic";
import { HistoryChart, Sparkline, type HistoryPoint } from "./charts";
import { Change, MoreButton, NOTE, Panel, Pill, ROW, SectionLabel, TABLE, TABLE_WRAP, TD, TDR, TH, THR, count, plural } from "./ui";

const keyOf = (board: string, quote: string): string => `${board}|${quote}`;

function BoardCard({ board, selected, onSelect }: { board: Board; selected: string; onSelect: (key: string) => void }) {
  const view = boardRows(board);
  return (
    <div className="rounded-lg border border-line bg-surface">
      <div className="border-b border-line px-3 py-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink">{board.name}</span>
          <span className="font-mono text-[10px] text-ink-3">{board.error ? "unavailable" : day(board.asOf)}</span>
        </div>
        <div className="mt-0.5 text-[10.5px] text-ink-3">{[board.unit, board.source].filter(Boolean).join(" · ")}</div>
      </div>
      <ul>
        {view.rows.map((r) => {
          const key = keyOf(board.name, r.quote.name);
          const pressed = key === selected;
          return (
            <li key={key} className="border-t border-line first:border-t-0">
              <button
                type="button"
                aria-pressed={pressed}
                onClick={() => onSelect(key)}
                className={cn(
                  "grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 px-3 py-2 text-left text-xs focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-600",
                  pressed ? "bg-brand-tint" : "hover:bg-sunken"
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-ink">{r.quote.name}</span>
                  <span className="block font-mono text-[9.5px] uppercase tracking-[0.1em] text-ink-3">
                    {r.quote.tier ? `${r.quote.tier} · ` : ""}
                    {plural(r.quote.trend.length, "price")} in {TREND_SPAN_DAYS} days
                  </span>
                </span>
                <span className="text-right">
                  <span className="tnum block font-semibold text-ink">{r.last}</span>
                  <Change cell={r.change} className="text-[10.5px]" />
                </span>
                <Sparkline values={r.quote.trend} label={r.sparkLabel} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** One quote's held days: what the store had, what the source sent, and which the board shows. */
function historyRows(h: HistoryTrace) {
  const stored = new Map(h.stored);
  const source = new Map(h.source);
  return h.merged.map(([date, value]) => {
    const was = stored.get(date);
    const fresh = source.get(date);
    const origin: HistoryPoint["origin"] = fresh === undefined ? "stored" : was !== undefined && was !== fresh ? "revised" : "source";
    return { date, value, was, fresh, origin };
  });
}

/** The cattle source's calendar rows around the latest sales, each marked as a sale or a carried repeat. */
function SaleDays({ rows, decimals }: { rows: readonly IndicatorRow[]; decimals: number }) {
  const tail = rows.slice(-10);
  const offset = rows.length - tail.length;
  return (
    <div>
      <SectionLabel className="mb-1.5">What the source sent, one row per calendar day</SectionLabel>
      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <caption className="sr-only">Source rows, and which survive as sale days</caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>Day</th>
              <th scope="col" className={THR}>Value</th>
              <th scope="col" className={THR}>Head</th>
              <th scope="col" className={TH}>Kept as</th>
            </tr>
          </thead>
          <tbody>
            {tail.map((r, i) => {
              const prior = rows[offset + i - 1];
              const repeat = prior !== undefined && prior.value === r.value && prior.headCount === r.headCount;
              let sale = offset + i;
              while (sale > 0) {
                const a = rows[sale];
                const b = rows[sale - 1];
                if (!a || !b || a.value !== b.value || a.headCount !== b.headCount) break;
                sale -= 1;
              }
              return (
                <tr key={r.date} className={cn(ROW, repeat && "text-ink-3")}>
                  <td className={cn(TD, "whitespace-nowrap font-mono text-[11px]")}>{day(r.date)}</td>
                  <td className={TDR}>{num(r.value, decimals)}</td>
                  <td className={TDR}>{count(r.headCount)}</td>
                  <td className={cn(TD, "min-w-[11rem] text-[11px]")}>
                    {repeat ? `a repeat of ${day(rows[sale]?.date ?? null)}, dropped` : <span className="text-ink">a sale day</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const FIRST_DAYS = 8;

function QuoteHistory({ board, trace }: { board: Board; trace: HistoryTrace }) {
  const [open, setOpen] = React.useState(false);
  const tableId = React.useId();
  const rows = historyRows(trace);
  const quote = board.quotes.find((q) => q.name === trace.quote);
  if (!quote) return null;

  const first = trace.source[0]?.[0] ?? null;
  const added = trace.merged.length - trace.source.length;
  const revised = rows.filter((r) => r.origin === "revised");
  const newest = [...rows].reverse();
  const shown = open ? newest : newest.slice(0, FIRST_DAYS);
  const cattle = MARKET_SOURCES.cattle.find((c) => board.name === "Cattle" && c.name === trace.quote);
  const d = board.decimals;

  return (
    <Panel className="flex flex-col gap-3">
      <div>
        <div className="text-sm font-medium text-ink">
          {board.name}, {quote.name.toLowerCase()}: {plural(rows.length, "day")} held
        </div>
        <p className={cn(NOTE, "mt-1")}>
          The source sent {plural(trace.source.length, "day")}, back to {day(first)}; the stored history had{" "}
          {plural(trace.stored.length, "day")}.{" "}
          {added > 0
            ? `history.merge puts the ${plural(added, "stored day")} before ${day(first)} in front of the source's own, so the chart reaches back to ${day(rows[0]?.date ?? null)}.`
            : "Every stored day falls on or after the source's first day, so the merge adds nothing."}{" "}
          {revised.map((r) => `For ${day(r.date)} the source now says ${num(r.value, d)} where the store had ${num(r.was ?? 0, d)}: the source wins.`).join(" ")}{" "}
          The day change is {num(quote.last, d)} less {num(quote.history[quote.history.length - 2]?.[1] ?? quote.last, d)}.
        </p>
      </div>

      <figure>
        <HistoryChart
          points={rows}
          trendStart={addDays(quote.asOf, -TREND_SPAN_DAYS)}
          label={`${quote.name}, ${day(rows[0]?.date ?? null)} to ${day(quote.asOf)}, ${num(rows[0]?.value ?? 0, d)} to ${num(quote.last, d)}`}
        />
        <figcaption className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[10.5px] text-ink-3">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-full border border-ink-3 bg-surface" /> stored only
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-full bg-brand" /> from the source this morning
          </span>
          {revised.length ? (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-full border border-brand p-px">
                <span className="block size-full rounded-full bg-brand" />
              </span>{" "}
              restated by the source
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-2 w-3 rounded-sm bg-brand-tint" /> the {TREND} the email charts
          </span>
        </figcaption>
      </figure>

      <div className={TABLE_WRAP}>
        <table className={TABLE} id={tableId}>
          <caption className="sr-only">Daily prices, newest first</caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>Day</th>
              <th scope="col" className={THR}>Stored</th>
              <th scope="col" className={THR}>Source</th>
              <th scope="col" className={THR}>Shown</th>
              <th scope="col" className={TH}>Why</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.date} className={ROW}>
                <td className={cn(TD, "whitespace-nowrap font-mono text-[11px]")}>{day(r.date)}</td>
                <td className={cn(TDR, "text-ink-3")}>{r.was === undefined ? "" : num(r.was, d)}</td>
                <td className={cn(TDR, "text-ink-3")}>{r.fresh === undefined ? "" : num(r.fresh, d)}</td>
                <td className={cn(TDR, "font-semibold text-ink")}>{num(r.value, d)}</td>
                <td className={cn(TD, "min-w-[9rem] text-[11px] text-ink-3")}>
                  {r.origin === "revised" ? (
                    <span className="text-brand-700">the source wins</span>
                  ) : r.origin === "stored" ? (
                    "stored, older than the source"
                  ) : r.was === undefined ? (
                    "new from the source"
                  ) : (
                    "both agree"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {newest.length > FIRST_DAYS ? (
        <div className="-mt-1">
          <MoreButton open={open} onToggle={() => setOpen((o) => !o)} controls={tableId}>
            {open ? "Show fewer days" : `Show all ${count(newest.length)} days`}
          </MoreButton>
        </div>
      ) : null}

      {cattle ? <SaleDays rows={cattle.rows} decimals={d} /> : null}
    </Panel>
  );
}

function SaveTable({ saved, stored, decimals }: { saved: SaveResult; stored: number; decimals: ReadonlyMap<string, number> }) {
  const changes = [
    ...saved.added.map((row) => ({ row, was: null as number | null })),
    ...saved.revised.map(({ row, was }) => ({ row, was })),
  ].sort((a, b) => (a.row.date < b.row.date ? -1 : a.row.date > b.row.date ? 1 : 0));
  return (
    <Panel className="flex flex-col gap-2">
      <SectionLabel className="mb-0">After the send is accepted</SectionLabel>
      <p className={NOTE}>
        history.save writes every price the boards hold to a CSV file on a git branch of its own, through git plumbing,
        so the checkout is never touched. Only an accepted send writes: a dry run or a failed send records nothing. This
        morning that is {plural(saved.added.length, "new row")} and {plural(saved.revised.length, "revised row")}, taking
        the file from {count(stored)} rows to {count(saved.rows.length)}; 400 days are kept.
      </p>
      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <caption className="sr-only">Rows the save adds or changes</caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>Day</th>
              <th scope="col" className={TH}>Board</th>
              <th scope="col" className={TH}>Quote</th>
              <th scope="col" className={THR}>Value</th>
              <th scope="col" className={TH}>Change</th>
            </tr>
          </thead>
          <tbody>
            {changes.map(({ row, was }) => (
              <tr key={`${row.date}|${row.board}|${row.quote}`} className={ROW}>
                <td className={cn(TD, "whitespace-nowrap font-mono text-[11px]")}>{day(row.date)}</td>
                <td className={cn(TD, "whitespace-nowrap text-ink-2")}>{row.board}</td>
                <td className={cn(TD, "whitespace-nowrap text-ink")}>{row.quote}</td>
                <td className={TDR}>{num(row.value, decimals.get(row.board) ?? 1)}</td>
                <td className={cn(TD, "whitespace-nowrap")}>
                  {was === null ? <Pill tone="done">new</Pill> : <Pill tone="brand">was {num(was, decimals.get(row.board) ?? 1)}</Pill>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export default function MarketsPanel({
  markets,
  histories,
  saved,
  stored,
}: {
  markets: readonly Board[];
  histories: readonly HistoryTrace[];
  saved: SaveResult;
  stored: number;
}) {
  const [selected, setSelected] = React.useState(keyOf("Cotton", "Base grade spot"));
  const trace = histories.find((h) => keyOf(h.board, h.quote) === selected) ?? histories[0];
  const board = trace ? markets.find((b) => b.name === trace.board) : undefined;

  return (
    <div className="flex flex-col gap-3">
      <p className={NOTE}>
        Each board is one source, one unit and one date. The day change is the latest price less the one before it, and
        every chart covers the two weeks to the board&rsquo;s latest price. Prices don&rsquo;t depend on the news, so a
        quiet day shows them too. Pick a quote to see its daily history.
      </p>
      <div className="grid gap-3 @lg:grid-cols-2">
        {markets.map((b) => (
          <BoardCard key={b.name} board={b} selected={selected} onSelect={setSelected} />
        ))}
      </div>
      {trace && board ? <QuoteHistory key={selected} board={board} trace={trace} /> : null}
      <SaveTable saved={saved} stored={stored} decimals={new Map(markets.map((b) => [b.name, b.decimals]))} />
    </div>
  );
}
