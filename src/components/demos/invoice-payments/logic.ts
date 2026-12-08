/**
 * Invoice Payments, ported from the production app: a Power Apps canvas app (Power Fx) and the Power
 * Automate flows it calls. No React here, and no AI anywhere, in this file or in production.
 *
 * The app keeps no record of its own. An invoice is a file in its business unit's SharePoint library,
 * and which tab lists it is decided only by five of the file's columns: Payment (the status), Supplier,
 * Due Date, Approval Comment and Payment Details. Every button changes some of those labels through one
 * parameterised flow, InvoiceUpdate, and the file itself never moves.
 *
 * Sources, all in the production app's src/ folder:
 *   App.Formulas.pfx   the named formulas nfInvReady, nfInvApproved, nfInvManager, nfMgrPeople,
 *                      nfBatchNos and nfSiteStats, and the tags the approval brackets are built from
 *   App.OnStart.pfx    the load: one delegated query per site inside Concurrent, each row projected
 *                      to a 12-field record keyed SiteCode-ID
 *   scr_*.pa.yaml      the screens; each button's OnSelect is named where it is ported below
 *
 * Power Fx counts characters from 1, treats "" as blank, and its StartsWith and `in` ignore case while
 * Find does not. The helpers below keep those rules, so each port reads line for line against its
 * original.
 */

// ── Power Fx, as the ports need it ──────────────────────────────────────────

/** IsBlank: an empty text is blank too. */
export function isBlank(v: string | null | undefined): boolean {
  return v === null || v === undefined || v === "";
}

/** StartsWith, which ignores case. */
export function startsWith(text: string, start: string): boolean {
  return text.toLowerCase().startsWith(start.toLowerCase());
}

/** The `in` operator on text: a substring test that ignores case. */
export function textIn(needle: string, text: string): boolean {
  return text.toLowerCase().includes(needle.toLowerCase());
}

/** Find: the 1-based position of `needle` in `text`, or null (blank) when it is not there. */
export function find(needle: string, text: string): number | null {
  const i = text.indexOf(needle);
  return i < 0 ? null : i + 1;
}

/** Blank in arithmetic counts as 0, so Find(...) + 1 is 1 when nothing is found. */
function num(n: number | null): number {
  return n ?? 0;
}

/** Left: the first n characters; a blank or negative n gives "". */
export function left(text: string, n: number | null): string {
  return n === null || n <= 0 ? "" : text.slice(0, n);
}

/** Mid: from the 1-based position `start`, n characters, or to the end when n is left out. */
export function mid(text: string, start: number, n?: number): string {
  const from = Math.max(0, start - 1);
  return n === undefined ? text.slice(from) : text.slice(from, from + Math.max(0, n));
}

/** TrimEnds: spaces off both ends, none from the middle. */
export function trimEnds(text: string): string {
  return text.replace(/^ +| +$/g, "");
}

// ── The tags (App.Formulas.pfx) ─────────────────────────────────────────────

/** What Mark for payment stamps into Payment Details: on Awaiting batch, no run reference yet. */
export const nfToPay = "AWAITING BATCH";
/** Put in front of a run reference the accounting system rejected. */
export const nfRejTag = "[Rejected] ";

/* What the InvoiceApproval flow writes at the front of the Approval Comment. While the manager decides:
   "[Ruth Calloway's Approval needed, 01/12/2026, asked by Jo Ferris] ". Their answer replaces that
   bracket with "[Approved by Ruth Calloway, 02/12/2026, asked by Jo Ferris: comment] " or
   "[Rejected by ...] ". The app reads the state, the manager and who asked from those exact words. */
export const nfMgrNeeded = "'s Approval needed";
export const nfMgrApprTag = "[Approved by ";
export const nfMgrRejTag = "[Rejected by ";
export const nfMgrAskedBy = ", asked by ";

/* What the FolderApproval flow writes for a direct approval, sent from the row button in SharePoint
   straight to a manager. The status stays Pending Approval until a yes sets it to Approved. */
export const nfDirTag = "[Direct: ";
export const nfDirNeeded = "[Direct: Approval needed from ";
export const nfDirApprTag = "[Direct: Approved by ";
export const nfDirRejTag = "[Direct: Rejected by ";

// ── SharePoint: the libraries the app reads and writes ──────────────────────

export type Status = "" | "Pending Approval" | "Hold" | "Approved" | "Paid" | "Not Payable" | "Statement Balanced";

export interface Person {
  name: string;
  email: string;
}

/** A business unit: its own SharePoint site and invoice library (a row of App.OnStart's colSites). */
export interface Site {
  code: string;
  name: string;
  /** The site's URL and its library's list ID: where InvoiceUpdate sends each MERGE. */
  url: string;
  listId: string;
  /** The Supplier column's internal name, which is not the same in every library (colSites.SupField). */
  supField: string;
}

/** The five columns' internal names: a MERGE body must use these, not the names people see. */
export const FIELD = {
  /** Payment, the status. Its internal name kept the title the column was created with (invented here). */
  status: "Accounts_x0020_Payment",
  dueDate: "TaskDueDate",
  comment: "Approval_x0020_Comment",
  payDetails: "Payment_x0020_Details",
} as const;

/** A file in a site's library, as SharePoint holds it. In the miniature these in-memory libraries stand
    in for SharePoint. */
export interface LibraryItem {
  ID: number;
  Name: string;
  /** Where the file sits in the library. Nothing in the app changes it. */
  folder: string;
  /** The file's unique ID, the record's FileId. */
  Identifier: string;
  /** ISO date of the last change. Paid shows it as the day paid. */
  Modified: string;
  // The five columns:
  Payment: Status;
  Supplier: string;
  /** ISO date, or null when blank. */
  DueDate: string | null;
  ApprovalComment: string;
  PaymentDetails: string;
  /** Earlier values of Approval Comment, oldest first: what SharePoint's version history keeps. */
  commentVersions: string[];
  /** Synthetic invoice total. The production app reads no amount: this is for the figure strip only. */
  amount: number;
}

