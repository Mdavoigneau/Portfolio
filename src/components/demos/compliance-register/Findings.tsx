/* One saved pre-check, or one person's draft review notes (Findings.tsx). What
   is still open comes first, critical before minor, and what is resolved is
   folded away under it. Each finding keeps its id, F1, F2..., across checks,
   so the notes people leave on it stay with it. */

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatDateTime } from "./calendar";
import { MAX_ITEM_NOTE, type FindingItem } from "./logic";
import type { FindingRow, ItemNote } from "./register";
import { AMBER_TEXT, FIELD, Fold, FOCUS_RING, Pill, ResultLine, SMALL_BTN } from "./controls";
import type { Ctx } from "./types";

/** What is still open, in one line: the first thing to read (openLine). */
function openLine(items: FindingItem[]): { text: string; tone: "pos" | "neg" | "warn" } {
  const open = items.filter((item) => item.status === "open");
  if (items.length === 0) return { text: "No findings.", tone: "pos" };
  if (open.length === 0) return { text: items.length === 1 ? "The finding is resolved." : `All ${items.length} findings are resolved.`, tone: "pos" };
  const critical = open.filter((item) => item.severity === "critical").length;
  const minor = open.length - critical;
  const kinds = [critical ? `${critical} critical` : "", minor ? `${minor} minor` : ""].filter(Boolean).join(", ");
  return { text: `${open.length} open finding${open.length === 1 ? "" : "s"}: ${kinds}.`, tone: critical ? "neg" : "warn" };
}

const NOTICE = { pos: "bg-pos/10 text-pos", neg: "bg-neg/10 text-neg", warn: cn("bg-series-2/15", AMBER_TEXT) };

export default function Findings({
  finding,
  label,
  notes,
  noteOn,
  ctx,
}: {
  finding: FindingRow;
  label: string;
  notes: Record<string, ItemNote[]>;
  /** The submission a note can be added to, while its record is open. */
  noteOn: number | null;
  ctx: Ctx;
}) {
  const status = openLine(finding.items);
  const open = finding.items.filter((item) => item.status === "open");
  const ordered = [...open.filter((item) => item.severity === "critical"), ...open.filter((item) => item.severity !== "critical")];
  const resolved = finding.items.filter((item) => item.status === "resolved");

  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-1.5">
        <h4 className="text-[13px] font-semibold text-ink">{label}</h4>
        <span className="flex items-center gap-1.5 text-[11px] text-ink-3">
          {finding.via === "claude" ? <Pill tone="brand">precomputed here</Pill> : null}
          Advisory. Not a sign-off.
        </span>
      </div>
      <p className={cn("rounded-md px-3 py-1.5 text-[12.5px] font-medium", NOTICE[status.tone])}>{status.text}</p>
      <p className="text-[11.5px] text-ink-3">
        By {finding.author_name} on {formatDateTime(finding.created_at)}
        {finding.via === "claude" ? ", saved from Claude" : ""}
        {finding.rulebook_version ? `, against rulebook v${finding.rulebook_version}` : ""}.
      </p>
      {finding.summary ? <p className="max-w-[40rem] whitespace-pre-wrap text-[13px] text-ink-2">{finding.summary}</p> : null}

      {ordered.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {ordered.map((item) => (
            <li
              key={item.id}
              className={cn(
                "flex flex-col gap-1.5 rounded-lg border-l-[3px] bg-surface px-3 py-2.5 text-[13px] shadow-card",
                item.severity === "critical" ? "border-neg" : "border-series-2",
              )}
            >
              <p className="text-ink">
                <Pill tone={item.severity === "critical" ? "neg" : "warn"} className="mr-2">
                  {item.severity === "critical" ? "Open · critical" : "Open · minor"}
                </Pill>
                <span className="mr-2 font-mono text-[11px] text-ink-3">{item.id}</span>
                {item.text}
              </p>
              {item.fix ? (
                <p className="text-ink-2">
                  <span className="font-medium text-ink">Suggested fix:</span> {item.fix}
                </p>
              ) : null}
              {item.reference ? <p className="font-mono text-[11px] text-ink-3">{item.reference}</p> : null}
              <ItemNotes item={item} notes={notes[item.id] ?? []} noteOn={noteOn} findingId={finding.id} ctx={ctx} />
            </li>
          ))}
        </ul>
      ) : null}

      {resolved.length > 0 ? (
        <Fold summary={resolved.length === 1 ? "1 resolved finding" : `${resolved.length} resolved findings`} className={cn(ordered.length > 0 && "border-t border-line pt-2")}>
          <ul className="mt-2 flex flex-col gap-2">
            {resolved.map((item) => (
              <li key={item.id} className="flex flex-col gap-1 text-[12.5px] text-ink-3">
                <p>
                  <Pill tone="pos" className="mr-2">
                    Resolved
                  </Pill>
                  <span className="mr-2 font-mono text-[11px]">{item.id}</span>
                  {item.text}
                </p>
                {/* Production shows the id and the text here; the reference is added so the same issue reads the same across checks. */}
                {item.reference ? <p className="font-mono text-[11px]">{item.reference}</p> : null}
                <ItemNotes item={item} notes={notes[item.id] ?? []} noteOn={null} findingId={finding.id} ctx={ctx} />
              </li>
            ))}
          </ul>
        </Fold>
      ) : null}
    </section>
  );
}

/**
 * The notes left on one finding, oldest first, and while the submission is
 * open, the way to add one: a doubt, a question, a "Research should confirm
 * this figure" for whoever orchestrates the review to act on (ItemNotes).
 */
function ItemNotes({
  item,
  notes,
  noteOn,
  findingId,
  ctx,
}: {
  item: FindingItem;
  notes: ItemNote[];
  noteOn: number | null;
  findingId: number;
  ctx: Ctx;
}) {
  const [text, setText] = React.useState("");
  const key = `note-${findingId}-${item.id}`;
  const canAdd = noteOn !== null;
  if (notes.length === 0 && !canAdd) return null;
  const fieldId = `cr-${key}`;
  return (
    <div className="flex flex-col gap-2">
      {notes.length > 0 ? (
        <ul className="flex flex-col gap-1.5 border-l-2 border-line-strong pl-3">
          {notes.map((note, index) => (
            <li key={index} className="flex flex-col gap-0.5 text-[12.5px]">
              <span className="text-[11px] text-ink-3">
                Note from {note.author}, {formatDateTime(note.at)}
              </span>
              <span className="whitespace-pre-wrap text-ink">{note.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {canAdd ? (
        <details>
          <summary className={cn("w-fit cursor-pointer rounded-sm text-[11.5px] text-ink-3 underline-offset-2 hover:text-ink hover:underline", FOCUS_RING)}>
            Add a note
          </summary>
          <form
            className="mt-2 flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (noteOn === null) return;
              const out = ctx.send({ type: "add_item_note", actorId: ctx.viewerId, via: "web", submissionId: noteOn, item: item.id, text }, key);
              if (out.ok) setText("");
            }}
          >
            <label htmlFor={fieldId} className="sr-only">
              Note on finding {item.id}
            </label>
            <textarea
              id={fieldId}
              rows={2}
              maxLength={MAX_ITEM_NOTE}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Not sure about this one: Research should confirm the figure."
              className={FIELD}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-ink-3">On the record, and emailed to the people who can change the review flow.</span>
              <Button type="submit" variant="outline" className={SMALL_BTN}>
                Add note
              </Button>
            </div>
          </form>
        </details>
      ) : null}
      <ResultLine outcome={ctx.result(key)} />
    </div>
  );
}
