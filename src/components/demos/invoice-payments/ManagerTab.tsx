/* Manager approval: every ready invoice whose comment starts with a manager's bracket (nfInvManager),
   waiting first, then approved, then rejected. A waiting one cannot be ticked: open it to play the
   manager's answer (simulated: in production they answer in Outlook or Teams and the flow writes it) or
   to override the request by hand (btn_OverYesMgr). The answered ones can be marked for payment
   (btn_MarkToPayMgr) or, if rejected, sent again (btn_AskManagerMgr). */

import * as React from "react";
import { ArrowRightLeft, Check, Clock, Hourglass, Undo2, UserCheck, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  aud,
  canAskAgain,
  isDirect,
  markToPayAsks,
  mgrState,
  nfMgrApprTag,
  nfDirApprTag,
  nfMgrPeople,
  nfMgrRejTag,
  nfToPay,
  overrideComment,
  selectableOnManager,
  siteOf,
  startsWith,
  type Config,
  type Inv,
  type MgrState,
} from "./logic";
import {
  BTN,
  CHECK,
  CommentText,
  Confirm,
  Due,
  INPUT,
  NameToggle,
  Panel,
  Pill,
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
} from "./controls";
import AskForm from "./AskForm";
import InvoiceDetail from "./InvoiceDetail";
import type { TabProps } from "./types";

function StatePill({ state }: { state: MgrState }) {
  if (state === "approved") {
    return (
      <Pill tone="pos">
        <Check aria-hidden />
        Approved
      </Pill>
    );
  }
  if (state === "rejected") {
    return (
      <Pill tone="neg">
        <X aria-hidden />
        Rejected
      </Pill>
    );
  }
  return (
    <Pill tone="wait">
      <Clock aria-hidden />
      Waiting
    </Pill>
  );
}