export interface Config {
  /** The fixed day the miniature runs on, as ISO. */
  today: string;
  /** Who is signed in: the person every write runs as. */
  me: Person;
  sites: Site[];
  /** Settings' Manager rows, in their order: who "Send for manager approval" can ask (nfApprovers). */
  approvers: Person[];
  /** Settings' Overdue ignores (nfOverdueIgnore): statuses never counted overdue. */
  overdueIgnore: Status[];
  /** Settings' Paid months (nfPaidMonths): how far back Paid loads. */
  paidMonths: number;
}

export interface PaymentsState {
  config: Config;
  /** Every site's library, by site code. */
  libraries: Record<string, LibraryItem[]>;
  /** varPaidLoaded: the paid history waits until the Paid tab is first opened. */
  paidLoaded: boolean;
}

// ── The load (App.OnStart.pfx) ──────────────────────────────────────────────

/** The 12-field record App.OnStart projects each library row to, keyed SiteCode-ID. Production's names:
    Key, SiteCode, SrcId, Name, Supplier, Due, Comment, PayRef, Status, Link, FileId, Modified. */
export interface Inv {
  key: string;
  siteCode: string;
  srcId: number;
  name: string;
  supplier: string;
  due: string | null;
  comment: string;
  payRef: string;
  status: Status;
  link: string;
  fileId: string;
  modified: string;
  /** Not in production's record: the synthetic amount, carried along for the figure strip. */
  amount: number;
}

/** One ForAll(colRaw… As R, { Key: "CODE-" & R.ID, … }) block of App.OnStart. */
export function toRecord(site: Site, item: LibraryItem): Inv {
  return {
    key: `${site.code}-${item.ID}`,
    siteCode: site.code,
    srcId: item.ID,
    name: item.Name,
    supplier: item.Supplier,
    due: item.DueDate,
    comment: item.ApprovalComment,
    payRef: item.PaymentDetails,
    status: item.Payment,
    link: `${site.url}/Shared%20Documents/${item.folder}/${encodeURIComponent(item.Name)}`,
    fileId: item.Identifier,
    modified: item.Modified,
    amount: item.amount,
  };
}

/** One delegated query per site, all run together inside Concurrent: in production
    Filter(Documents_n, <filter>), generated per site by tools/gen_sites.py. */
function querySites(state: PaymentsState, filter: (item: LibraryItem) => boolean): Inv[] {
  return state.config.sites.flatMap((site) =>
    (state.libraries[site.code] ?? []).filter(filter).map((item) => toRecord(site, item))
  );
}

/** colInv, App.OnStart: Filter(Documents_n, Payment.Value = "Approved"), one query per site. */
export function loadColInv(state: PaymentsState): Inv[] {
  return querySites(state, (r) => r.Payment === "Approved");
}

/** colDirInv, App.OnStart: the direct approvals still waiting, one more query per site:
    Filter(Documents_n, Payment.Value = "Pending Approval", StartsWith('Approval Comment', "[Direct: ")). */
export function loadColDirInv(state: PaymentsState): Inv[] {
  return querySites(state, (r) => r.Payment === "Pending Approval" && startsWith(r.ApprovalComment, nfDirTag));
}

/** varPaidSince, scr_Paid OnVisible: DateAdd(Today(), -nfPaidMonths, TimeUnit.Months). */
export function paidSince(config: Config): string {
  return addMonths(config.today, -config.paidMonths);
}

/** colPaidInv, scr_Paid OnVisible, run the first time Paid opens rather than at the start:
    Filter(Documents_n, Payment.Value = "Paid", Modified >= varPaidSince), one query per site. */
export function loadColPaidInv(state: PaymentsState): Inv[] {
  const since = paidSince(state.config);
  return querySites(state, (r) => r.Payment === "Paid" && r.Modified >= since);
}

/** What the Dashboard counts. Production reads a separate quick scan of each site's invoice folders
    (colScan); the miniature counts every file in its libraries. */
export function scanFiles(state: PaymentsState): Inv[] {
  return querySites(state, () => true);
}

// ── Which tab shows an invoice (App.Formulas.pfx) ───────────────────────────

/** nfInvReady: an invoice can be paid only with a supplier, a comment and a due date. */
export function nfInvReady(colInv: Inv[]): Inv[] {
  return colInv.filter((a) => !isBlank(a.supplier) && !isBlank(a.comment) && !isBlank(a.due));
}

/** The test nfInvApproved and nfInvManager share, and Send back repeats: does the comment start with a
    manager's bracket, waiting or answered, a second approval's or a direct one's? */
export function hasMgrBracket(comment: string): boolean {
  return (
    startsWith(comment, nfMgrApprTag) ||
    startsWith(comment, nfMgrRejTag) ||
    startsWith(comment, nfDirTag) ||
    (startsWith(comment, "[") && textIn(nfMgrNeeded, left(comment, find("]", comment))))
  );
}

/** nfInvApproved: the Approved tab. Ready, Payment Details empty, and no manager's bracket. */
export function nfInvApproved(colInv: Inv[]): Inv[] {
  return nfInvReady(colInv).filter((a) => isBlank(a.payRef) && !hasMgrBracket(a.comment));
}

/** nfInvManager: the Manager approval tab. The ready invoices whose comment starts with a manager's
    bracket, plus the direct approvals still Pending Approval (colDirInv), each listed once. */
export function nfInvManager(colInv: Inv[], colDirInv: Inv[]): Inv[] {
  const direct = colDirInv.filter(
    (d) =>
      !isBlank(d.supplier) && !isBlank(d.comment) && !isBlank(d.due) && !colInv.some((i) => i.key === d.key)
  );
  return [...nfInvReady(colInv), ...direct].filter(
    (a) => !isBlank(a.key) && isBlank(a.payRef) && hasMgrBracket(a.comment)
  );
}

export interface MgrPeople {
  approver: string;
  requester: string;
}

/** nfMgrPeople, for one invoice on Manager approval: the manager and who asked, read from the bracket.
    The manager is the name before "'s Approval needed", or after an answer's tag, or after a direct
    bracket's words, up to its date (dd/mm/yyyy: 13 characters with the ", " before ", asked by "). */
