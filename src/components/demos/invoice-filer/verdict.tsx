/* How a row's filing reads on the page: its pill, the few words beside it in the list, and
   names, money and kinds in plain words. Presentation only: the rules are in logic.ts. */

import { Ban, Copy, FolderInput, Hourglass, Replace, type LucideIcon } from "lucide-react";
import { NOT_INVOICE, SITES, dollars, type InvoiceRow } from "./logic";
import { EARLIER, INBOX } from "./data";
import { Pill, type PillTone } from "./controls";

export type Verdict = "file" | "wait" | "repeat" | "replaced" | "aside";

/** The script marks a file that files itself Auto. In shadow mode nothing moves, so the page
    says where it would have gone: "Would file". */
export function verdictOf(filing: string): Verdict {
  switch (filing) {
    case "Auto":
      return "file";
    case "Repeat":
      return "repeat";
    case "Replaced":
      return "replaced";
    case NOT_INVOICE:
      return "aside";
    default:
      return "wait";
  }
}

const VERDICTS: Record<Verdict, { label: string; tone: PillTone; Icon: LucideIcon }> = {
  file: { label: "Would file", tone: "done", Icon: FolderInput },
  wait: { label: "Waiting", tone: "wait", Icon: Hourglass },
  repeat: { label: "Repeat", tone: "copy", Icon: Copy },
  replaced: { label: "Replaced", tone: "copy", Icon: Replace },
  aside: { label: "Set aside", tone: "aside", Icon: Ban },
};

export function verdictLabel(filing: string): string {
  return VERDICTS[verdictOf(filing)].label;
}

/** The verdict as a pill: a word and an icon, never colour alone. */
export function VerdictPill({ filing }: { filing: string }) {
  const v = VERDICTS[verdictOf(filing)];
  return (
    <Pill tone={v.tone}>
      <v.Icon className="size-3" aria-hidden />
      {v.label}
    </Pill>
  );
}

export function siteName(code: string): string {
  return SITES.find((s) => s.code === code)?.name ?? code;
}

/** A file or row a note names, as the page refers to it: #5 tonight, row 3117 from an earlier night. */
export function refOf(title: string): string {
  const file = INBOX.find((f) => f.name === title);
  if (file) return "#" + file.id;
  const listed = EARLIER.find((l) => l.row.Title === title);
  return listed ? "row " + listed.row.ID : title;
}

/** What a set-aside file is, read off its note, the way the run's own summary counts them. */
export function asideKind(note: string): string {
  if (note.startsWith("A statement")) return "statement";
  if (note.startsWith("A payment advice")) return "payment advice";
  if (note.startsWith("A remittance advice")) return "remittance advice";
  if (note.startsWith("A reminder")) return "reminder";
  if (note.startsWith("A receipt")) return "receipt";
  return "not an invoice";
}

// What decide's verdict means for a file that waits, in a few words for the list.
const WAITS: { [status: string]: string } = {
  "No PO found": "no PO on it",
  "Not in PO log": "PO not in the log",
  Ambiguous: "POs for two sites",
  "Paper or digital": "paper or digital PO",
  "Book has no single site": "book shared by sites",
  Flagged: "book marked missing",
};

export function waitShort(row: InvoiceRow): string {
  if (row.FilingNote.includes("so it waits:") || (row.Status === "Book found" && row.SiteConfirmed)) return "no person folder";
  if (row.Status === "Book found") return "site only guessed";
  return WAITS[row.Status] ?? row.Status.toLowerCase();
}

/** Where a row would land, or why it doesn't, in a few words. */
export function landingShort(row: InvoiceRow): string {
  switch (verdictOf(row.Filing)) {
    case "file":
      return row.FileTo + ", " + row.FileFolder;
    case "wait":
      return waitShort(row);
    case "repeat":
      return "repeats " + refOf(row.SameAs);
    case "replaced":
      return "replaced by " + refOf(row.SameAs);
    case "aside":
      return asideKind(row.FilingNote);
  }
}

/** Two rows that say the same thing: the page marks a file whose outcome changed between runs. */
export function sameOutcome(a: InvoiceRow, b: InvoiceRow): boolean {
  return a.Filing === b.Filing && a.FileTo === b.FileTo && a.FileFolder === b.FileFolder && a.FilingNote === b.FilingNote;
}

/** An amount as the page shows it, a credit with its minus sign in front: -$214.50. */
export function money(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "none read";
  return amount < 0 ? "-" + dollars(-amount) : dollars(amount);
}

/** documentKind's answer in words. */
export const KINDS: { [kind: string]: string } = {
  invoice: "an invoice",
  credit: "a credit note",
  statement: "a statement",
  advice: "a payment or remittance advice",
  reminder: "a reminder about a bill",
  receipt: "a receipt for a payment",
  other: "not a bill of any kind",
};
