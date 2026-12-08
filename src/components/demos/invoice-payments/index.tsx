/**
 * Invoice Payments, as one day in an accounts team: take what the sites approved into a payment batch,
 * through a manager when one must say yes, stamp the payment run and mark it paid.
 *
 * An invoice is a file in its business unit's SharePoint library, and which tab lists it is decided only by
 * five of its columns. Every control sends an Action to logic.run(), which either builds the JSON the
 * production button hands its flow and applies it, or refuses and writes nothing. The file never moves.
 *
 * ./logic.ts ports the production rules; ./data.ts is the invented group; each tab is its own file.
 */

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { INITIAL_STATE } from "./data";
import {
  aud,
  dayDate,
  figures,
  run,
  views,
  type Action,
  type Outcome,
  type PaymentsState,
  type TabId,
  type WriteLog,
} from "./logic";
import { BTN, FOCUS_RING, Figure, Tabs, type TabDef } from "./controls";
import DashboardTab from "./DashboardTab";
import ApprovedTab from "./ApprovedTab";
import ManagerTab from "./ManagerTab";
import AwaitingTab from "./AwaitingTab";
import PaidTab from "./PaidTab";
import PayloadPanel from "./PayloadPanel";
import LoadModel from "./LoadModel";
import type { TabProps } from "./types";

const PANELS: Record<TabId, (props: TabProps) => React.ReactNode> = {
  dashboard: DashboardTab,
  approved: ApprovedTab,
  manager: ManagerTab,
  awaiting: AwaitingTab,
  paid: PaidTab,
};

export default function InvoicePaymentsDemo() {
  const idBase = React.useId();
  const [state, setState] = React.useState<PaymentsState>(INITIAL_STATE);
  const [tab, setTab] = React.useState<TabId>("approved");
  /** The invoice to open when a tab is reached from a result's link. */
  const [open, setOpen] = React.useState<string | null>(null);
  /** The last outcome, shown on the tab whose control produced it. */
  const [result, setResult] = React.useState<{ tab: TabId; outcome: Outcome } | null>(null);
  const [write, setWrite] = React.useState<WriteLog | null>(null);
  const [resetKey, setResetKey] = React.useState(0);
  const v = React.useMemo(() => views(state), [state]);
  const f = figures(v);

  /** The one dispatch path: run the action, keep what it wrote, and show the outcome where it was asked. */
  const send = React.useCallback(
    (action: Action): Outcome => {
      const out = run(state, action);
      if (out.ok) {
        setState(out.state);
        setWrite(out.write);
      }
      setResult({ tab, outcome: out });
      return out;
    },
    [state, tab]
  );

  /** Opening Paid runs its queries the first time, and again after a write that asked for a reload
      (scr_Paid OnVisible, If(!varPaidLoaded, ...)). */
  function goTo(next: TabId, key: string | null = null) {
    if (next === "paid") setState((s) => (s.paidLoaded ? s : { ...s, paidLoaded: true }));
    setOpen(key);
    setTab(next);
  }

  function reset() {
    setState(INITIAL_STATE);
    setTab("approved");
    setOpen(null);
    setResult(null);
    setWrite(null);
    setResetKey((k) => k + 1);
  }

  const tabs: TabDef[] = [
    { id: "dashboard", label: "Dashboard", count: null },
    { id: "approved", label: "Approved", count: v.approved.length },
    { id: "manager", label: "Manager approval", count: v.manager.length },
    { id: "awaiting", label: "Awaiting batch", count: v.awaiting.length },
    { id: "paid", label: "Paid", count: state.paidLoaded ? v.paid.length : null },
  ];
  const Panel = PANELS[tab];
  const props: TabProps = {
    state,
    v,
    send,
    result: result?.tab === tab ? result.outcome : undefined,
    goTo,
    open,
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-serif text-lg leading-tight text-ink">Invoice Payments</div>
          <div className="mt-0.5 font-mono text-[10.5px] text-ink-3">
            {dayDate(state.config.today)} · {state.config.sites.length} business units · signed in as{" "}
            {state.config.me.name}
          </div>
        </div>
        <Button variant="ghost" className={BTN} onClick={reset}>
          <RotateCcw aria-hidden />
          Reset the day
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-line bg-surface px-4 py-3 md:grid-cols-4">
        <Figure label="Ready to pay" value={f.ready} hint="on Approved, across every site" />
        <Figure label="Total to pay" value={aud(f.total)} hint="Approved and Awaiting batch, invented amounts" />
        <Figure
          label="Awaiting batch"
          value={f.awaiting}
          hint={`${f.toNumber} to number, ${f.batched} batched, ${f.rejected} rejected`}
        />
        <Figure
          label="Overdue"
          value={f.overdue}
          alert={f.overdue > 0}
          hint={f.overdue > 0 ? "past the due date, on the Dashboard" : "nothing past its due date"}
        />
      </div>

      <Tabs
        tabs={tabs}
        value={tab}
        onChange={(id) => goTo(id)}
        idBase={idBase}
      />

      <div
        key={`${tab}-${resetKey}`}
        role="tabpanel"
        id={`${idBase}-panel-${tab}`}
        aria-labelledby={`${idBase}-tab-${tab}`}
        tabIndex={0}
        className={cn("min-h-[18rem] rounded-lg", FOCUS_RING)}
      >
        <Panel {...props} />
      </div>

      <PayloadPanel key={`payload-${resetKey}`} write={write} config={state.config} />

      <LoadModel key={`load-${resetKey}`} state={state} paidCount={v.paid.length} />

      <p className="font-mono text-[11px] leading-relaxed text-ink-3">
        Synthetic group, sites, suppliers, people, references and amounts throughout, with the day fixed at Thursday
        3 Dec 2026. Ported from the production Power Fx: the load&rsquo;s 12-field record keyed by site and ID;
        nfInvReady, nfInvApproved, nfInvManager, nfMgrPeople, nfBatchNos and nfSiteStats; the bracket tags and how a
        new request or a send-back strips the old ones; the buttons&rsquo; rules (Mark paid needs a run reference on
        every invoice, Mark rejected takes all or none, Send back asks first when a manager answered, a rejected one
        asks before it is marked for payment); and the body each button hands InvoiceUpdate. Simulated: SharePoint
        itself, as in-memory libraries that each body is merged into; the approval flows, whose manager answers and
        14-day expiry are buttons here; and the dollar amounts, which the production app does not read. The split
        bars are drawn by hand, as production draws them in SVG. Left out: the Explorer (only its write for a
        missing field is here) and Settings, the PDF preview and review mode, the batch email, Send back to Manager
        approval, the site, supplier and search filters, and Paid&rsquo;s split query for libraries near 2,000 rows.
      </p>
    </div>
  );
}