export default function ManagerTab({ state, v, send, result, goTo, open: openOnArrival }: TabProps) {
  const id = React.useId();
  const { config } = state;
  const rows = v.manager;
  const firstWaiting = rows.find((r) => mgrState(r.comment) === "waiting")?.key ?? null;
  const [sel, setSel] = React.useState<string[]>([]);
  const [open, setOpen] = React.useState<string | null>(openOnArrival ?? firstWaiting);
  const [asking, setAsking] = React.useState(false);
  const [confirmMark, setConfirmMark] = React.useState(false);

  const selected = sel.flatMap((k) => rows.filter((r) => r.key === k && selectableOnManager(r)));
  const n = selected.length;
  const toggle = (key: string) => setSel((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));
  const count = (s: MgrState) => rows.filter((r) => mgrState(r.comment) === s).length;

  function markToPay() {
    setConfirmMark(false);
    if (send({ type: "markToPay", keys: selected.map((s) => s.key), button: "btn_MarkToPayMgr" }).ok) setSel([]);
  }

  const hint = selected.some((s) => startsWith(s.comment, nfMgrRejTag))
    ? "A manager rejected one of these: it can be sent for approval again, and Mark for payment asks first."
    : selected.some((s) => startsWith(s.comment, nfMgrApprTag) || startsWith(s.comment, nfDirApprTag))
      ? "A manager has already approved one of these: it can be marked for payment, not sent for approval again."
      : `Marking stamps ${nfToPay} into Payment Details. Reversible from Awaiting batch.`;
  const rejectedSel = selected.filter((s) => startsWith(s.comment, nfMgrRejTag));

  return (
    <div className="flex flex-col gap-3">
      <Panel className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            className={BTN}
            disabled={n === 0}
            onClick={() => (markToPayAsks(selected) ? setConfirmMark(true) : markToPay())}
          >
            <ArrowRightLeft aria-hidden />
            Send {n > 0 ? `${n} ` : ""}to Awaiting batch
          </Button>
          <Button variant="outline" className={BTN} disabled={!canAskAgain(selected)} onClick={() => setAsking(true)}>
            <UserCheck aria-hidden />
            Send {n > 0 ? `${n} ` : ""}for manager approval
          </Button>
        </div>
        <p className="text-[11px] leading-relaxed text-ink-3">
          {count("waiting")} waiting, {count("approved")} approved, {count("rejected")} rejected
          {rows.some((r) => isDirect(r.comment)) ? `, ${rows.filter((r) => isDirect(r.comment)).length} direct` : ""}.
          Waiting ones cannot be ticked: open one to play the manager&rsquo;s answer or to override it. {hint}
        </p>
      </Panel>

      {confirmMark ? (
        <Confirm title="Rejected by a manager" yes="Yes, mark for payment" onYes={markToPay} onNo={() => setConfirmMark(false)}>
          {rejectedSel.length === 1 ? "A manager rejected the invoice below." : `A manager rejected the ${rejectedSel.length} invoices below.`}{" "}
          Mark {n === 1 ? "it" : `all ${n}`} for payment anyway?
          <ul className="mt-1 font-mono text-[11px] text-ink">
            {rejectedSel.map((s) => (
              <li key={s.key}>{s.name}</li>
            ))}
          </ul>
        </Confirm>
      ) : null}

      {asking && canAskAgain(selected) ? (
        <AskForm
          config={config}
          count={n}
          onCancel={() => setAsking(false)}
          onSend={(approver, note) => {
            if (send({ type: "askManager", keys: selected.map((s) => s.key), approver, note, button: "btn_AskYesMgr" }).ok) {
              setSel([]);
              setAsking(false);
            }
          }}
        />
      ) : null}

      <TabResult result={result} here="manager" goTo={goTo} />

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <caption className="sr-only">Invoices on Manager approval</caption>
          <thead>
            <tr>
              <th scope="col" className={cn(TH, "w-8")}>
                <span className="sr-only">Select</span>
              </th>
              <th scope="col" className={TH}>State</th>
              <th scope="col" className={TH}>Site</th>
              <th scope="col" className={TH}>Invoice file</th>
              <th scope="col" className={TH}>Manager</th>
              <th scope="col" className={TH}>Asked by</th>
              <th scope="col" className={TH}>Due</th>
              <th scope="col" className={THR}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr className={ROW}>
                <td colSpan={8} className="px-3 py-6 text-center text-xs text-ink-3">
                  No invoice is with a manager. Send one for approval from Approved.
                </td>
              </tr>
            ) : null}
            {rows.map((r) => {
              const st = mgrState(r.comment);
              const people = nfMgrPeople(r.comment);
              const isOpen = open === r.key;
              const detailId = `${id}-${r.key}`;
              const ticked = selected.some((s) => s.key === r.key);
              return (
                <React.Fragment key={r.key}>
                  <tr className={cn(ROW, ticked && "bg-brand-tint/50")}>
                    <td className={TD}>
                      {selectableOnManager(r) ? (
                        <input
                          type="checkbox"
                          className={CHECK}
                          checked={ticked}
                          onChange={() => toggle(r.key)}
                          aria-label={`Select ${r.key}, ${r.name}`}
                        />
                      ) : (
                        <span className="sr-only">Cannot be ticked</span>
                      )}
                    </td>
                    <td className={TD}>
                      <div className="flex flex-col items-start gap-1">
                        <StatePill state={st} />
                        {isDirect(r.comment) ? (
                          <Pill tone="outline">
                            <UserRound aria-hidden />
                            Direct
                          </Pill>
                        ) : null}
                      </div>
                    </td>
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
                      <div className="mt-0.5 pl-4 text-[11px] text-ink-3">{r.supplier}</div>
                    </td>
                    <td className={cn(TD, "whitespace-nowrap text-ink-2")}>{people.approver}</td>
                    <td className={cn(TD, "whitespace-nowrap text-ink-2")}>{people.requester}</td>
                    <td className={TD}>
                      <Due due={r.due} today={config.today} />
                    </td>
                    <td className={TDR}>{aud(r.amount)}</td>
                  </tr>
                  {isOpen ? (
                    <tr id={detailId} className="bg-elevated">
                      <td colSpan={8} className="px-3 pb-3 pt-1">
                        <InvoiceDetail inv={r} state={state} v={v}>
                          {st === "waiting" ? <WaitingTools key={r.comment} inv={r} send={send} config={config} /> : null}
                        </InvoiceDetail>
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

/** For a request still waiting: the manager's answer, played here, and the manual override. */
function WaitingTools({ inv, send, config }: { inv: Inv; send: TabProps["send"]; config: Config }) {
  const id = React.useId();
  const [answerNote, setAnswerNote] = React.useState("");
  const [overNote, setOverNote] = React.useState("");
  const direct = isDirect(inv.comment);
  const { approver } = nfMgrPeople(inv.comment);
  const preview = overrideComment(inv.comment, "batch", overNote, config.me, config.today);
  const previewBracket = preview.slice(0, preview.indexOf("]") + 1);

  return (
    <div className="grid gap-2.5 md:grid-cols-2">
      <div className="rounded-lg border border-dashed border-line-strong bg-surface px-3 py-2.5">
        <SectionLabel className="mb-1">The manager&rsquo;s answer, simulated</SectionLabel>
        <p className="text-[11.5px] leading-relaxed text-ink-2">
          In production {approver} answers in Outlook or Teams, and the {direct ? "FolderApproval" : "InvoiceApproval"}{" "}
          flow writes the answer over the bracket. Only the comment changes
          {direct ? ", and a yes also sets the status to Approved" : ""}.
        </p>
        <label className="mt-2 flex flex-col gap-1 text-[11px] text-ink-2" htmlFor={`${id}-ans`}>
          Manager&rsquo;s comment (optional)
          <input
            id={`${id}-ans`}
            className={INPUT}
            value={answerNote}
            maxLength={100}
            placeholder="fine to pay"
            onChange={(e) => setAnswerNote(e.target.value)}
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Button
            variant="outline"
            className={BTN}
            onClick={() => send({ type: "managerAnswer", key: inv.key, answer: "approved", note: answerNote })}
          >
            <Check aria-hidden />
            Approve
          </Button>
          <Button
            variant="outline"
            className={BTN}
            onClick={() => send({ type: "managerAnswer", key: inv.key, answer: "rejected", note: answerNote })}
          >
            <X aria-hidden />
            Reject
          </Button>
          {!direct ? (
            <Button variant="outline" className={BTN} onClick={() => send({ type: "approvalExpires", key: inv.key })}>
              <Hourglass aria-hidden />
              14 days pass
            </Button>
          ) : null}
        </div>
      </div>

      <div className="rounded-lg border border-line bg-surface px-3 py-2.5">
        <SectionLabel className="mb-1">Manual override</SectionLabel>
        <label className="flex flex-col gap-1 text-[11px] text-ink-2" htmlFor={`${id}-over`}>
          Comment (optional)
          <input
            id={`${id}-over`}
            className={INPUT}
            value={overNote}
            maxLength={100}
            placeholder="What the manager said, or why"
            onChange={(e) => setOverNote(e.target.value)}
          />
        </label>
        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-2">
          Send to Awaiting batch writes <CommentText text={previewBracket} className="font-mono text-[10.5px]" /> and{" "}
          {nfToPay} in one write. If {approver} answers later, nothing changes: the flows write only while their own
          bracket is there.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Button
            className={BTN}
            onClick={() => send({ type: "override", key: inv.key, mode: "batch", note: overNote })}
          >
            <ArrowRightLeft aria-hidden />
            Send to Awaiting batch
          </Button>
          <Button
            variant="outline"
            className={BTN}
            onClick={() => send({ type: "override", key: inv.key, mode: "back", note: "" })}
          >
            <Undo2 aria-hidden />
            {direct ? "Cancel the request" : "Send back to Approved"}
          </Button>
        </div>
      </div>
    </div>
  );
}
