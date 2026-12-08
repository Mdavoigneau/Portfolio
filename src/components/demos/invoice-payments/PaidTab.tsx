/* Paid: status Paid, changed in the last six months (colPaidInv), newest first. Its queries run the first
   time the tab opens, not at the start, and again after Mark paid. */

import * as React from "react";
import { cn } from "@/lib/cn";
import { aud, longDate, paidSince, siteOf } from "./logic";
import {
  CommentText,
  Due,
  NameToggle,
  ROW,
  SiteCode,
  TABLE,
  TABLE_WRAP,
  TabResult,
  TD,
  TDR,
  TH,
  THR,
} from "./controls";
import InvoiceDetail from "./InvoiceDetail";
import type { TabProps } from "./types";

export default function PaidTab({ state, v, result, goTo, open: openOnArrival }: TabProps) {
  const id = React.useId();
  const { config } = state;
  const [open, setOpen] = React.useState<string | null>(openOnArrival);
  const since = paidSince(config);
  const rows = v.paid;
  const older = v.scan.filter((f) => f.status === "Paid" && f.modified < since).length;

  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-lg border border-line bg-elevated px-3.5 py-2.5 text-[11.5px] leading-relaxed text-ink-2">
        Loaded when this tab opened, not at the start: one query per site, status Paid and changed since{" "}
        {longDate(since)}, the {config.paidMonths} months Settings asks for. {rows.length} paid
        {older > 0 ? `, and ${older} paid earlier is not loaded` : ""}.
      </p>

      <TabResult result={result} here="paid" goTo={goTo} />

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <caption className="sr-only">Invoices paid in the last {config.paidMonths} months</caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>Site</th>
              <th scope="col" className={TH}>Invoice file</th>
              <th scope="col" className={TH}>Due</th>
              <th scope="col" className={TH}>Batch</th>
              <th scope="col" className={TH}>Paid</th>
              <th scope="col" className={THR}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isOpen = open === r.key;
              const detailId = `${id}-${r.key}`;
              return (
                <React.Fragment key={r.key}>
                  <tr className={cn(ROW, r.modified === config.today && "bg-pos/[0.05]")}>
                    <td className={TD}>
                      <SiteCode code={r.siteCode} name={siteOf(config, r.siteCode).name} />
                    </td>
                    <td className={TD}>
                      <NameToggle
                        name={r.name}
                        open={isOpen}
                        controls={detailId}
                        onToggle={() => setOpen(isOpen ? null : r.key)}
                      />
                      <div className="mt-0.5 max-w-[16rem] truncate pl-4 text-[11px] text-ink-3">
                        <CommentText text={r.comment} />
                      </div>
                    </td>
                    <td className={TD}>
                      <Due due={r.due} today={config.today} plain />
                    </td>
                    <td className={cn(TD, "whitespace-nowrap font-mono text-[10.5px] text-ink-2")}>{r.payRef}</td>
                    <td className={cn(TD, "whitespace-nowrap text-ink-2")}>
                      {longDate(r.modified)}
                      {r.modified === config.today ? <span className="ml-1 text-[10px] font-medium text-pos">today</span> : null}
                    </td>
                    <td className={TDR}>{aud(r.amount)}</td>
                  </tr>
                  {isOpen ? (
                    <tr id={detailId} className="bg-elevated">
                      <td colSpan={6} className="px-3 pb-3 pt-1">
                        <InvoiceDetail inv={r} state={state} v={v} />
                      </td>
                    </tr>
                  ) : null}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