export function nfMgrPeople(comment: string): MgrPeople {
  const b = left(comment, find("]", comment));
  const t = startsWith(comment, nfMgrApprTag)
    ? nfMgrApprTag.length
    : startsWith(comment, nfMgrRejTag)
      ? nfMgrRejTag.length
      : startsWith(comment, nfDirNeeded)
        ? nfDirNeeded.length
        : startsWith(comment, nfDirApprTag)
          ? nfDirApprTag.length
          : startsWith(comment, nfDirRejTag)
            ? nfDirRejTag.length
            : 1;
  const who = mid(b, t + 1);
  const p = find(nfMgrAskedBy, b);
  const mgr =
    t === 1
      ? left(who, Math.max(0, num(find(nfMgrNeeded, who)) - 1))
      : p === null
        ? left(who, Math.max(0, num(find(", ", who)) - 1))
        : left(who, Math.max(0, p - t - 13));
  let req = "";
  if (p !== null) {
    const r = mid(b, p + nfMgrAskedBy.length);
    req = left(r, Math.max(0, num(find(":", r) ?? find("]", r)) - 1));
  }
  return {
    approver: isBlank(mgr) ? "(not recorded)" : mgr,
    requester: isBlank(req) ? "(not recorded)" : req,
  };
}

export type MgrState = "waiting" | "approved" | "rejected";

/** gal_Manager's three groups, by the bracket's first words: waiting, then approved, then rejected. */
export function mgrState(comment: string): MgrState {
  if (startsWith(comment, nfMgrApprTag) || startsWith(comment, nfDirApprTag)) return "approved";
  if (startsWith(comment, nfMgrRejTag) || startsWith(comment, nfDirRejTag)) return "rejected";
  return "waiting";
}

/** A direct approval, sent from SharePoint's row button rather than from the app. */
export function isDirect(comment: string): boolean {
  return startsWith(comment, nfDirTag);
}

/** nfBatchNos: the run references on Awaiting batch, newest first, a rejected one under its own
    reference. The batch filter picks from these. */
export function nfBatchNos(colInv: Inv[]): string[] {
  const refs = colInv
    .filter((i) => !isBlank(i.payRef) && i.payRef !== nfToPay)
    .map((i) => (startsWith(i.payRef, nfRejTag) ? mid(i.payRef, nfRejTag.length + 1) : i.payRef));
  return [...new Set(refs)].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}

// ── The lists, in each gallery's order ──────────────────────────────────────

const byDueThenName = (a: Inv, b: Inv): number =>
  (a.due ?? "").localeCompare(b.due ?? "") || a.name.localeCompare(b.name);

/** gal_Approved: nfInvApproved by due date, then name. */
export function approvedRows(colInv: Inv[]): Inv[] {
  return [...nfInvApproved(colInv)].sort(byDueThenName);
}

/** gal_Manager: nfInvManager by due date and name, then (a stable sort) waiting first, then approved,
    then rejected. */
export function managerRows(colInv: Inv[], colDirInv: Inv[]): Inv[] {
  const rank: Record<MgrState, number> = { waiting: 0, approved: 1, rejected: 2 };
  return [...nfInvManager(colInv, colDirInv)]
    .sort(byDueThenName)
    .sort((a, b) => rank[mgrState(a.comment)] - rank[mgrState(b.comment)]);
}

/** gal_Awaiting: every loaded invoice with something in Payment Details, by due date, then (stable)
    the rejected ones first. `batch` is the batch filter, compared without the rejected tag. */
export function awaitingRows(colInv: Inv[], batch = ""): Inv[] {
  return colInv
    .filter((a) => !isBlank(a.payRef))
    .filter(
      (a) => isBlank(batch) || (startsWith(a.payRef, nfRejTag) ? mid(a.payRef, nfRejTag.length + 1) : a.payRef) === batch
    )
    .sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""))
    .sort((a, b) => Number(!startsWith(a.payRef, nfRejTag)) - Number(!startsWith(b.payRef, nfRejTag)));
}

/** gal_Paid: newest change first, then the highest ID. */
export function paidRows(colPaidInv: Inv[]): Inv[] {
  return [...colPaidInv].sort((a, b) => b.modified.localeCompare(a.modified) || b.srcId - a.srcId);
}

// ── The Dashboard (nfSiteStats) ─────────────────────────────────────────────

export type Gap = "noStatus" | "noSupplier" | "noDue" | "noComment" | "overdue";

export interface SiteStats {
  code: string;
  name: string;
  files: number;
  /** The four stages of the card's split bar. */
  noStatus: number;
  pending: number;
  approved: number;
  done: number;
  /** The other four gaps; noStatus above is the fifth. */
  noSupplier: number;
  noDue: number;
  noComment: number;
  overdue: number;
  /** The five gaps added up, the most to fix first; -1 for a site with no file. */
  rank: number;
}

/** nfSiteStats: per site, the files and what is missing. Every gap is plain, the files with that field
    empty whatever their status; Overdue alone reads the status: due before today, unless the status is
    one Settings ignores. */
export function nfSiteStats(config: Config, scan: Inv[]): SiteStats[] {
  return config.sites.map((s) => {
    const r = scan.filter((f) => f.siteCode === s.code);
    const count = (test: (f: Inv) => boolean) => r.filter(test).length;
    const noStatus = count((f) => isBlank(f.status));
    const noSupplier = count((f) => isBlank(f.supplier));
    const noDue = count((f) => isBlank(f.due));
    const noComment = count((f) => isBlank(f.comment));
    const overdue = count(
      (f) => f.due !== null && f.due < config.today && !config.overdueIgnore.includes(f.status)
    );
    return {
      code: s.code,
      name: s.name,
      files: r.length,
      noStatus,
      pending: count((f) => f.status === "Pending Approval" || f.status === "Hold"),
      approved: count((f) => f.status === "Approved"),
      done: count((f) => f.status === "Paid" || f.status === "Not Payable" || f.status === "Statement Balanced"),
      noSupplier,
      noDue,
      noComment,
      overdue,
      rank: r.length === 0 ? -1 : noStatus + noSupplier + noDue + noComment + overdue,
    };
  });
}

