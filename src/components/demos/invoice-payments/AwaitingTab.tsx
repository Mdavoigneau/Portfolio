/* Awaiting batch: every loaded invoice with something in Payment Details (gal_Awaiting), rejected first.
   Stamp the accounting system's run reference onto the selection (btn_ConfirmBatchYes), then Mark paid
   (btn_ConfirmPaidYes), Mark rejected when the accounting system rejects a payment (btn_MarkRejected),
   or Send back to Approved (btn_SendBack). Each one changes a label, never the file. */

import * as React from "react";
import { AlertTriangle, Ban, BadgeCheck, Stamp, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  aud,
  awaitingRows,
  canMarkPaid,
  canMarkRejected,
  figures,
  hasMgrBracket,
  isBlank,
  nfBatchNos,
  nfRejTag,
  nfToPay,
  rejUndo,
  sendBackAsks,
  siteOf,
  startsWith,
  trimEnds,
  type Inv,
} from "./logic";
import {
  BTN,
  CHECK,
  Confirm,
  Due,
  INPUT,
  NameToggle,
  Panel,
  Pill,
  ROW,
  SiteCode,
  TABLE,
  TABLE_WRAP,
  TabResult,
  TD,
  TDR,
  TH,
  THR,
  ToolButton,
} from "./controls";
import InvoiceDetail from "./InvoiceDetail";
import type { TabProps } from "./types";

type Ask = "batch" | "paid" | "back" | null;

function RefPill({ payRef }: { payRef: string }) {
  if (payRef === nfToPay) return <Pill tone="wait">to number</Pill>;
  if (startsWith(payRef, nfRejTag)) return <Pill tone="neg">rejected</Pill>;
  return <Pill tone="brand">batched</Pill>;
}

/** The first few names, as production's confirm dialogs list them. */
function NameList({ rows }: { rows: Inv[] }) {
  const shown = rows.length > 5 ? rows.slice(0, 4) : rows;
  return (
    <ul className="mt-1.5 rounded-md bg-sunken px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-ink">
      {shown.map((r) => (
        <li key={r.key} className="truncate">
          {r.name}
        </li>
      ))}
      {rows.length > shown.length ? <li className="text-ink-3">and {rows.length - shown.length} more</li> : null}
    </ul>
  );
}

