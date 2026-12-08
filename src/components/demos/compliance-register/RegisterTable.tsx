/* The register (the portal's home page, read from lib/register.ts): every
   submission with its channel, its stage, who it waits on and since when, and
   when the turn under way is due. Late turns come first, in red and with the
   word. Production's page also carries the dates the status sheet used to be
   kept for by hand; here they live in the sheet that Export shows, as text. */

import * as React from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { daysLabel, daysSince, formatDue, type Instant } from "./calendar";
import { dueState, userById } from "./logic";
import { isLate, isWaitingOn, listRegister, registerCsv, viewerOf, type RegisterRow } from "./register";
import { AMBER_TEXT, BTN, FOCUS_RING, Pill, ROW, StageBars, StagePill, TABLE, TABLE_WRAP, TabStrip, TD, TH } from "./controls";
import type { Ctx } from "./types";

type Filter = "waiting" | "mine" | "all";

const HEADINGS = ["Ref", "Material", "Channel", "Stage", "Waiting on", "Due"] as const;

/** What an empty view says (page.tsx, EMPTY). */
const EMPTY: Record<Filter, string> = {
  waiting: "Nothing is waiting on you.",
  mine: "You have not submitted anything yet.",
  all: "The register is empty. Create the first submission to begin.",
};

export default function RegisterTable({ ctx, onOpen }: { ctx: Ctx; onOpen: (id: number) => void }) {
  // Production opens on "Waiting on me" when anything waits on you. The
  // miniature opens on everything, so the late turns are the first thing seen.
  const [filter, setFilter] = React.useState<Filter>("all");
  const [sheet, setSheet] = React.useState(false);
  const now = ctx.db.clock;
  const user = userById(ctx.db, ctx.viewerId);
  if (!user) return null;
  const viewer = viewerOf(ctx.db, user);
  // Late turns first, the longest overdue at the top, then the most recently changed (listRegister).
  const all = listRegister(ctx.db, now);
  const lists: Record<Filter, RegisterRow[]> = {
    waiting: all.filter((row) => isWaitingOn(row, viewer)),
    mine: all.filter((row) => row.submitterId === user.id),
    all,
  };
  const rows = lists[filter];
  const count = (label: string, n: number) => (
    <>
      {label}
      <span className="tnum font-mono text-[11px] text-ink-3">{n}</span>
    </>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <TabStrip
          label="Which submissions"
          idPrefix="cr-reg"
          value={filter}
          onChange={setFilter}
          className="min-w-0 flex-1 sm:max-w-md"
          tabs={[
            { id: "waiting", label: count("Waiting on me", lists.waiting.length), name: `Waiting on ${user.name}, ${lists.waiting.length}` },
            { id: "mine", label: count("Mine", lists.mine.length), name: `Submitted by ${user.name}, ${lists.mine.length}` },
            { id: "all", label: count("Everything", all.length), name: `Everything, ${all.length}` },
          ]}
        />
        <Button variant="outline" className={BTN} aria-expanded={sheet} aria-controls="cr-sheet" onClick={() => setSheet((open) => !open)}>
          <FileSpreadsheet aria-hidden />
          {sheet ? "Hide the sheet" : "Export sheet"}
        </Button>
      </div>

      <div role="tabpanel" id={`cr-reg-panel-${filter}`} aria-labelledby={`cr-reg-tab-${filter}`} className={TABLE_WRAP}>
        <table className={cn(TABLE, "min-w-[40rem]")}>
          <caption className="sr-only">The register, late turns first, then the most recently changed</caption>
          <thead>
            <tr>
              {HEADINGS.map((heading) => (
                <th key={heading} scope="col" className={TH}>
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr className={ROW}>
                <td colSpan={HEADINGS.length} className={cn(TD, "py-4 text-ink-3")}>
                  {EMPTY[filter]}
                </td>
              </tr>
            ) : (
              rows.map((row) => <Row key={row.id} row={row} now={now} yours={isWaitingOn(row, viewer)} onOpen={onOpen} />)
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-ink-3">
        Every date is recorded by the register when something happens: a hand-over, review notes, a new version, an email. Nobody types the
        sheet. Export shows it with the dates this table leaves out: sent for approval, review notes, Marketing&rsquo;s reply, the approval email
        and release.
      </p>

      {sheet ? (
        <div id="cr-sheet" className="flex flex-col gap-1.5">
          <p className="text-[11.5px] text-ink-2">
            The status sheet as the Export button downloads it, one row per submission. The file starts with a byte-order mark, not shown here, so
            Excel reads it as UTF-8, and a cell that starts with =, +, - or @ gets an apostrophe in front so Excel never runs it as a formula.
          </p>
          <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-sunken p-3 font-mono text-[10.5px] leading-relaxed text-ink-2">
            {registerCsv(all, now).replace(/^﻿/, "")}
          </pre>
        </div>
      ) : null}
    </div>
  );
}

function Row({ row, now, yours, onOpen }: { row: RegisterRow; now: Instant; yours: boolean; onOpen: (id: number) => void }) {
  const closed = row.status === "released" || row.status === "withdrawn";
  const late = isLate(row, now);
  const files = row.fileCount === 1 ? "1 file" : `${row.fileCount} files`;
  return (
    // A row waiting on the person reading is shaded, as production shades it, and says so in words too.
    <tr className={cn(ROW, yours && "bg-sunken")}>
      <td className={cn(TD, "tnum whitespace-nowrap font-mono text-[11px] text-ink-2", late && "shadow-[inset_2px_0_0_var(--color-neg)]")}>{row.ref}</td>
      <td className={cn(TD, "min-w-[11rem]")}>
        <button
          type="button"
          onClick={() => onOpen(row.id)}
          className={cn("rounded-sm text-left text-[12.5px] font-medium text-ink underline-offset-2 hover:text-brand-700 hover:underline", FOCUS_RING)}
        >
          {row.title}
        </button>
        <div className="mt-0.5 text-[11px] text-ink-3">
          {files} · v{row.version} · {row.divisionName}
        </div>
      </td>
      <td className={cn(TD, "text-ink-2")}>{row.channel}</td>
      <td className={cn(TD, "whitespace-nowrap")}>
        <div className="mb-1">
          <StageBars row={row} />
        </div>
        <StagePill row={row} />
      </td>
      <td className={cn(TD, "whitespace-nowrap")}>
        {row.waitingOn && !closed ? (
          <>
            <div className="text-ink">{row.waitingOn}</div>
            {/* A draft has not been waiting on anyone yet, so it has no days (page.tsx shows them only when there is a since). */}
            {row.waitingSince ? <div className="text-[11px] text-ink-3">{daysLabel(daysSince(row.waitingSince, now))}</div> : null}
            {yours ? (
              <Pill tone="brand" className="mt-1">
                Waiting on you
              </Pill>
            ) : null}
          </>
        ) : null}
      </td>
      <td className={cn(TD, "whitespace-nowrap")}>
        <Due row={row} now={now} closed={closed} />
      </td>
    </tr>
  );
}

/** The turn under way: late in red with the word, due soon in amber, on time in grey (dueState); or the day it is needed by. */
function Due({ row, now, closed }: { row: RegisterRow; now: Instant; closed: boolean }) {
  if (row.due) {
    const state = dueState(row.due, now);
    if (state === "late") return <span className="font-medium text-neg">Late, due {formatDue(row.due, now)}</span>;
    return (
      <>
        <div className="text-ink">Due {formatDue(row.due, now)}</div>
        <div className={cn("text-[11px]", state === "due_soon" ? AMBER_TEXT : "text-ink-3")}>{state === "due_soon" ? "Due soon" : "On time"}</div>
      </>
    );
  }
  if (row.neededBy && !closed) return <span className="text-ink-2">Needed by {formatDue(row.neededBy, now)}</span>;
  return null;
}
