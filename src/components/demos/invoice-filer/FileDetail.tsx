/* One file in full: what the check did with it and why, its two fingerprints, what Document
   Intelligence read from it, and the rules in the order they ran. A resent copy can be changed
   here, to see the check decide again. */

import * as React from "react";
import { ChevronLeft, ChevronRight, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { EARLIER, INBOX, editableFrom, isEdited, parseEdit, type Day, type Editable, type InboxFile } from "./data";
import { NUMBER_SURE, dayMonthYear, poName, type AnalyzeResult, type EarlierRow, type FileTrace, type InvoiceRow } from "./logic";
import { BTN, FOCUS_RING, REVEAL, SectionLabel, fieldClass } from "./controls";
import { KINDS, VerdictPill, asideKind, landingShort, money, refOf, sameOutcome, siteName, verdictLabel, verdictOf, waitShort } from "./verdict";
import type { Ran } from "./types";

/** The id of a resent copy's PO input, so the page can take a visitor straight to it. */
export const poFieldId = (idBase: string, file: number) => `${idBase}-po-${file}`;

interface Props {
  idBase: string;
  file: InboxFile;
  day: Day;
  last: Ran | null;
  before: Ran | null;
  stale: boolean;
  typed: Editable | undefined;
  onEdit: (value: Editable | null) => void;
  onStep: (to: number) => void;
}

export default function FileDetail({ idBase, file, day, last, before, stale, typed, onEdit, onStep }: Props) {
  const index = file.id - 1;
  const row = last?.night.rows[index] ?? null;
  const trace = last?.night.traces[index] ?? null;
  const prior = before?.night.rows[index] ?? null;
  // A resent copy shows what it prints as typed; until the typing reads as a copy, as it was sent.
  const parsed = file.edit && typed ? parseEdit(typed) : null;
  const reading = file.edit && parsed?.printed ? file.edit.print(parsed.printed) : file.reading;
  const heading = `${idBase}-file-${file.id}`;

  return (
    <section aria-labelledby={heading} className="flex min-w-0 flex-col gap-3.5 rounded-lg border border-line bg-elevated px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={heading} className="break-words text-[13px] font-semibold leading-snug text-ink">
            {file.name}
          </h3>
          <p className="mt-0.5 font-mono text-[10.5px] text-ink-3">
            #{file.id} of {INBOX.length} · arrived {file.time} {day.label}
            {file.edit ? " · a resent copy" : ""}
          </p>
        </div>
        <div className="flex shrink-0 gap-0.5">
          <Button variant="ghost" className="size-7 p-0" aria-label="Previous file" disabled={file.id <= 1} onClick={() => onStep(file.id - 1)}>
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="ghost" className="size-7 p-0" aria-label="Next file" disabled={file.id >= INBOX.length} onClick={() => onStep(file.id + 1)}>
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>

      {row && last ? (
        // Dimmed on a wrapper: the entrance animation holds its end state, which would win over an opacity of its own.
        <div className={cn(stale && "opacity-60")}>
          <Outcome key={last.n} row={row} prior={prior} stale={stale} n={last.n} priorN={before?.n ?? 0} />
        </div>
      ) : (
        <p className="text-xs text-ink-3">Not checked yet. Run tonight&rsquo;s check to see what it does with this file.</p>
      )}

      {file.edit ? <CopyEditor idBase={idBase} file={file} typed={typed} onEdit={onEdit} /> : null}

      {row && trace && last ? <Fingerprints row={row} index={index} kind={trace.kind} last={last} stale={stale} /> : null}

      <WhatWasRead reading={reading} row={stale ? null : row} />

      {row && trace ? <Trace key={file.id} row={row} trace={trace} /> : null}
    </section>
  );
}

// ---------------------------------------------------------------------------------------
// What the check does with it
// ---------------------------------------------------------------------------------------

function Outcome({ row, prior, stale, n, priorN }: { row: InvoiceRow; prior: InvoiceRow | null; stale: boolean; n: number; priorN: number }) {
  return (
    <div className={cn("flex flex-col gap-1.5", REVEAL)}>
      <SectionLabel className="mb-0">
        What run {n} does with it{stale ? ", before your changes" : ""}
      </SectionLabel>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <VerdictPill filing={row.Filing} />
        <Landing row={row} />
      </div>
      <p className="font-mono text-[11px] leading-relaxed text-ink-2">{row.FilingNote}</p>
      {verdictOf(row.Filing) === "file" ? (
        <p className="text-[11px] leading-snug text-ink-3">Its row says Auto. In shadow mode nothing moves, so this is where it would have gone.</p>
      ) : null}
      {prior && !sameOutcome(prior, row) ? (
        <p className="text-[11px] leading-snug text-ink-3">
          <span className="font-medium text-brand-700">Changed.</span> Run {priorN} said {verdictLabel(prior.Filing).toLowerCase()}, {landingShort(prior)}.
        </p>
      ) : null}
      <div className="mt-1 text-[11px] leading-relaxed">
        <span className="text-ink-3">PO check </span>
        <span className="rounded bg-sunken px-1 py-px font-mono text-[10.5px] text-ink">{row.Status}</span>{" "}
        <span className="font-mono text-ink-2">{row.Explanation}</span>
      </div>
    </div>
  );
}

// The words after the pill, so the two read as one line: "Would file to Kelvanna Downs (KLD), ...".
function Landing({ row }: { row: InvoiceRow }) {
  switch (verdictOf(row.Filing)) {
    case "file":
      return (
        <span className="text-xs text-ink">
          to {siteName(row.FileTo)} ({row.FileTo}), folder <span className="font-mono text-[11px]">{row.FileFolder}</span>
        </span>
      );
    case "wait":
      return <span className="text-xs text-ink-2">for the accounts team: {waitShort(row)}</span>;
    case "repeat":
      return <span className="text-xs text-ink-2">of {refOf(row.SameAs)}, never filed</span>;
    case "replaced":
      return <span className="text-xs text-ink-2">by {refOf(row.SameAs)}, a later copy</span>;
    case "aside": {
      const kind = asideKind(row.FilingNote);
      return <span className="text-xs text-ink-2">{kind === "not an invoice" ? "as not an invoice" : "as a " + kind}</span>;
    }
  }
}

// ---------------------------------------------------------------------------------------
// A resent copy, as the visitor types it
// ---------------------------------------------------------------------------------------

function CopyEditor({ idBase, file, typed, onEdit }: { idBase: string; file: InboxFile; typed: Editable | undefined; onEdit: (value: Editable | null) => void }) {
  const ids = { total: React.useId(), date: React.useId(), problem: React.useId() };
  if (!file.edit) return null;
  const sent = editableFrom(file.edit.start);
  const value = typed ?? sent;
  const parsed = parseEdit(value);
  const bad = parsed.printed ? null : parsed;
  const earlier = EARLIER.find((l) => l.row.ID === file.edit?.earlier);
  const set = (patch: Partial<Editable>) => onEdit({ ...value, ...patch });

  return (
    <fieldset className="min-w-0 rounded-lg border border-brand-line bg-brand-tint/40 px-3 pb-3 pt-1.5">
      <legend className="px-1 text-xs font-medium text-brand-700">Change what this copy prints</legend>
      {earlier ? (
        <p className="text-[11px] leading-relaxed text-ink-2">
          A later copy of row {earlier.row.ID}, {earlier.row.Title}, read {earlier.readOn}: {describe(earlier.row)}.{" "}
          {earlier.row.Filing === "Auto"
            ? "A copy of an invoice already forwarded takes its place only if its PO, total or date changed; otherwise it is a repeat."
            : "A later copy replaces one still waiting, whatever changed."}
        </p>
      ) : null}
      <div className="mt-2.5 flex flex-wrap items-end gap-2.5">
        <label className="flex flex-col gap-1 text-[11px] text-ink-2">
          PO printed
          <input
            id={poFieldId(idBase, file.id)}
            type="text"
            value={value.po}
            placeholder="none"
            maxLength={14}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => set({ po: e.target.value })}
            className={cn(fieldClass, "w-24")}
          />
        </label>
        <label htmlFor={ids.total} className="flex flex-col gap-1 text-[11px] text-ink-2">
          Total
          <input
            id={ids.total}
            type="text"
            inputMode="decimal"
            value={value.total}
            maxLength={12}
            autoComplete="off"
            aria-invalid={bad?.field === "total"}
            aria-describedby={bad?.field === "total" ? ids.problem : undefined}
            onChange={(e) => set({ total: e.target.value })}
            className={cn(fieldClass, "w-28 text-right")}
          />
        </label>
        <label htmlFor={ids.date} className="flex flex-col gap-1 text-[11px] text-ink-2">
          Invoice date
          <input
            id={ids.date}
            type="date"
            min="2026-07-01"
            max="2027-06-30"
            value={value.date}
            aria-invalid={bad?.field === "date"}
            aria-describedby={bad?.field === "date" ? ids.problem : undefined}
            onChange={(e) => set({ date: e.target.value })}
            className={cn(fieldClass, "w-36")}
          />
        </label>
        <Button variant="ghost" className={BTN} disabled={!isEdited(file, typed)} onClick={() => onEdit(null)}>
          <Undo2 aria-hidden />
          Put back as sent
        </Button>
      </div>
      {bad ? (
        <p id={ids.problem} className="mt-2 flex items-start gap-1.5 text-[11px] text-neg">
          <X className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {bad.problem}
        </p>
      ) : null}
    </fieldset>
  );
}