/** gal_SitesDash: by name, then (stable) the most to fix first; with a tile chosen as the lens, that gap
    first of all. */
export function dashboardOrder(stats: SiteStats[], lens: Gap | null): SiteStats[] {
  const out = [...stats].sort((a, b) => a.name.localeCompare(b.name)).sort((a, b) => b.rank - a.rank);
  return lens === null ? out : out.sort((a, b) => b[lens] - a[lens]);
}

// ── The buttons' rules (DisplayMode and the questions asked first) ──────────

/** btn_MarkPaid: every selected invoice has a run reference, and at least one is not rejected. */
export function canMarkPaid(batch: Inv[]): boolean {
  return (
    batch.length > 0 &&
    batch.every((i) => !isBlank(i.payRef) && i.payRef !== nfToPay) &&
    batch.some((i) => !startsWith(i.payRef, nfRejTag))
  );
}

/** btn_MarkRejected: every selected invoice has a run reference, and none or all are rejected. */
export function canMarkRejected(batch: Inv[]): boolean {
  const rej = batch.filter((i) => startsWith(i.payRef, nfRejTag)).length;
  return (
    batch.length > 0 &&
    batch.every((i) => !isBlank(i.payRef) && i.payRef !== nfToPay) &&
    (rej === 0 || rej === batch.length)
  );
}

/** varRejUndo: when every selected invoice is rejected, the button takes the tag off again. */
export function rejUndo(batch: Inv[]): boolean {
  return batch.length > 0 && batch.every((i) => startsWith(i.payRef, nfRejTag));
}

/** btn_SendBack asks first when a manager answered (or is asked about) one of the selection. */
export function sendBackAsks(batch: Inv[]): boolean {
  return batch.some((i) => hasMgrBracket(i.comment));
}

/** btn_MarkToPayMgr asks first when a manager rejected one of the selection. */
export function markToPayAsks(sel: Inv[]): boolean {
  return sel.some((i) => startsWith(i.comment, nfMgrRejTag));
}

/** btn_AskManagerMgr: only invoices no manager approved and none still waiting can be sent again. */
export function canAskAgain(sel: Inv[]): boolean {
  return (
    sel.length > 0 &&
    !sel.some(
      (i) =>
        startsWith(i.comment, nfMgrApprTag) ||
        startsWith(i.comment, nfDirApprTag) ||
        (startsWith(i.comment, "[") && textIn(nfMgrNeeded, left(i.comment, find("]", i.comment))))
    )
  );
}

/** btn_SelectMgr and btn_SelectRejMgr: on Manager approval only an answered second approval, or an
    approved direct one, can be ticked. A waiting one, or a rejected direct one, cannot. */
export function selectableOnManager(inv: Inv): boolean {
  return (
    startsWith(inv.comment, nfMgrApprTag) || startsWith(inv.comment, nfDirApprTag) || startsWith(inv.comment, nfMgrRejTag)
  );
}

// ── The comments the buttons and flows write ────────────────────────────────

/** colAskBase and colBackBase: the comment with up to three manager brackets dropped from its front, so a
    new request, or a send-back, starts from the station's own text. "'s Approval done" is the word an
    early test build of the flow wrote. Send back (scr_AwaitingBatch) also drops a direct bracket;
    Send for manager approval (scr_Approved) does not. */
export function commentBase(comment: string, withDirect: boolean): string {
  const drop = (c: string): string => {
    const b = left(c, find("]", c));
    const isMgr =
      startsWith(c, "[") &&
      (textIn(nfMgrNeeded, b) ||
        textIn("'s Approval done", b) ||
        startsWith(c, nfMgrApprTag) ||
        startsWith(c, nfMgrRejTag) ||
        (withDirect && startsWith(c, nfDirTag)));
    return isMgr ? trimEnds(mid(c, num(find("]", c)) + 1)) : c;
  };
  return drop(drop(drop(comment)));
}

/** The comment with its first bracket taken off and nothing else (btn_OverYesMgr's `base`). */
export function afterBracket(comment: string): string {
  return trimEnds(mid(comment, num(find("]", comment)) + 1));
}

/** The waiting bracket btn_AskYes writes into colInv, as the InvoiceApproval flow writes it in SharePoint:
    Left("[" & Name & nfMgrNeeded & ", " & date & nfMgrAskedBy & User().FullName & "] " & base, 255). */
export function neededComment(approver: Person, today: string, me: Person, base: string): string {
  return left(`[${approver.name}${nfMgrNeeded}, ${dmy(today)}${nfMgrAskedBy}${me.name}] ${base}`, 255);
}

/** A [ or ] typed into a comment becomes ( or ), so it cannot end the bracket early (btn_OverYesMgr). */
function safeNote(note: string): string {
  return trimEnds(note).replaceAll("[", "(").replaceAll("]", ")");
}

/** The manager btn_OverYesMgr names: a direct bracket's from nfMgrPeople, otherwise the words before
    "'s Approval needed". */
function overrideManager(comment: string): string {
  return isDirect(comment)
    ? nfMgrPeople(comment).approver
    : mid(comment, 2, Math.max(0, num(find(nfMgrNeeded, comment)) - 2));
}

/** btn_OverYesMgr's varOverNew. Send to Awaiting batch turns the bracket into an answer in the flow's own
    words, "manual override by" whoever did it; Send back (or Cancel the request) just takes it off. */
export function overrideComment(comment: string, mode: "batch" | "back", note: string, me: Person, today: string): string {
  const b = left(comment, find("]", comment));
  const base = afterBracket(comment);
  if (mode === "back") return base;
  const n = safeNote(note);
  const p = num(find(nfMgrAskedBy, b));
  const askedBy = textIn(nfMgrAskedBy, b) ? mid(b, p, b.length - p) : "";
  return left(
    `${isDirect(comment) ? nfDirApprTag : nfMgrApprTag}${overrideManager(comment)}, ${dmy(today)}${askedBy}` +
      `: manual override by ${me.name}${isBlank(n) ? "" : `, ${n}`}] ${base}`,
    255
  );
}

