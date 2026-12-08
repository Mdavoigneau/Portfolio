/* Tonight's inbox: the files in the order they arrived, each with its verdict once the check has
   run, the earlier rows a later copy replaces, and the chosen file in full beside them. */

import * as React from "react";
import { PenLine } from "lucide-react";
import { cn } from "@/lib/cn";
import { EARLIER, INBOX, isEdited } from "./data";
import { FOCUS_RING, REVEAL, SectionLabel } from "./controls";
import { VerdictPill, landingShort, sameOutcome } from "./verdict";
import FileDetail from "./FileDetail";
import type { InboxProps } from "./types";

export default function Inbox({ idBase, day, last, before, stale, edits, selected, onSelect, onEdit }: InboxProps) {
  const listRef = React.useRef<HTMLDivElement>(null);
  const detailRef = React.useRef<HTMLDivElement>(null);
  const file = INBOX.find((f) => f.id === selected) ?? INBOX[0];

  function choose(id: number) {
    onSelect(id);
    // On a narrow screen the file sits under the list, maybe out of sight: bring it up.
    const list = listRef.current?.getBoundingClientRect();
    const detail = detailRef.current?.getBoundingClientRect();
    if (list && detail && detail.top >= list.bottom - 1 && detail.top > window.innerHeight - 120) {
      detailRef.current?.scrollIntoView({ block: "start" });
    }
  }

  return (
    <div className="grid items-start gap-3 @2xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <div ref={listRef} className="flex min-w-0 flex-col gap-3">
        <ul aria-label="Tonight's files, in the order they arrived" className="flex flex-col gap-0.5 rounded-lg border border-line bg-surface p-1">
          {INBOX.map((f, i) => {
            const row = last?.night.rows[i];
            const prior = before?.night.rows[i];
            const changed = row !== undefined && prior !== undefined && !sameOutcome(prior, row);
            const isSelected = f.id === file?.id;
            return (
              <li key={f.id}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => choose(f.id)}
                  className={cn(
                    "grid w-full grid-cols-[2.5rem_minmax(0,1fr)] gap-x-1.5 rounded-md px-2 py-1.5 text-left transition-colors",
                    FOCUS_RING,
                    isSelected ? "bg-brand-tint/70 ring-1 ring-brand-line" : "hover:bg-sunken"
                  )}
                >
                  <span className="tnum pt-px font-mono text-[10.5px] text-ink-3">{f.time}</span>
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[13px] leading-snug text-ink">{f.name}</span>
                      {f.edit ? (
                        <>
                          <PenLine className="size-3 shrink-0 text-brand-700" aria-hidden />
                          <span className="sr-only">(a resent copy you can change)</span>
                        </>
                      ) : null}
                      {isEdited(f, edits[f.id]) ? <span className="shrink-0 font-mono text-[9.5px] text-brand-700">edited</span> : null}
                    </span>
                    <span className="mt-1 flex min-w-0 items-center gap-1.5">
                      {row ? (
                        <span className={cn("flex min-w-0", stale && "opacity-60")}>
                          <span key={last?.n} className={cn("flex min-w-0 items-center gap-1.5", REVEAL)} style={{ animationDelay: `${i * 35}ms` }}>
                            <VerdictPill filing={row.Filing} />
                            <span className="truncate font-mono text-[10.5px] text-ink-2">{landingShort(row)}</span>
                          </span>
                        </span>
                      ) : (
                        <span className="font-mono text-[10.5px] text-ink-3">not checked yet</span>
                      )}
                      {changed && before ? (
                        <span className="ml-auto shrink-0 rounded-full bg-brand-tint px-1.5 py-px font-mono text-[9.5px] text-brand-700">
                          changed<span className="sr-only"> since run {before.n}</span>
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {last && last.night.updates.length > 0 ? (
          <div className={cn("rounded-lg border border-line bg-surface px-3 py-2.5", stale && "opacity-60")}>
            <SectionLabel>Earlier rows run {last.n} marks Replaced</SectionLabel>
            <ul className="flex flex-col gap-2">
              {last.night.updates.map((u) => {
                const listed = EARLIER.find((l) => l.row.ID === u.id);
                return (
                  <li key={u.id} className="text-[11px] leading-relaxed">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-ink-3">row {u.id}</span>
                      <span className="min-w-0 break-words text-ink">{listed?.row.Title}</span>
                      <VerdictPill filing={u.fields.Filing} />
                    </div>
                    <p className="font-mono text-ink-2">{u.fields.FilingNote}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>

      <div ref={detailRef} className="min-w-0 scroll-mt-4">
        {file ? (
          <FileDetail
            idBase={idBase}
            file={file}
            day={day}
            last={last}
            before={before}
            stale={stale}
            typed={edits[file.id]}
            onEdit={(value) => onEdit(file.id, value)}
            onStep={onSelect}
          />
        ) : null}
      </div>
    </div>
  );
}
