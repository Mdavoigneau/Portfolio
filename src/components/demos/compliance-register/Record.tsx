/* The record of a submission, oldest first, as the register wrote it down
   (History.tsx). Emails and "sent to" rows are shown as detail under the event
   that caused them: in the miniature nothing is sent, the line is recorded. */

import { formatDateTime, type Instant } from "./calendar";
import { describeEvent, isMinorEvent } from "./history";
import type { EventRow, SubmissionDetail } from "./register";
import { Fold } from "./controls";

function History({ events, now }: { events: EventRow[]; now: Instant }) {
  const groups: Array<{ main: EventRow; minor: EventRow[] }> = [];
  for (const event of events) {
    const last = groups[groups.length - 1];
    if (isMinorEvent(event) && last) last.minor.push(event);
    else groups.push({ main: event, minor: [] });
  }
  return (
    <ol className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-[12.5px]">
      {groups.map(({ main, minor }) => {
        const { text, note } = describeEvent(main, now);
        return (
          <li key={main.id} className="contents">
            <time dateTime={main.created_at} className="tnum whitespace-nowrap font-mono text-[11px] text-ink-3">
              {formatDateTime(main.created_at)}
            </time>
            <div className="text-ink">
              {text}
              {minor.length > 0 ? <span className="text-ink-3"> {minor.map((event) => describeEvent(event, now).text).join(" ")}</span> : null}
              {note ? <p className="mt-1 whitespace-pre-wrap border-l-2 border-line-strong pl-3 text-ink-2">{note}</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default function Record({ detail, now, open }: { detail: SubmissionDetail; now: Instant; open: boolean }) {
  const { row } = detail;
  const count = detail.events.filter((event) => !isMinorEvent(event)).length;
  return (
    <Fold summary={`The record: ${count === 1 ? "1 event" : `${count} events`}, and the review order`} open={open} className="border-t border-line-strong pt-3">
      <div className="mt-3 flex flex-col gap-3 text-[12.5px]">
        <p className="text-ink-2">
          Review order{row.status === "in_review" ? ` for version ${row.version}` : ""}: {row.stages.map((s) => s.team).join(", then ")}. Compliance
          always reviews last.
        </p>
        <History events={detail.events} now={now} />
        <p className="text-[11px] text-ink-3">Recorded by the register. Emails are recorded here and not sent: this register is a miniature.</p>
      </div>
    </Fold>
  );
}