// An earlier row in a line: PO 41020, $2,315.40, dated 29 Oct 2026, forwarded to KLD.
function describe(row: EarlierRow): string {
  const po = row.PONumber !== null ? "PO " + poName(row.PONumber) : "no PO";
  const date = row.InvoiceDate ? "dated " + dayMonthYear(row.InvoiceDate.substring(0, 10)) : "no date read";
  const where = row.Filing === "Auto" ? "forwarded to " + row.FileTo : row.Filing.toLowerCase();
  return [po, money(row.Total), date, where].join(", ");
}

// ---------------------------------------------------------------------------------------
// Its two fingerprints, and what else shares them
// ---------------------------------------------------------------------------------------

function Fingerprints({ row, index, kind, last, stale }: { row: InvoiceRow; index: number; kind: string; last: Ran; stale: boolean }) {
  const same = sharedKeys(last, index);
  // The file as that run read it, which a copy typed since may no longer match.
  const reading = last.readings[index]?.reading ?? null;
  return (
    <div className={cn(stale && "opacity-60")}>
      <SectionLabel>Its two fingerprints (keyRow)</SectionLabel>
      <dl className="flex flex-col gap-2 text-[11px] leading-snug">
        <div>
          <dt className="text-ink-3">contentKey, from the text read: the same text gives the same key</dt>
          <dd className="break-all font-mono text-ink">{row.ContentKey || "none"}</dd>
          {same.content.length > 0 ? <dd className="mt-0.5 text-ink-2">Same as {same.content.join("; ")}</dd> : null}
        </div>
        <div>
          <dt className="text-ink-3">invoiceKey, its kind, supplier and number</dt>
          <dd className="break-all font-mono text-ink">{row.InvoiceKey || "none"}</dd>
          {!row.InvoiceKey ? (
            <dd className="mt-0.5 text-ink-2">{noInvoiceKey(kind, reading)}</dd>
          ) : same.invoice.length > 0 ? (
            <dd className="mt-0.5 text-ink-2">Same as {same.invoice.join("; ")}</dd>
          ) : null}
        </div>
      </dl>
    </div>
  );
}