/** Simulated, not ported: the answer the approval flows write when the manager answers in Outlook or
    Teams, in the words App.Formulas.pfx documents. A second approval's answer changes only the comment;
    a direct yes also sets the status to Approved. */
export function answerComment(comment: string, answer: "approved" | "rejected", note: string, today: string): string {
  const { approver, requester } = nfMgrPeople(comment);
  const tag = isDirect(comment)
    ? answer === "approved"
      ? nfDirApprTag
      : nfDirRejTag
    : answer === "approved"
      ? nfMgrApprTag
      : nfMgrRejTag;
  const n = safeNote(note);
  return left(
    `${tag}${approver}, ${dmy(today)}${nfMgrAskedBy}${requester}${isBlank(n) ? "" : `: ${n}`}] ${afterBracket(comment)}`,
    255
  );
}

/** The date a waiting request was sent, read from its bracket (for the simulated 14-day expiry). */
export function askedOn(comment: string): string | null {
  const b = left(comment, find("]", comment));
  const p = find(nfMgrAskedBy, b);
  const d = p === null ? "" : mid(b, p - 10, 10);
  return /^\d\d\/\d\d\/\d{4}$/.test(d) ? `${d.slice(6)}-${d.slice(3, 5)}-${d.slice(0, 2)}` : null;
}

// ── InvoiceUpdate: the one write path ───────────────────────────────────────

/** One element of the JSON array every button hands InvoiceUpdate. `body` is the MERGE request's own JSON,
    as text, holding only the columns that change. */
export interface UpdateRow {
  key: string;
  site: string;
  list: string;
  id: number;
  body: string;
}

/** What btn_AskYes hands InvoiceApproval, one run per invoice. */
export interface ApprovalRun {
  key: string;
  site: string;
  siteName: string;
  list: string;
  id: number;
  fileId: string;
  name: string;
  supplier: string;
  due: string;
  comment: string;
  link: string;
  approver: string;
  approverName: string;
  note: string;
  by: string;
  byName: string;
}

/** What the last click wrote, for the payload panel. */
export type WriteLog =
  | { kind: "update"; button: string; rows: UpdateRow[]; by: Person }
  | { kind: "approval"; button: string; runs: ApprovalRun[]; by: Person; written: { key: string; comment: string }[] }
  | {
      kind: "flow";
      flow: "InvoiceApproval" | "FolderApproval";
      event: "approved" | "rejected" | "expired";
      key: string;
      comment: string;
      status: Status | null;
    };

/** The invoices a write touched, in the order it wrote them. */
export function writtenKeys(w: WriteLog): string[] {
  return w.kind === "update" ? w.rows.map((r) => r.key) : w.kind === "approval" ? w.runs.map((r) => r.key) : [w.key];
}

export function siteOf(config: Config, code: string): Site {
  const site = config.sites.find((s) => s.code === code);
  if (site === undefined) throw new Error(`No site ${code}`);
  return site;
}

/** { key, site: colSites.Url, list: colSites.ListId, id: SrcId, body }, as every ForAll(colSel As Sel, …)
    builds it. */
function updateRow(config: Config, inv: Inv, body: string): UpdateRow {
  const site = siteOf(config, inv.siteCode);
  return { key: inv.key, site: site.url, list: site.listId, id: inv.srcId, body };
}

/** The labels people see, for the internal names a body uses. */
export function fieldLabel(site: Site, internal: string): string {
  if (internal === FIELD.status) return "Payment";
  if (internal === site.supField) return "Supplier";
  if (internal === FIELD.dueDate) return "Due Date";
  if (internal === FIELD.comment) return "Approval Comment";
  if (internal === FIELD.payDetails) return "Payment Details";
  return internal;
}

/** A REST MERGE: only the fields in the body change, and a field the list does not have is refused. */
export function merge(item: LibraryItem, site: Site, body: string, today: string): LibraryItem {
  const patch = JSON.parse(body) as Record<string, unknown>;
  const next: LibraryItem = { ...item, Modified: today };
  for (const [field, value] of Object.entries(patch)) {
    const text = value === null ? "" : String(value);
    if (field === FIELD.status) next.Payment = text as Status;
    else if (field === site.supField) next.Supplier = text;
    else if (field === FIELD.dueDate) next.DueDate = value === null ? null : text.slice(0, 10);
    else if (field === FIELD.payDetails) next.PaymentDetails = text;
    else if (field === FIELD.comment) {
      if (text !== next.ApprovalComment) next.commentVersions = [...next.commentVersions, next.ApprovalComment];
      next.ApprovalComment = text;
    } else throw new Error(`The property '${field}' does not exist on this list.`);
  }
  return next;
}

/** Simulated: what the InvoiceUpdate flow does with the array. In production, for each row a SharePoint REST
    MERGE of `body` onto item `id` of list `list` on `site`, eight at a time, as the person who clicked.
    Here the same MERGE, onto the in-memory libraries. */
export function invoiceUpdate(state: PaymentsState, rows: UpdateRow[]): PaymentsState {
  const libraries = { ...state.libraries };
  for (const row of rows) {
    const site = state.config.sites.find((s) => s.url === row.site && s.listId === row.list);
    if (site === undefined) throw new Error(`No list ${row.list} on ${row.site}`);
    libraries[site.code] = (libraries[site.code] ?? []).map((it) =>
      it.ID === row.id ? merge(it, site, row.body, state.config.today) : it
    );
  }
  return { ...state, libraries };
}

/** Simulated: an approval flow writing to one file. How the flows write is not ported; the effect is. */
function flowWrite(state: PaymentsState, inv: Inv, fields: Record<string, string>): PaymentsState {
  return invoiceUpdate(state, [updateRow(state.config, inv, JSON.stringify(fields))]);
}

// ── Every action, and what it writes ────────────────────────────────────────

