/**
 * Invoice Filer's 2 am check, as one night on an invented accounts mailbox. In production a Power
 * Automate flow sends each new PDF to Azure AI Document Intelligence, then hands what it read, the
 * PO book log and the newest rows of the Invoices list to an Office Script that decides each file.
 * Here the readings are precomputed and the script is ./logic.ts, a port of the production rules;
 * nothing moves, as in shadow mode.
 *
 * ./data.ts is the invented night. The tabs are ./Inbox.tsx (with ./FileDetail.tsx),
 * ./InvoicesList.tsx and ./BookLog.tsx; ./RunPanel.tsx runs the check.
 */

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { BOOKS, DAYS, EARLIER, INBOX, isEdited, parseEdit, runTonight, type Day, type Editable, type Edits } from "./data";
import { BTN, FOCUS_RING, Figure, Tabs, panelId, tabId, type TabDef } from "./controls";
import { verdictOf, type Verdict } from "./verdict";
import RunPanel from "./RunPanel";
import Inbox from "./Inbox";
import InvoicesList from "./InvoicesList";
import BookLog from "./BookLog";
import { poFieldId } from "./FileDetail";
import type { Ran, TabId } from "./types";

// The day and every copy as it would print: two inboxes with the same signature run the same.
function signatureOf(dayId: Day["id"], edits: Edits): string {
  const copies = INBOX.map((f) => {
    const typed = edits[f.id];
    if (!typed || !isEdited(f, typed)) return null;
    const parsed = parseEdit(typed);
    return parsed.printed ?? typed;
  });
  return JSON.stringify([dayId, copies]);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function InvoiceFilerDemo() {
  const idBase = React.useId();
  const [dayId, setDayId] = React.useState<Day["id"]>("18");
  const [edits, setEdits] = React.useState<Edits>({});
  const [runs, setRuns] = React.useState<{ last: Ran | null; before: Ran | null }>({ last: null, before: null });
  const [refusal, setRefusal] = React.useState("");
  const [tab, setTab] = React.useState<TabId>("inbox");
  const [selected, setSelected] = React.useState(1);
  const [focusOn, setFocusOn] = React.useState<{ file: number } | null>(null);
  const [resetKey, setResetKey] = React.useState(0);

  const day = DAYS.find((d) => d.id === dayId) ?? DAYS[0];
  const signature = signatureOf(dayId, edits);
  const { last, before } = runs;
  const stale = last !== null && last.signature !== signature;

  // A visitor sent to a resent copy lands in its PO field, once the inbox shows it.
  React.useEffect(() => {
    if (focusOn) document.getElementById(poFieldId(idBase, focusOn.file))?.focus();
  }, [focusOn, idBase]);

  function run() {
    for (const f of INBOX) {
      const typed = edits[f.id];
      const parsed = f.edit && typed ? parseEdit(typed) : null;
      if (parsed && !parsed.printed) {
        setRefusal(`${f.name} can't be read as typed. ${parsed.problem}`);
        return;
      }
    }
    const { readings, night } = runTonight(day, edits);
    setRuns((r) => ({ last: { n: (r.last?.n ?? 0) + 1, day, readings, night, signature }, before: r.last }));
    setRefusal("");
  }

  function edit(id: number, value: Editable | null) {
    setEdits((e) => {
      const next = { ...e };
      if (value === null) delete next[id];
      else next[id] = value;
      return next;
    });
    setRefusal("");
  }

  function tryCopy(file: number) {
    setTab("inbox");
    setSelected(file);
    setFocusOn({ file });
  }

  function reset() {
    setDayId("18");
    setEdits({});
    setRuns({ last: null, before: null });
    setRefusal("");
    setTab("inbox");
    setSelected(1);
    setFocusOn(null);
    setResetKey((k) => k + 1);
  }

  const rows = last?.night.rows ?? [];
  const count = (v: Verdict) => rows.filter((r) => verdictOf(r.Filing) === v).length;
  const repeats = rows.filter((r) => r.Filing === "Repeat").length;
  const replacing = rows.filter((r) => r.SameAs !== "" && r.Filing !== "Repeat" && r.Filing !== "Replaced").length;
  const figure = (n: number) => (last ? n : <span className="font-normal text-ink-3">not run</span>);

  const tabs: TabDef[] = [
    { id: "inbox", label: "Inbox", count: INBOX.length },
    { id: "list", label: "Invoices list", count: EARLIER.length + rows.length },
    { id: "books", label: "PO book log", count: BOOKS.length },
  ];

  return (
    <div className="@container flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-serif text-lg leading-tight text-ink">The accounts mailbox, {day.label}</div>
          <div className="mt-0.5 font-mono text-[10.5px] text-ink-3">
            {INBOX.length} PDFs · checked at {day.runLabel} · shadow mode, nothing moves
          </div>
        </div>
        <Button variant="ghost" className={BTN} onClick={reset}>
          <RotateCcw aria-hidden />
          Reset the night
        </Button>
      </div>

      <RunPanel dayId={dayId} onDay={setDayId} onRun={run} last={last} stale={stale} refusal={refusal} onTry={tryCopy} />

      <div
        className={cn(
          "grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-line bg-surface px-4 py-3 @md:grid-cols-3 @2xl:grid-cols-5",
          stale && "opacity-60"
        )}
      >
        <Figure label="Files read" value={figure(rows.length)} hint={last ? `from ${last.day.label}` : `${INBOX.length} in the inbox`} />
        <Figure label="Would file" value={figure(count("file"))} hint="by their PO alone" />
        <Figure label="Waiting" value={figure(count("wait"))} hint="for the accounts team" />
        <Figure
          label="Copies"
          value={figure(rows.filter((r) => r.SameAs !== "").length)}
          hint={last ? `${plural(repeats, "repeat", "repeats")}, ${replacing} replacing an earlier copy` : "repeats and later copies"}
        />
        <Figure label="Set aside" value={figure(count("aside"))} hint="not invoices" />
      </div>

      <Tabs tabs={tabs} value={tab} onChange={(id) => setTab(id as TabId)} label="What the check reads and writes" idBase={idBase} />

      <div
        key={`${tab}-${resetKey}`}
        role="tabpanel"
        id={panelId(idBase, tab)}
        aria-labelledby={tabId(idBase, tab)}
        tabIndex={0}
        className={cn("min-h-[20rem] rounded-lg", FOCUS_RING)}
      >
        {tab === "inbox" ? (
          <Inbox
            idBase={idBase}
            day={day}
            last={last}
            before={before}
            stale={stale}
            edits={edits}
            selected={selected}
            onSelect={setSelected}
            onEdit={edit}
          />
        ) : null}
        {tab === "list" ? <InvoicesList last={last} stale={stale} /> : null}
        {tab === "books" ? <BookLog /> : null}
      </div>

      <p className="font-mono text-[11px] leading-relaxed text-ink-3">
        Synthetic mailbox, sites, PO books, people, suppliers and invoices throughout, with the day fixed at Wed 18 Nov 2026 (or
        Thu 19 Nov). The rules are ported from the production Office Script under its own names, not imitated, and were checked
        against the production functions&rsquo; own output on 2,522 runs of this inbox: checkInvoice and decide (a PO is looked
        for in the PO field, then in handwriting, then after a label like Your order, then after a plain Reference only if the log
        has it; five digits with no D could be paper or digital; a shared, guessed or missing book waits), fileOrWait (what
        isn&rsquo;t an invoice is set aside first; an invoice files itself only by a PO in a book confirmed as one site&rsquo;s,
        into the holder&rsquo;s folder where a site files by person), monthFolder (a month closes on the 19th of the next),
        supplier matching weighted by rare words, keyRow&rsquo;s two fingerprints, and sortRepeats (a statement that adds up to
        the night&rsquo;s invoices is set aside; the same text is a repeat; a later copy replaces one still waiting, and takes a
        forwarded one&rsquo;s place only if its PO, total or date changed). The notes are production&rsquo;s own wording,
        except for dates (21 Oct 2026, not 21/10/2026), one dash made a comma and a line about tables dropped. Precomputed: what Azure AI Document Intelligence&rsquo;s
        prebuilt-invoice model reads from each PDF, as it is a cloud service. Simulated: the Power Automate flow around the
        script, which here moves nothing, as in shadow mode. Left out: PO forms scanned in with an invoice, PO numbers in table
        headings, rego renewal notices, files the reader turns down, and the names files are filed under.
      </p>
    </div>
  );
}