// Every other row, tonight's or an earlier night's, with the same key as this one.
function sharedKeys(last: Ran, index: number): { content: string[]; invoice: string[] } {
  const row = last.night.rows[index];
  const content: string[] = [];
  const invoice: string[] = [];
  if (!row) return { content, invoice };
  const check = (name: string, contentKey: string, invoiceKey: string) => {
    if (row.ContentKey && contentKey === row.ContentKey) content.push(name);
    if (row.InvoiceKey && invoiceKey === row.InvoiceKey) invoice.push(name);
  };
  for (const l of EARLIER) check(`row ${l.row.ID}, ${l.row.Title}`, l.row.ContentKey, l.row.InvoiceKey);
  last.night.rows.forEach((r, j) => {
    if (j !== index) check(`#${j + 1}, ${r.Title}`, r.ContentKey, r.InvoiceKey);
  });
  return { content, invoice };
}

// Why a file has no invoiceKey, as invoiceKey's own conditions give it.
function noInvoiceKey(kind: string, reading: AnalyzeResult | null): string {
  if (kind !== "invoice" && kind !== "credit") return "None: only an invoice or a credit note has one.";
  const id = reading?.documents?.[0]?.fields?.["InvoiceId"];
  const number = id?.content ?? "";
  if (!number) return "None: no invoice number was read, so only its text can show it is a copy.";
  if (id?.confidence !== undefined && id.confidence < NUMBER_SURE) {
    return `None: its number, ${number}, was read only ${Math.round(id.confidence * 100)}% sure, under the ${Math.round(NUMBER_SURE * 100)}% a key needs. Only its text can show it is a copy.`;
  }
  return "None.";
}

// ---------------------------------------------------------------------------------------
// What Document Intelligence read (precomputed)
// ---------------------------------------------------------------------------------------