export type Action =
  /** btn_MarkToPay on Approved, btn_MarkToPayMgr on Manager approval */
  | { type: "markToPay"; keys: string[]; button: "btn_MarkToPay" | "btn_MarkToPayMgr" }
  /** btn_AskYes on Approved, or btn_AskYesMgr on Manager approval to send a rejected one again */
  | { type: "askManager"; keys: string[]; approver: Person; note: string; button: "btn_AskYes" | "btn_AskYesMgr" }
  /** btn_ConfirmBatchYes */
  | { type: "stampBatch"; keys: string[]; ref: string }
  /** btn_ConfirmPaidYes */
  | { type: "markPaid"; keys: string[] }
  /** btn_MarkRejected */
  | { type: "markRejected"; keys: string[] }
  /** btn_SendBack */
  | { type: "sendBack"; keys: string[] }
  /** btn_OverYesMgr */
  | { type: "override"; key: string; mode: "batch" | "back"; note: string }
  /** btn_WriteExp, the Explorer's form: only the fields given are sent */
  | { type: "explorerWrite"; key: string; supplier: string | null; due: string | null; comment: string | null }
  /** Simulated: the manager answers the approval in Outlook or Teams */
  | { type: "managerAnswer"; key: string; answer: "approved" | "rejected"; note: string }
  /** Simulated: no answer in 14 days, so the flow takes the bracket off */
  | { type: "approvalExpires"; key: string };

export type TabId = "dashboard" | "approved" | "manager" | "awaiting" | "paid";

export type Outcome =
  | { ok: true; state: PaymentsState; write: WriteLog; message: string; goTo: TabId | null }
  | { ok: false; message: string };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The one dispatch path: every control sends an Action, and either it writes and says what moved, or it
    is refused and nothing is written. The refusals mirror the buttons' DisplayMode, which in production
    keeps them from being pressed at all. */
