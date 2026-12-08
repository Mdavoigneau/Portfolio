/* One invoice opened: the tab rule that placed it, the five columns the app reads and writes (with the
   internal names a MERGE body uses), how its Approval Comment changed, and where the file sits. */

import * as React from "react";
import { cn } from "@/lib/cn";
import { FIELD, TAB_LABEL, longDate, placement, siteOf, type Inv, type PaymentsState, type Views } from "./logic";
import { CommentText, Pill, SectionLabel } from "./controls";

function Empty() {
  return <span className="text-ink-3">(empty)</span>;
}

export default function InvoiceDetail({
  inv,
  state,
  v,
  children,
}: {
  inv: Inv;
  state: PaymentsState;
  v: Views;
  children?: React.ReactNode;
}) {
  const site = siteOf(state.config, inv.siteCode);
  const item = state.libraries[inv.siteCode]?.find((i) => i.ID === inv.srcId);
  const place = placement(v, inv, state.config);
  const versions = item === undefined ? [inv.comment] : [...item.commentVersions, item.ApprovalComment];
  const columns: { label: string; internal: string; value: React.ReactNode }[] = [
    { label: "Payment", internal: FIELD.status, value: inv.status === "" ? <Empty /> : inv.status },
    { label: "Supplier", internal: site.supField, value: inv.supplier === "" ? <Empty /> : inv.supplier },
    { label: "Due Date", internal: FIELD.dueDate, value: inv.due === null ? <Empty /> : longDate(inv.due) },
    { label: "Approval Comment", internal: FIELD.comment, value: <CommentText text={inv.comment} /> },
    { label: "Payment Details", internal: FIELD.payDetails, value: inv.payRef === "" ? <Empty /> : inv.payRef },
  ];

  return (
    <div className="flex flex-col gap-3 py-1">
      <div className="flex flex-wrap items-start gap-x-2 gap-y-1 text-[11.5px] leading-relaxed text-ink-2">
        <Pill tone={place.tab === null ? "neutral" : "brand"}>
          {place.tab === null ? "On no tab" : TAB_LABEL[place.tab]}
        </Pill>
        <span className="min-w-0 flex-1">{place.rule}</span>
      </div>

      <div>
        <SectionLabel>The five columns the app reads and writes</SectionLabel>
        <dl className="grid grid-cols-[minmax(6.5rem,max-content)_minmax(0,1fr)] gap-x-3 gap-y-1.5">
          {columns.map((c) => (
            <React.Fragment key={c.label}>
              <dt className="text-[11.5px] leading-tight text-ink-2">
                {c.label}
                <span className="block font-mono text-[9.5px] text-ink-3">{c.internal}</span>
              </dt>
              <dd className="min-w-0 break-words font-mono text-[11px] leading-snug text-ink">{c.value}</dd>
            </React.Fragment>
          ))}
        </dl>
      </div>

      {versions.length > 1 ? (
        <div>
          <SectionLabel>Approval Comment, version by version</SectionLabel>
          <ol className="flex flex-col gap-1">
            {versions.map((c, i) => {
              const now = i === versions.length - 1;
              return (
                <li key={i} className="flex gap-2 font-mono text-[10.5px] leading-relaxed">
                  <span className={cn("w-7 shrink-0", now ? "font-semibold text-ink" : "text-ink-3")}>
                    {now ? "now" : `v${i + 1}`}
                  </span>
                  <CommentText text={c} className={cn("min-w-0 break-words", now ? "text-ink" : "text-ink-3")} />
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      {children}

      <p className="font-mono text-[10.5px] leading-relaxed text-ink-3">
        The file: {site.name} library, {item?.folder ?? "Invoices"}/{inv.name}, last changed{" "}
        {longDate(inv.modified)}. No button moves it.
      </p>
    </div>
  );
}