function WhatWasRead({ reading, row }: { reading: AnalyzeResult; row: InvoiceRow | null }) {
  const fields = reading.documents?.[0]?.fields ?? {};
  const read = (name: string): string => fields[name]?.content ?? "";
  const sure = (name: string): string => {
    const c = fields[name]?.confidence;
    return c === undefined ? "" : `, ${Math.round(c * 100)}% sure`;
  };
  const date = (name: string): string => {
    const d = fields[name]?.valueDate;
    return d ? dayMonthYear(d) : "";
  };
  const place = (name: string): string => [read(name + "Recipient"), read(name).split("\n")[0] ?? ""].filter(Boolean).join(", ");
  const content = reading.content ?? "";
  const hand = (reading.styles ?? [])
    .filter((s) => s.isHandwritten)
    .flatMap((s) => (s.spans ?? []).map((sp) => content.substring(sp.offset, sp.offset + sp.length)));

  const items: [string, React.ReactNode][] = [
    [
      "Supplier",
      read("VendorName") ? (
        <>
          {read("VendorName")}
          {row?.Supplier ? <span className="text-ink-3">, on our list as {row.Supplier}</span> : null}
        </>
      ) : (
        "none read"
      ),
    ],
    ["Invoice no.", read("InvoiceId") ? read("InvoiceId") + sure("InvoiceId") : "none read"],
    ["PO field", read("PurchaseOrder") ? read("PurchaseOrder") + sure("PurchaseOrder") : "empty"],
    ["Total", money(fields["InvoiceTotal"]?.valueCurrency?.amount)],
    ["Invoice date", date("InvoiceDate") || "none read"],
    ["Due date", date("DueDate") || (read("PaymentTerm") ? "not printed; terms " + read("PaymentTerm") : "not printed")],
  ];
  if (place("ShippingAddress")) items.push(["Ship to", place("ShippingAddress")]);
  if (place("ServiceAddress")) items.push(["Site", place("ServiceAddress")]);
  if (hand.length > 0) items.push(["Handwritten", hand.join(", ")]);
  if (row) items.push(["Addresses name", row.AddressSite ? `${row.AddressSite}, a suggestion for the accounts team only` : "no site"]);

  const lines = content.split("\n").length;
  return (
    <div>
      <SectionLabel>What Document Intelligence read, precomputed</SectionLabel>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[11px] leading-snug">
        {items.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="text-ink-3">{label}</dt>
            <dd className="break-words text-ink">{value}</dd>
          </React.Fragment>
        ))}
      </dl>
      <details className="mt-2">
        <summary className={cn("w-fit cursor-pointer rounded text-[11px] font-medium text-ink-2 hover:text-ink", FOCUS_RING)}>
          The text read, {lines} lines
        </summary>
        <pre className="mt-1.5 whitespace-pre-wrap break-words rounded-md border border-line bg-surface px-3 py-2 font-mono text-[10.5px] leading-relaxed text-ink-2">
          {content}
        </pre>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------------------------------
// The rules in the order they ran
// ---------------------------------------------------------------------------------------

type Filed = FileTrace["filed"];

function filingText(f: Filed): string {
  return "Filing " + f.filing + (f.fileTo ? ", " + f.fileTo + " " + f.fileFolder : "") + ". " + f.note;
}

function Trace({ row, trace }: { row: InvoiceRow; trace: FileTrace }) {
  const final: Filed = { filing: row.Filing, fileTo: row.FileTo, fileFolder: row.FileFolder, note: row.FilingNote };
  const sorted = filingText(final) !== filingText(trace.filed);
  const steps: [string, React.ReactNode][] = [
    [
      "checkInvoice",
      <>
        <span className="rounded bg-sunken px-1 py-px text-ink">{trace.decided.status}</span> {trace.decided.explanation}
      </>,
    ],
    ["fileOrWait", <>Reads it as {KINDS[trace.kind] ?? trace.kind}. {filingText(trace.filed)}</>],
    ["keyRow", <>contentKey {trace.keyed.contentKey || "none"}, invoiceKey {trace.keyed.invoiceKey || "none"}.</>],
    [
      "sortRepeats",
      sorted ? (
        <>Changes it. {filingText(final)}</>
      ) : (
        <>Finds no copy of it, tonight or in the list, and nothing for it to settle: it stays as it was.</>
      ),
    ],
  ];
  return (
    <details className="rounded-lg border border-line bg-surface">
      <summary className={cn("cursor-pointer rounded-lg px-3 py-2 text-[11px] font-medium text-ink-2 hover:text-ink", FOCUS_RING)}>
        How the check got there, rule by rule
      </summary>
      <ol className="flex flex-col gap-2 border-t border-line px-3 py-2.5">
        {steps.map(([fn, what], i) => (
          <li key={fn} className="grid grid-cols-[1.1rem_minmax(0,1fr)] gap-x-1.5 text-[11px] leading-relaxed">
            <span className="tnum font-mono text-ink-3">{i + 1}</span>
            <span className="min-w-0 break-words">
              <span className="font-mono font-medium text-ink">{fn}</span>{" "}
              <span className="font-mono text-ink-2">{what}</span>
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}
