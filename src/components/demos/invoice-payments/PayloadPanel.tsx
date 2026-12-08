/* The write panel: what the last click handed the flows, as production sends it. Every button builds one
   JSON array of { key, site, list, id, body } for InvoiceUpdate, where body is the MERGE request's own JSON
   and holds only the columns that change. A request to a manager runs InvoiceApproval once per invoice
   instead, and a manager's answer is written by the approval flow itself (simulated here). */

import * as React from "react";
import { Braces } from "lucide-react";
import { cn } from "@/lib/cn";
import { FIELD, andList, fieldLabel, type Config, type UpdateRow, type WriteLog } from "./logic";
import { CommentText, FOCUS_RING, SectionLabel } from "./controls";

const PRE = cn(
  "max-h-56 overflow-auto whitespace-pre rounded-lg border border-line bg-sunken px-3 py-2 font-mono text-[10.5px] leading-relaxed text-ink-2",
  FOCUS_RING
);
const LEAD = "text-[11.5px] leading-relaxed text-ink-2";
const CODE = "font-mono text-[10.5px] text-ink";
const BODY = "rounded-[3px] bg-brand-tint px-0.5 text-brand-700";

const q = (s: string) => JSON.stringify(s);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A scrolling block of JSON, reachable by keyboard so it can be scrolled without a mouse. */
function Json({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <pre role="region" aria-label={label} tabIndex={0} className={PRE}>
      {children}
    </pre>
  );
}

/** The columns the bodies change, by the names people see. */
function changedColumns(config: Config, rows: UpdateRow[]): string[] {
  const labels = new Set<string>();
  for (const r of rows) {
    const site = config.sites.find((s) => s.url === r.site && s.listId === r.list);
    for (const field of Object.keys(JSON.parse(r.body) as Record<string, unknown>)) {
      labels.add(site === undefined ? field : fieldLabel(site, field));
    }
  }
  return [...labels];
}

function UpdateView({ w, config }: { w: Extract<WriteLog, { kind: "update" }>; config: Config }) {
  const columns = changedColumns(config, w.rows);
  return (
    <>
      <p className={LEAD}>
        <span className={CODE}>{w.button}</span> handed InvoiceUpdate {plural(w.rows.length, "row", "rows")}. For
        each row the flow sends a SharePoint REST MERGE of <span className={CODE}>body</span> to item{" "}
        <span className={CODE}>id</span> in <span className={CODE}>list</span> on <span className={CODE}>site</span>,
        eight at a time, as {w.by.name}, so SharePoint records the change against the person who clicked.
      </p>
      <Json label="The array InvoiceUpdate received">
        {"[\n"}
        {w.rows.map((r, i) => (
          <React.Fragment key={r.key}>
            {`  {"key":${q(r.key)},"site":${q(r.site)},"list":${q(r.list)},"id":${r.id},\n   "body":`}
            <mark className={BODY}>{q(r.body)}</mark>
            {`}${i < w.rows.length - 1 ? "," : ""}\n`}
          </React.Fragment>
        ))}
        {"]"}
      </Json>
      <p className={LEAD}>
        Changed: {andList(columns)}, on {plural(w.rows.length, "file", "files")}. Not changed: the{" "}
        {w.rows.length === 1 ? "file itself, its folder" : "files themselves, their folders"} and every other column.
      </p>
    </>
  );
}

function ApprovalView({ w }: { w: Extract<WriteLog, { kind: "approval" }> }) {
  const manager = w.runs[0]?.approverName ?? "the manager";
  return (
    <>
      <p className={LEAD}>
        <span className={CODE}>{w.button}</span> ran InvoiceApproval for {plural(w.runs.length, "invoice", "invoices")},
        one run each, as {w.by.name}. Each run sends {manager} the request in Outlook or Teams with the file
        attached, puts the waiting bracket in front of the Approval Comment and answers the app straight away. It
        never touches Payment Details or the status.
      </p>
      <Json label="The runs InvoiceApproval received">
        {w.runs.map((r, i) => `${JSON.stringify(r, null, 2)}${i < w.runs.length - 1 ? "\n" : ""}`).join("")}
      </Json>
      <div>
        <SectionLabel>Approval Comment now</SectionLabel>
        <ul className="flex flex-col gap-1">
          {w.written.map((x) => (
            <li key={x.key} className="flex gap-2 font-mono text-[10.5px] leading-relaxed">
              <span className="w-16 shrink-0 font-semibold text-ink-2">{x.key}</span>
              <CommentText text={x.comment} className="min-w-0 break-words text-ink" />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function FlowView({ w }: { w: Extract<WriteLog, { kind: "flow" }> }) {
  const fields: Record<string, string> = { [FIELD.comment]: w.comment };
  if (w.status !== null) fields[FIELD.status] = w.status;
  const what =
    w.event === "expired"
      ? "No answer came in 14 days, so InvoiceApproval took its own bracket off the Approval Comment."
      : `The manager ${w.event === "approved" ? "approved" : "rejected"} the request in Outlook or Teams, and ${w.flow} wrote the answer over its waiting bracket.`;
  return (
    <>
      <p className={LEAD}>
        Simulated. {what} {w.status === null ? "Only the Approval Comment changed." : `It also set Payment to ${w.status}, as a direct approval's yes does.`}{" "}
        How the flow writes is not ported; these are the columns it changes on {w.key}.
      </p>
      <Json label={`What ${w.flow} wrote`}>
        {"{\n"}
        {Object.entries(fields).map(([k, val], i, all) => (
          <React.Fragment key={k}>
            {`  ${q(k)}: `}
            <mark className={BODY}>{q(val)}</mark>
            {`${i < all.length - 1 ? "," : ""}\n`}
          </React.Fragment>
        ))}
        {"}"}
      </Json>
    </>
  );
}

export default function PayloadPanel({ write, config }: { write: WriteLog | null; config: Config }) {
  return (
    <section aria-label="What the last click wrote" className="flex flex-col gap-2 rounded-lg border border-line bg-elevated px-3.5 py-3">
      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-3">
        <Braces className="size-3.5" aria-hidden />
        What the last click wrote
      </div>
      {write === null ? (
        <p className={LEAD}>
          Nothing yet. Every button on the tabs builds one JSON array, <span className={CODE}>{"[{key, site, list, id, body}]"}</span>,
          and hands it to a single flow, InvoiceUpdate. The <span className={CODE}>body</span> holds only the columns that
          change, by their internal names. Click a button and the array appears here.
        </p>
      ) : write.kind === "update" ? (
        <UpdateView w={write} config={config} />
      ) : write.kind === "approval" ? (
        <ApprovalView w={write} />
      ) : (
        <FlowView w={write} />
      )}
    </section>
  );
}