export function run(state: PaymentsState, action: Action): Outcome {
  const { config } = state;
  const colInv = loadColInv(state);
  const all = scanFiles(state);
  // The selection in the order it was ticked, as colSel and colBatch keep it.
  const pick = (keys: string[], from: Inv[]) =>
    keys.flatMap((k) => from.filter((i) => i.key === k));

  switch (action.type) {
    case "markToPay": {
      const sel = pick(action.keys, colInv);
      if (sel.length === 0) return { ok: false, message: "Select an invoice first." };
      const rows = sel.map((s) => updateRow(config, s, `{"${FIELD.payDetails}":${JSON.stringify(nfToPay)}}`));
      return {
        ok: true,
        state: invoiceUpdate(state, rows),
        write: { kind: "update", button: action.button, rows, by: config.me },
        message: `${sel.length} marked for payment, on Awaiting batch now.`,
        goTo: "awaiting",
      };
    }

    case "askManager": {
      const sel = pick(action.keys, colInv);
      if (sel.length === 0) return { ok: false, message: "Select an invoice first." };
      const runs: ApprovalRun[] = [];
      const written: { key: string; comment: string }[] = [];
      let next = state;
      for (const s of sel) {
        const site = siteOf(config, s.siteCode);
        const base = commentBase(s.comment, false);
        runs.push({
          key: s.key,
          site: site.url,
          siteName: site.name,
          list: site.listId,
          id: s.srcId,
          fileId: s.fileId,
          name: s.name,
          supplier: s.supplier,
          due: s.due === null ? "" : dmy(s.due),
          comment: base,
          link: s.link,
          approver: action.approver.email,
          approverName: action.approver.name,
          note: action.note,
          by: config.me.email,
          byName: config.me.name,
        });
        // The flow puts the waiting bracket in front of the station's text and answers straight away.
        const comment = neededComment(action.approver, config.today, config.me, base);
        next = flowWrite(next, s, { [FIELD.comment]: comment });
        written.push({ key: s.key, comment });
      }
      return {
        ok: true,
        state: next,
        write: { kind: "approval", button: action.button, runs, by: config.me, written },
        message: `${sel.length} sent to ${action.approver.name}. They wait on Manager approval until the manager answers.`,
        goTo: "manager",
      };
    }

    case "stampBatch": {
      const batch = pick(action.keys, colInv);
      const ref = trimEnds(action.ref);
      if (batch.length === 0) return { ok: false, message: "Select an invoice first." };
      if (isBlank(ref)) return { ok: false, message: "Type the run reference first." };
      const rows = batch.map((s) => updateRow(config, s, `{"${FIELD.payDetails}":${JSON.stringify(ref)}}`));
      return {
        ok: true,
        state: invoiceUpdate(state, rows),
        write: { kind: "update", button: "btn_ConfirmBatchYes", rows, by: config.me },
        message: `${plural(batch.length, "invoice", "invoices")} stamped ${ref}.`,
        goTo: null,
      };
    }

    case "markPaid": {
      const batch = pick(action.keys, colInv);
      if (!canMarkPaid(batch)) {
        return { ok: false, message: "Mark paid needs a run reference on every selected invoice." };
      }
      const paying = batch.filter((s) => !startsWith(s.payRef, nfRejTag));
      const rows = paying.map((s) => updateRow(config, s, `{"${FIELD.status}":"Paid"}`));
      return {
        ok: true,
        // varPaidLoaded goes false: Paid reloads the next time it opens.
        state: { ...invoiceUpdate(state, rows), paidLoaded: false },
        write: { kind: "update", button: "btn_ConfirmPaidYes", rows, by: config.me },
        message: `${paying.length} marked Paid.`,
        goTo: "paid",
      };
    }

    case "markRejected": {
      const batch = pick(action.keys, colInv);
      if (!canMarkRejected(batch)) {
        return { ok: false, message: "Mark rejected needs a run reference on each one, and all or none already rejected." };
      }
      const undo = rejUndo(batch);
      const rows = batch.map((s) =>
        updateRow(
          config,
          s,
          `{"${FIELD.payDetails}":${JSON.stringify(undo ? mid(s.payRef, nfRejTag.length + 1) : nfRejTag + s.payRef)}}`
        )
      );
      return {
        ok: true,
        state: invoiceUpdate(state, rows),
        write: { kind: "update", button: "btn_MarkRejected", rows, by: config.me },
        message: `${batch.length} ${undo ? "no longer marked rejected" : "marked rejected"}.`,
        goTo: null,
      };
    }

    case "sendBack": {
      const batch = pick(action.keys, colInv);
      if (batch.length === 0) return { ok: false, message: "Select an invoice first." };
      const rows = batch.map((s) => {
        const base = commentBase(s.comment, true);
        return updateRow(
          config,
          s,
          base === s.comment
            ? `{"${FIELD.payDetails}":""}`
            : `{"${FIELD.payDetails}":"","${FIELD.comment}":${JSON.stringify(base)}}`
        );
      });
      return {
        ok: true,
        state: invoiceUpdate(state, rows),
        write: { kind: "update", button: "btn_SendBack", rows, by: config.me },
        message: `${batch.length} returned to Approved.`,
        goTo: "approved",
      };
    }

    case "override": {
      const inv = nfInvManager(colInv, loadColDirInv(state)).find((i) => i.key === action.key);
      if (inv === undefined || mgrState(inv.comment) !== "waiting") {
        return { ok: false, message: "Only a request still waiting for its manager can be overridden." };
      }
      const dir = isDirect(inv.comment);
      const mgr = overrideManager(inv.comment);
      const comment = overrideComment(inv.comment, action.mode, action.note, config.me, config.today);
      const body =
        (action.mode === "batch" ? `{"${FIELD.payDetails}":${JSON.stringify(nfToPay)},` : "{") +
        (action.mode === "batch" && dir ? `"${FIELD.status}":"Approved",` : "") +
        `"${FIELD.comment}":${JSON.stringify(comment)}}`;
      const rows = [updateRow(config, inv, body)];
      return {
        ok: true,
        state: invoiceUpdate(state, rows),
        write: { kind: "update", button: "btn_OverYesMgr", rows, by: config.me },
        message:
          action.mode === "batch"
            ? `On Awaiting batch now, by manual override of the request to ${mgr}.${dir ? " Its status is Approved." : ""}`
            : dir
              ? `Request to ${mgr} taken back: the invoice is still Pending Approval, in SharePoint.`
              : `Back on Approved, taken back from ${mgr}.`,
        goTo: action.mode === "batch" ? "awaiting" : dir ? null : "approved",
      };
    }

    case "explorerWrite": {
      const inv = all.find((i) => i.key === action.key);
      if (inv === undefined) return { ok: false, message: "No such file." };
      const site = siteOf(config, inv.siteCode);
      // btn_WriteExp: "{" & Concat(Filter(Table({ fld, val, send }, …), send), """" & fld & """:" & val, ",") & "}"
      const fields = [
        { fld: site.supField, val: JSON.stringify(action.supplier), send: action.supplier !== null },
        {
          fld: FIELD.dueDate,
          val: action.due === null ? "null" : JSON.stringify(`${action.due}T00:00:00Z`),
          send: action.due !== null,
        },
        { fld: FIELD.comment, val: JSON.stringify(action.comment), send: action.comment !== null },
      ].filter((f) => f.send);
      if (fields.length === 0) return { ok: false, message: "Nothing changed." };
      const rows = [updateRow(config, inv, `{${fields.map((f) => `"${f.fld}":${f.val}`).join(",")}}`)];
      const next = invoiceUpdate(state, rows);
      const ready = approvedRows(loadColInv(next)).some((i) => i.key === inv.key);
      return {
        ok: true,
        // btn_WriteExp, like Mark paid, sets varPaidLoaded false: Paid reloads the next time it opens.
        state: { ...next, paidLoaded: false },
        write: { kind: "update", button: "btn_WriteExp", rows, by: config.me },
        message: ready
          ? `Written. ${inv.key} now has a supplier, a due date and a comment, so it is on Approved.`
          : `Written. ${inv.key} still misses something nfInvReady needs.`,
        goTo: null,
      };
    }

    case "managerAnswer": {
      const inv = nfInvManager(colInv, loadColDirInv(state)).find((i) => i.key === action.key);
      if (inv === undefined || mgrState(inv.comment) !== "waiting") {
        return { ok: false, message: "This request has already been answered." };
      }
      const dir = isDirect(inv.comment);
      const comment = answerComment(inv.comment, action.answer, action.note, config.today);
      const status: Status | null = dir && action.answer === "approved" ? "Approved" : null;
      const fields: Record<string, string> = { [FIELD.comment]: comment };
      if (status !== null) fields[FIELD.status] = status;
      const { approver } = nfMgrPeople(inv.comment);
      return {
        ok: true,
        state: flowWrite(state, inv, fields),
        write: {
          kind: "flow",
          flow: dir ? "FolderApproval" : "InvoiceApproval",
          event: action.answer,
          key: inv.key,
          comment,
          status,
        },
        message:
          action.answer === "approved"
            ? `Simulated: ${approver} approved it. The bracket now reads Approved, so ${inv.key} can be marked for payment.`
            : `Simulated: ${approver} rejected it. The bracket now reads Rejected, and ${inv.key} stays here.`,
        goTo: null,
      };
    }

    case "approvalExpires": {
      const inv = nfInvManager(colInv, loadColDirInv(state)).find((i) => i.key === action.key);
      if (inv === undefined || mgrState(inv.comment) !== "waiting" || isDirect(inv.comment)) {
        return { ok: false, message: "Only a second approval still waiting can run out." };
      }
      const sent = askedOn(inv.comment);
      const comment = afterBracket(inv.comment);
      return {
        ok: true,
        state: flowWrite(state, inv, { [FIELD.comment]: comment }),
        write: { kind: "flow", flow: "InvoiceApproval", event: "expired", key: inv.key, comment, status: null },
        message: `Simulated: no answer by ${sent === null ? "the 14th day" : longDate(addDays(sent, 14))}, 14 days after the request. The bracket is off and ${inv.key} is back on Approved.`,
        goTo: "approved",
      };
    }
  }
}