export default function AwaitingTab({ state, v, send, result, goTo, open: openOnArrival }: TabProps) {
  const id = React.useId();
  const { config } = state;
  const [batch, setBatch] = React.useState("");
  /** colBatch: the ticked invoices, in the order ticked. It outlives the filter, as in production. */
  const [sel, setSel] = React.useState<string[]>([]);
  const [open, setOpen] = React.useState<string | null>(openOnArrival);
  const [ref, setRef] = React.useState(`EFT ${config.today}`);
  const [ask, setAsk] = React.useState<Ask>(null);

  const batchNos = nfBatchNos(v.colInv);
  const filter = batchNos.includes(batch) ? batch : "";
  const rows = awaitingRows(v.colInv, filter);
  const selected = sel.flatMap((k) => v.awaiting.filter((r) => r.key === k));
  const n = selected.length;
  const f = figures(v);
  const toggle = (key: string) => setSel((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));
  const paying = selected.filter((s) => !startsWith(s.payRef, nfRejTag));
  const rejectedSel = n - paying.length;
  const unnumbered = selected.filter((s) => s.payRef === nfToPay).length;

  function stamp() {
    setAsk(null);
    // The selection is kept after a stamp, so Mark paid can follow straight away.
    send({ type: "stampBatch", keys: selected.map((s) => s.key), ref });
  }
  function markPaid() {
    setAsk(null);
    if (send({ type: "markPaid", keys: selected.map((s) => s.key) }).ok) setSel([]);
  }
  function markRejected() {
    if (send({ type: "markRejected", keys: selected.map((s) => s.key) }).ok) setSel([]);
  }
  function sendBack() {
    setAsk(null);
    if (send({ type: "sendBack", keys: selected.map((s) => s.key) }).ok) setSel([]);
  }

  const hint: React.ReactNode =
    n === 0 ? (
      <>
        Tick invoices to work on them.{" "}
        <AlertTriangle className="inline size-3 align-[-2px] text-neg" aria-hidden /> marks one with no approval
        comment.
      </>
    ) : unnumbered > 0 ? (
      `Mark paid and Mark rejected need a run reference on every selected invoice, and ${unnumbered} still ${unnumbered === 1 ? "reads" : "read"} ${nfToPay}: stamp first.`
    ) : (
      "The run reference comes from the accounting system. Nothing here validates it."
    );
  const missing = (list: Inv[]) =>
    list.filter((s) => isBlank(s.supplier) || isBlank(s.comment) || isBlank(s.due)).length;

  return (
    <div className="flex flex-col gap-3">
      <Panel className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[11px] text-ink-2" htmlFor={`${id}-ref`}>
            Run reference, from the accounting system
            <input
              id={`${id}-ref`}
              className={cn(INPUT, "w-44 font-mono")}
              value={ref}
              placeholder={`e.g. EFT ${config.today}`}
              onChange={(e) => setRef(e.target.value)}
            />
          </label>
          <Button className={BTN} disabled={n === 0 || isBlank(trimEnds(ref))} onClick={() => setAsk("batch")}>
            <Stamp aria-hidden />
            {n > 0 ? `Stamp onto ${n} selected` : "Stamp onto selected"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button className={BTN} disabled={!canMarkPaid(selected)} onClick={() => setAsk("paid")}>
            <BadgeCheck aria-hidden />
            Mark paid
          </Button>
          <Button variant="outline" className={BTN} disabled={!canMarkRejected(selected)} onClick={markRejected}>
            <Ban aria-hidden />
            {rejUndo(selected) ? "Unmark rejected" : "Mark rejected"}
          </Button>
          <Button
            variant="outline"
            className={BTN}
            disabled={n === 0}
            onClick={() => (sendBackAsks(selected) ? setAsk("back") : sendBack())}
          >
            <Undo2 aria-hidden />
            Send back to Approved
          </Button>
        </div>
        <p className="text-[11px] leading-relaxed text-ink-3">{hint}</p>
      </Panel>

      {ask === "batch" ? (
        <Confirm title={`${n} ${n === 1 ? "file" : "files"} will be changed`} yes="Yes, stamp batch" onYes={stamp} onNo={() => setAsk(null)}>
          Payment Details: <span className="font-mono font-semibold text-ink">{trimEnds(ref)}</span>. It goes into each
          one&rsquo;s Payment Details. Nothing else changes.{" "}
          {missing(selected) > 0 ? (
            <span className="mt-1.5 flex items-start gap-1.5 text-neg">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {missing(selected)} of these {missing(selected) === 1 ? "is" : "are"} missing a supplier, comment or due
              date. Not blocked, but fix it in the Explorer.
            </span>
          ) : (
            "Each one has a supplier, comment and due date."
          )}
          <NameList rows={selected} />
        </Confirm>
      ) : null}
      {ask === "paid" ? (
        <Confirm
          title={`${paying.length} ${paying.length === 1 ? "file" : "files"} will be marked Paid`}
          yes="Yes, mark paid"
          onYes={markPaid}
          onNo={() => setAsk(null)}
        >
          Payment status: <span className="font-semibold text-ink">Paid</span>.{" "}
          {rejectedSel > 0
            ? `They move to Paid, and the ${rejectedSel} rejected ${rejectedSel === 1 ? "stays" : "stay"} here.`
            : "They leave Awaiting batch and appear on Paid."}{" "}
          Nothing else changes.
          <NameList rows={paying} />
        </Confirm>
      ) : null}
      {ask === "back" ? (
        <Confirm title="A manager answered one of these" yes="Yes, send back" onYes={sendBack} onNo={() => setAsk(null)}>
          On Approved its manager&rsquo;s bracket comes off the Approval Comment, so it is a plain approved invoice
          again. SharePoint&rsquo;s version history keeps the old comment.
          <NameList rows={selected.filter((s) => hasMgrBracket(s.comment))} />
        </Confirm>
      ) : null}

      <TabResult result={result} here="awaiting" goTo={goTo} />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <p className="tnum text-[11.5px] text-ink-2">
          {rows.length !== f.awaiting ? `${rows.length} of ` : ""}
          {f.awaiting} {f.awaiting === 1 ? "invoice" : "invoices"}, {f.toNumber} to number, {f.batched} batched
          {f.rejected > 0 ? `, ${f.rejected} rejected` : ""}, {n} selected
        </p>
        <label className="ml-auto flex items-center gap-1.5 text-[11px] text-ink-2" htmlFor={`${id}-batch`}>
          Batch
          <select id={`${id}-batch`} className={INPUT} value={filter} onChange={(e) => setBatch(e.target.value)}>
            <option value="">All</option>
            {batchNos.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <ToolButton
          onClick={() => setSel((s) => [...s, ...rows.map((r) => r.key).filter((k) => !s.includes(k))])}
          disabled={rows.length === 0}
        >
          Select all shown
        </ToolButton>
        <ToolButton onClick={() => setSel([])} disabled={n === 0}>
          Clear
        </ToolButton>
      </div>

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <caption className="sr-only">Invoices awaiting a payment batch</caption>
          <thead>
            <tr>
              <th scope="col" className={cn(TH, "w-8")}>
                <span className="sr-only">Select</span>
              </th>
              <th scope="col" className={TH}>Site</th>
              <th scope="col" className={TH}>Invoice file</th>
              <th scope="col" className={TH}>Supplier</th>
              <th scope="col" className={TH}>Due</th>
              <th scope="col" className={TH}>Payment Details</th>
              <th scope="col" className={THR}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr className={ROW}>
                <td colSpan={7} className="px-3 py-6 text-center text-xs text-ink-3">
                  Nothing awaiting a batch. Mark invoices for payment on Approved, or clear the filter.
                </td>
              </tr>
            ) : null}
            {rows.map((r) => {
              const isOpen = open === r.key;
              const detailId = `${id}-${r.key}`;
              const ticked = selected.some((s) => s.key === r.key);
              return (
                <React.Fragment key={r.key}>
                  <tr
                    className={cn(
                      ROW,
                      ticked ? "bg-brand-tint/50" : startsWith(r.payRef, nfRejTag) ? "bg-neg/[0.04]" : null
                    )}
                  >
                    <td className={TD}>
                      <input
                        type="checkbox"
                        className={CHECK}
                        checked={ticked}
                        onChange={() => toggle(r.key)}
                        aria-label={`Select ${r.key}, ${r.name}`}
                      />
                    </td>
                    <td className={TD}>
                      <SiteCode code={r.siteCode} name={siteOf(config, r.siteCode).name} />
                    </td>
                    <td className={TD}>
                      <NameToggle
                        name={r.name}
                        open={isOpen}
                        controls={detailId}
                        warn={isBlank(r.comment)}
                        onToggle={() => setOpen(isOpen ? null : r.key)}
                      />
                    </td>
                    <td className={cn(TD, "text-ink-2")}>{r.supplier === "" ? "No supplier" : r.supplier}</td>
                    <td className={TD}>
                      <Due due={r.due} today={config.today} />
                    </td>
                    <td className={TD}>
                      <div className="flex flex-col items-start gap-1">
                        <span className="whitespace-nowrap font-mono text-[10.5px] text-ink">{r.payRef}</span>
                        <RefPill payRef={r.payRef} />
                      </div>
                    </td>
                    <td className={TDR}>{aud(r.amount)}</td>
                  </tr>
                  {isOpen ? (
                    <tr id={detailId} className="bg-elevated">
                      <td colSpan={7} className="px-3 pb-3 pt-1">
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
      <p className="text-[11px] text-ink-3">
        Rejected first, then by due date. The batch filter offers nfBatchNos: each run reference once, a rejected one
        under its own.
      </p>
    </div>
  );
}
