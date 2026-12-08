/* Approved: what the sites approved that has a supplier, a due date and a comment (nfInvApproved), across
   every site. Tick invoices, then Send to Awaiting batch (btn_MarkToPay) or Send for manager approval
   (btn_AskManager). Below, the approved invoices nfInvReady leaves out, with the Explorer's form
   (btn_WriteExp) to fill the gap. */

import * as React from "react";
import { ArrowRightLeft, PenLine, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { addDays, aud, missingFields, notReady, nfToPay, siteOf, type Inv, type PaymentsState } from "./logic";
import {
  BTN,
  CHECK,
  Due,
  INPUT,
  NameToggle,
  Panel,
  ROW,
  SectionLabel,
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
import AskForm from "./AskForm";
import InvoiceDetail from "./InvoiceDetail";
import type { TabProps } from "./types";

export default function ApprovedTab({ state, v, send, result, goTo, open: openOnArrival }: TabProps) {
  const id = React.useId();
  const { config } = state;
  /** colSel: the ticked invoices, in the order ticked. */
  const [sel, setSel] = React.useState<string[]>([]);
  const [open, setOpen] = React.useState<string | null>(openOnArrival);
  const [asking, setAsking] = React.useState(false);

  const rows = v.approved;
  const selected = sel.filter((k) => rows.some((r) => r.key === k));
  const n = selected.length;
  const toggle = (key: string) => setSel((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));

  function markToPay() {
    if (send({ type: "markToPay", keys: selected, button: "btn_MarkToPay" }).ok) setSel([]);
  }

  return (
    <div className="flex flex-col gap-3">
      <Panel className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button className={BTN} disabled={n === 0} onClick={markToPay}>
            <ArrowRightLeft aria-hidden />
            Send {n > 0 ? `${n} ` : ""}to Awaiting batch
          </Button>
          <Button variant="outline" className={BTN} disabled={n === 0} onClick={() => setAsking(true)}>
            <UserCheck aria-hidden />
            Send {n > 0 ? `${n} ` : ""}for manager approval
          </Button>
          <span className="ml-auto flex items-center gap-1">
            <ToolButton onClick={() => setSel(rows.map((r) => r.key))} disabled={rows.length === 0}>
              Select all
            </ToolButton>
            <ToolButton onClick={() => setSel([])} disabled={n === 0}>
              Clear
            </ToolButton>
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-ink-3">
          {rows.length} {rows.length === 1 ? "invoice" : "invoices"} across {new Set(rows.map((r) => r.siteCode)).size}{" "}
          sites, {n} selected. Marking stamps {nfToPay} into Payment Details. Reversible from Awaiting batch.
        </p>
      </Panel>

      {asking && n > 0 ? (
        <AskForm
          config={config}
          count={n}
          onCancel={() => setAsking(false)}
          onSend={(approver, note) => {
            if (send({ type: "askManager", keys: selected, approver, note, button: "btn_AskYes" }).ok) {
              setSel([]);
              setAsking(false);
            }
          }}
        />
      ) : null}

      <TabResult result={result} here="approved" goTo={goTo} />

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <caption className="sr-only">Approved invoices, ready to pay</caption>
          <thead>
            <tr>
              <th scope="col" className={cn(TH, "w-8")}>
                <span className="sr-only">Select</span>
              </th>
              <th scope="col" className={TH}>Site</th>
              <th scope="col" className={TH}>Invoice file</th>
              <th scope="col" className={TH}>Supplier</th>
              <th scope="col" className={TH}>Due</th>
              <th scope="col" className={THR}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr className={ROW}>
                <td colSpan={6} className="px-3 py-6 text-center text-xs text-ink-3">
                  Nothing approved and ready. Send invoices back from Awaiting batch, or fill a gap below.
                </td>
              </tr>
            ) : null}
            {rows.map((r) => {
              const isOpen = open === r.key;
              const detailId = `${id}-${r.key}`;
              const ticked = selected.includes(r.key);
              const site = siteOf(config, r.siteCode);
              return (
                <React.Fragment key={r.key}>
                  <tr className={cn(ROW, ticked && "bg-brand-tint/50")}>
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
                      <SiteCode code={r.siteCode} name={site.name} />
                    </td>
                    <td className={TD}>
                      <NameToggle
                        name={r.name}
                        open={isOpen}
                        controls={detailId}
                        onToggle={() => setOpen(isOpen ? null : r.key)}
                      />
                    </td>
                    <td className={cn(TD, "text-ink-2")}>{r.supplier}</td>
                    <td className={TD}>
                      <Due due={r.due} today={config.today} />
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

      <NotReady state={state} rows={notReady(v.colInv)} suppliers={suppliersOf(v.scan)} send={send} />
    </div>
  );
}

function suppliersOf(files: Inv[]): string[] {
  return [...new Set(files.map((f) => f.supplier).filter((s) => s !== ""))].sort();
}

/** The approved invoices nfInvReady leaves out: in production on no tab, counted on the Dashboard and fixed
    in the Explorer, whose form sends only the fields it changes. */
function NotReady({
  state,
  rows,
  suppliers,
  send,
}: {
  state: PaymentsState;
  rows: Inv[];
  suppliers: string[];
  send: TabProps["send"];
}) {
  if (rows.length === 0) return null;
  return (
    <section className="rounded-lg border border-dashed border-line-strong px-3.5 py-3">
      <SectionLabel className="mb-1">Approved at the site, but not on this tab ({rows.length})</SectionLabel>
      <p className="text-[11.5px] leading-relaxed text-ink-2">
        nfInvReady needs a supplier, a due date and a comment before an invoice can be paid. Production lists these
        only in the Explorer, whose form writes just the field you fill.
      </p>
      <ul className="mt-2 flex flex-col">
        {rows.map((r) => (
          <FixRow key={r.key} inv={r} state={state} suppliers={suppliers} send={send} />
        ))}
      </ul>
    </section>
  );
}

function FixRow({
  inv,
  state,
  suppliers,
  send,
}: {
  inv: Inv;
  state: PaymentsState;
  suppliers: string[];
  send: TabProps["send"];
}) {
  const id = React.useId();
  const site = siteOf(state.config, inv.siteCode);
  const needs = { supplier: inv.supplier === "", due: inv.due === null, comment: inv.comment === "" };
  const [supplier, setSupplier] = React.useState("");
  const [due, setDue] = React.useState(addDays(state.config.today, 14));
  const [comment, setComment] = React.useState("");
  const ready =
    (!needs.supplier || supplier !== "") && (!needs.due || due !== "") && (!needs.comment || comment.trim() !== "");

  function write() {
    send({
      type: "explorerWrite",
      key: inv.key,
      supplier: needs.supplier ? supplier : null,
      due: needs.due ? due : null,
      comment: needs.comment ? comment.trim() : null,
    });
  }

  return (
    <li className="flex flex-col gap-2 border-t border-line py-2.5 first:border-t-0 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <SiteCode code={inv.siteCode} name={site.name} />
          <span className="break-words text-xs text-ink">{inv.name}</span>
        </div>
        <div className="mt-0.5 text-[11px] font-medium text-neg">{missingFields(inv).join(", ")}</div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {needs.supplier ? (
          <label className="flex flex-col gap-1 text-[11px] text-ink-2" htmlFor={`${id}-sup`}>
            Supplier
            <select id={`${id}-sup`} className={INPUT} value={supplier} onChange={(e) => setSupplier(e.target.value)}>
              <option value="">Pick a supplier</option>
              {suppliers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {needs.due ? (
          <label className="flex flex-col gap-1 text-[11px] text-ink-2" htmlFor={`${id}-due`}>
            Due Date
            <input id={`${id}-due`} type="date" className={INPUT} value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
        ) : null}
        {needs.comment ? (
          <label className="flex flex-col gap-1 text-[11px] text-ink-2" htmlFor={`${id}-cmt`}>
            Approval Comment
            <input
              id={`${id}-cmt`}
              className={cn(INPUT, "w-48")}
              value={comment}
              maxLength={255}
              placeholder="What it is for"
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
        ) : null}
        <Button variant="outline" className={BTN} disabled={!ready} onClick={write}>
          <PenLine aria-hidden />
          Write
        </Button>
      </div>
    </li>
  );
}