// ── Where an invoice is, and why ────────────────────────────────────────────

export interface Views {
  colInv: Inv[];
  colDirInv: Inv[];
  scan: Inv[];
  approved: Inv[];
  manager: Inv[];
  awaiting: Inv[];
  paid: Inv[];
  stats: SiteStats[];
}

/** Everything the screens read, recomputed from the libraries after each write. Production patches its own
    copy of colInv after a write (UpdateIf) rather than reloading; the result is the same. */
export function views(state: PaymentsState): Views {
  const colInv = loadColInv(state);
  const colDirInv = loadColDirInv(state);
  const scan = scanFiles(state);
  return {
    colInv,
    colDirInv,
    scan,
    approved: approvedRows(colInv),
    manager: managerRows(colInv, colDirInv),
    awaiting: awaitingRows(colInv),
    paid: paidRows(loadColPaidInv(state)),
    stats: nfSiteStats(state.config, scan),
  };
}

export const TAB_LABEL: Record<TabId, string> = {
  dashboard: "Dashboard",
  approved: "Approved",
  manager: "Manager approval",
  awaiting: "Awaiting batch",
  paid: "Paid",
};

/** What nfInvReady finds missing, in words. */
export function missingFields(inv: Inv): string[] {
  return [
    isBlank(inv.supplier) ? "no supplier" : null,
    isBlank(inv.due) ? "no due date" : null,
    isBlank(inv.comment) ? "no comment" : null,
  ].filter((m): m is string => m !== null);
}

/** A miniature helper: the approved invoices nfInvReady leaves out, which production lists only in the
    Explorer (to fix) and counts on the Dashboard. */
export function notReady(colInv: Inv[]): Inv[] {
  return colInv.filter((i) => isBlank(i.payRef) && missingFields(i).length > 0);
}

export interface Placement {
  tab: TabId | null;
  rule: string;
}

/** A miniature helper, not a production function: the tab that lists an invoice, found by the same
    filters as the tabs themselves, and the rule that put it there, in words. */
export function placement(v: Views, inv: Inv, config: Config): Placement {
  const on = (list: Inv[]) => list.some((i) => i.key === inv.key);
  if (on(v.approved)) {
    return {
      tab: "approved",
      rule: "nfInvApproved: status Approved, a supplier, a due date and a comment, Payment Details empty, and no manager's bracket.",
    };
  }
  if (on(v.manager)) {
    const { approver } = nfMgrPeople(inv.comment);
    const state = mgrState(inv.comment);
    const what =
      state === "waiting" ? `waiting for ${approver}` : state === "approved" ? `approved by ${approver}` : `rejected by ${approver}`;
    return {
      tab: "manager",
      rule: `nfInvManager: ready, Payment Details empty, and the comment starts with a ${isDirect(inv.comment) ? "direct approval's" : "manager's"} bracket, ${what}.`,
    };
  }
  if (on(v.awaiting)) {
    return {
      tab: "awaiting",
      rule: startsWith(inv.payRef, nfRejTag)
        ? "Payment Details is not empty, and its [Rejected] tag says the accounting system rejected the payment."
        : inv.payRef === nfToPay
          ? "Payment Details is not empty: AWAITING BATCH, marked for payment with no run reference yet."
          : "Payment Details is not empty: it holds the run reference, so it can be marked paid.",
    };
  }
  const since = paidSince(config);
  if (inv.status === "Paid") {
    return inv.modified >= since
      ? { tab: "paid", rule: `Status Paid, changed since ${longDate(since)}: inside the ${config.paidMonths} months Paid loads.` }
      : { tab: null, rule: `Paid before ${longDate(since)}, outside the ${config.paidMonths} months Paid loads.` };
  }
  if (inv.status === "Approved" || isDirect(inv.comment)) {
    return {
      tab: null,
      rule: `nfInvReady needs a supplier, a due date and a comment, and this one has ${andList(missingFields(inv))}. The Dashboard counts it; the Explorer fixes it.`,
    };
  }
  return {
    tab: null,
    rule: `${inv.status === "" ? "No status yet" : `Status ${inv.status}`}, and the tabs load only Approved, direct requests and Paid. The Dashboard counts it.`,
  };
}

export interface Figures {
  ready: number;
  total: number;
  awaiting: number;
  toNumber: number;
  batched: number;
  rejected: number;
  overdue: number;
}

/** The figure strip, and Awaiting batch's count line (lbl_AwaitingCount): to number, batched, rejected. */
export function figures(v: Views): Figures {
  const rejected = v.awaiting.filter((i) => startsWith(i.payRef, nfRejTag));
  const toNumber = v.awaiting.filter((i) => i.payRef === nfToPay);
  const payable = [...v.approved, ...v.awaiting.filter((i) => !startsWith(i.payRef, nfRejTag))];
  return {
    ready: v.approved.length,
    total: payable.reduce((cents, i) => cents + Math.round(i.amount * 100), 0) / 100,
    awaiting: v.awaiting.length,
    toNumber: toNumber.length,
    batched: v.awaiting.length - toNumber.length - rejected.length,
    rejected: rejected.length,
    overdue: v.stats.reduce((sum, s) => sum + s.overdue, 0),
  };
}

// ── Dates and money ─────────────────────────────────────────────────────────

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** nfDateFmt, dd/mm/yyyy: the form the brackets carry. */
export function dmy(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** The site's own date style: 3 Dec 2026. */
export function longDate(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""} ${iso.slice(0, 4)}`;
}

/** With the weekday: Thu 3 Dec 2026. */
export function dayDate(iso: string): string {
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? "";
  return `${day} ${longDate(iso)}`;
}

/** "a, b and c" */
export function andList(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1] ?? ""}`;
}

function shift(iso: string, months: number, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const addMonths = (iso: string, n: number): string => shift(iso, n, 0);
export const addDays = (iso: string, n: number): string => shift(iso, 0, n);

const AUD = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" });

/** $1,240.50 */
export function aud(n: number): string {
  return AUD.format(n);
}
