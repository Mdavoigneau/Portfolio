/**
 * Invoice Filer's 2 am check, as pure functions: a TypeScript port of the production Office
 * Script that a Power Automate flow runs every night on what Azure AI Document Intelligence read
 * from each new PDF in the accounts mailbox. No React here.
 *
 * main() in invoices.main.ts runs the rules in this order, and so does runNight() below:
 *   for each file, in the order the flow sends them
 *     checkInvoice  the invoice number, dates and total read, and its PO and book (decide)
 *     fileOrWait    what it is (documentKind): set aside, files itself, or waits with a reason
 *     keyRow        its two fingerprints, contentKey and invoiceKey
 *   then across the whole night
 *     sortRepeats   statements first (setAsideStatements); then, in the order the files arrived,
 *                   each one against everything read before it: a repeat, or a later copy that
 *                   replaces one still waiting, or takes the place of one already forwarded
 *
 * Production's names are kept, so the two read side by side, and the notes a row carries are
 * production's wording. Four small changes, all to text: dates are written 21 Oct 2026 where
 * production writes 21/10/2026, one dash in decide's explanation is a comma, the sentence saying
 * tables weren't searched is gone with the tables, and nothing is clipped to SharePoint's 255
 * characters. Production reads the clock with new Date(); here the night is passed in as `now`,
 * because the miniature's day is fixed.
 *
 * Left out: PO forms scanned in with an invoice, PO headings in tables, rego renewal notices,
 * files Document Intelligence turned down, and the name a file is filed under.
 */

// ---------------------------------------------------------------------------------------
// What the flow sends (common.ts): each file as Document Intelligence read it, and the log
// ---------------------------------------------------------------------------------------

export interface Field {
  content?: string;
  valueString?: string;
  valueDate?: string; // 2026-10-21
  confidence?: number;
  valueCurrency?: { amount?: number };
}

export interface AnalyzeResult {
  content?: string;
  styles?: { isHandwritten?: boolean; spans?: { offset: number; length: number }[] }[];
  documents?: { fields?: { [name: string]: Field } }[];
}

/** One file, as the flow's Reading step sends it. */
export interface Reading {
  name?: string;
  created?: string; // when the file arrived
  reading?: AnalyzeResult;
}

/** A PO book in the log: a run of numbers held by one person, for a site. */
export interface Book {
  first: number;
  last: number;
  holder: string;
  enterprise: string;
  site: string; // a site code, "MIXED" (a book used for several sites) or "" (unknown)
  confirmed: boolean; // false while the log only guesses the book's site
  status: string; // Issued / Handed in / Finished / Missing
}

/** A row of the Invoices list (invoices.main.ts): the columns this port fills in. */
export interface InvoiceRow {
  Title: string;
  Supplier: string; // our name for the supplier, "" when none clearly is it
  SupplierRead: string; // the name it went by, as read
  InvoiceNo: string;
  InvoiceDate: string | null;
  DueDate: string | null;
  Total: number | null;
  POField: string;
  PONumber: number | null;
  FoundIn: string;
  Book: string;
  Holder: string;
  Enterprise: string;
  BookSite: string;
  SiteConfirmed: boolean;
  AddressSite: string; // the site its addresses name: only ever a suggestion
  AddressRead: string;
  Status: string; // decide's verdict on the PO and its book
  Explanation: string;
  Handwriting: string;
  FileTo: string; // the site it goes to, once that's decided
  FileFolder: string; // its month folder there, FY27/FY27-2610
  Filing: string; // Auto / Waiting / Repeat / Replaced / Not an invoice
  FilingNote: string;
  ContentKey: string; // a fingerprint of the text read: the same text, the same key
  InvoiceKey: string; // kind|supplier|number, when its number was read clearly
  SameAs: string; // the other copy: the one this repeats, or the later one that replaced it
}

// ---------------------------------------------------------------------------------------
// The sites (common.ts SITE_CODES, address.ts SITE_NAMES). Invented: production lists the
// group's own sites, and how suppliers spell them in an address.
// ---------------------------------------------------------------------------------------

export const SITES: ReadonlyArray<{ code: string; name: string }> = [
  { code: "KLD", name: "Kelvanna Downs" },
  { code: "TPL", name: "Tindarra Plains" },
  { code: "BRG", name: "Brallagong Station" },
  { code: "PWF", name: "Pindawarra Farming" },
];
const SITE_CODES = SITES.map((s) => s.code);

// How an address names each site, and how many of its letters may be misread. Head office,
// which is nearly every invoice's bill-to, names no site.
const SITE_NAMES: [string, string[], number][] = [
  ["Kelvanna", ["KLD"], 1],
  ["Tindarra", ["TPL"], 1],
  ["Brallagong", ["BRG"], 2],
  ["Pindawarra", ["PWF"], 2],
];

// ---------------------------------------------------------------------------------------
// PO numbers (common.ts)
// ---------------------------------------------------------------------------------------

// A digital PO, raised in the PO app, is written D10000 to D99999. Behind the D the lists keep a
// number with 10 in the D's place: D10012 is 1010012. Paper books use five digits too, so
// D10012 and paper 10012 are two POs, and only the D says which.
const DIGITAL_FLOOR = 1000001; // digital POs are kept from here up
const D_BASE = 1000000;
const D_FIRST = 1010000; // D10000
const D_LAST = 1099999; // D99999

/** A PO number as people write it: D10012 for 1010012; the digits for a paper one. */
export function poName(po: number): string {
  return po >= D_FIRST && po <= D_LAST ? "D" + (po - D_BASE) : String(po);
}

/** A book's numbers as people write them: D10001-D10100, 41001-41100. */
export function rangeName(first: number, last: number): string {
  return poName(first) + "-" + poName(last);
}

// One number as a label's pattern caught it: D10012, D 10012 or D-10012 is 1010012.
function poFromToken(token: string): number {
  const d = /^D[ \-]?(\d{5})$/i.exec(token.trim());
  return d ? D_BASE + Number(d[1]) : Number(token);
}

// A number that might be the PO, where it was found, and the books whose range holds it. The
// lowest tier that finds a number in the log decides. twin: for five digits read with no D, the
// digital books that hold them with one.
interface Candidate {
  po: number;
  foundIn: string;
  tier: number;
  books: Book[];
  twin: Book[];
}

// addCandidate (common.ts). Production gives a number printed on a scanned PO form (tier 0) no
// twin; PO forms are left out here, so every number has its twin looked up.
function addCandidate(list: Candidate[], books: Book[], po: number, foundIn: string, tier: number) {
  if (!list.some((c) => c.po === po)) {
    list.push({ po, foundIn, tier, books: books.filter((b) => b.first <= po && po <= b.last), twin: twinBooks(books, po) });
  }
}

// twinBooks (common.ts): five digits read with no D (10012), the digital books that hold them
// with one (D10012).
function twinBooks(books: Book[], po: number): Book[] {
  const d = D_BASE + po;
  return d >= D_FIRST && d <= D_LAST ? books.filter((b) => b.first <= d && d <= b.last) : [];
}

// inLog (common.ts): whether a number is in the log, as read or, five digits with no D, with one.
function inLog(books: Book[], po: number): boolean {
  return books.some((b) => b.first <= po && po <= b.last) || twinBooks(books, po).length > 0;
}

interface NumberFound {
  value: number;
  from: number; // where it starts in the text, its D included
  to: number;
  digits: number; // how many digits were read
}

// numbersFound (common.ts): where the PO numbers are in a piece of text. A digital one is a D and
// five digits that starts a word (the end of "PAID10012" is no D number); any other run of digits
// is itself.
function numbersFound(value: string, start: number, end: number): NumberFound[] {
  const out: NumberFound[] = [];
  const re = /(^|[^A-Za-z0-9])D[ \-]?([1-9]\d{4})(?!\d)|\d+/gi;
  re.lastIndex = Math.max(0, start - 1);
  let m = re.exec(value);
  while (m && m.index < end) {
    const lead = m[1] ?? "";
    const found: NumberFound =
      m[2] !== undefined
        ? { value: D_BASE + Number(m[2]), from: m.index + lead.length, to: m.index + m[0].length, digits: 5 }
        : { value: Number(m[0]), from: m.index, to: m.index + m[0].length, digits: m[0].length };
    if (found.from >= start && found.from < end) {
      out.push(found);
    }
    m = re.exec(value);
  }
  return out;
}

// numbersIn (common.ts): the numbers that could be a PO's, a D number or 4 to 7 digits.
function numbersIn(value: string): number[] {
  const out: number[] = [];
  const text = value || "";
  for (const n of numbersFound(text, 0, text.length)) {
    if (n.digits >= 4 && n.digits <= 7 && out.indexOf(n.value) < 0) {
      out.push(n.value);
    }
  }
  return out;
}

function text(field: Field | undefined): string {
  return field ? field.valueString || field.content || "" : "";
}

function unique(values: string[]): string[] {
  const out: string[] = [];
  for (const v of values) {
    if (out.indexOf(v) < 0) {
      out.push(v);
    }
  }
  return out;
}

function fieldsOf(reading: AnalyzeResult): { [name: string]: Field } {
  return reading.documents?.[0]?.fields ?? {};
}

// handwritingOf (common.ts): what was handwritten, from the spans Document Intelligence marks.
function handwritingOf(reading: AnalyzeResult): string[] {
  const content = reading.content || "";
  const texts: string[] = [];
  for (const style of reading.styles || []) {
    if (style.isHandwritten === true) {
      for (const span of style.spans || []) {
        texts.push(content.substring(span.offset, span.offset + span.length).replace(/\s+/g, " ").trim());
      }
    }
  }
  return texts;
}

// ---------------------------------------------------------------------------------------
// Month folders (common.ts monthFolder)
// ---------------------------------------------------------------------------------------

// A month closes on the 19th of the month after it: October takes invoices until the end of
// 19 November.
const CLOSE_DAY = 19;
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
  "October", "November", "December"];

export interface MonthPick {
  folder: string; // FY27/FY27-2610
  note: string; // why it isn't the invoice's own month, or ""
}

// ausDay (common.ts): a date's year, month and day in Australian eastern time.
function ausDay(when: Date): [number, number, number] {
  const local = new Date(when.getTime() + 10 * 3600 * 1000);
  return [local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate()];
}

// Months counted from year 0, so the month after December 2026 is January 2027.
function monthName(m: number): string {
  return (MONTH_NAMES[m % 12] ?? "") + " " + Math.floor(m / 12);
}

/**
 * monthFolder (common.ts): the folder an invoice is filed in on its site. Its own month (the
 * invoice date's, else the month the file arrived) while that's open. Once it has closed, the
 * month open now; and never past the month after that. The financial year starts in July, so
 * October 2026 is FY27/FY27-2610.
 */
export function monthFolder(invoiceDate: string, created: string, now: Date): MonthPick {
  let own = 0;
  const plain = /^(\d{4})-(\d{2})-(\d{2})/.exec(invoiceDate || "");
  if (plain) {
    own = Number(plain[1]) * 12 + Number(plain[2]) - 1;
  } else {
    const parsed = created ? new Date(created) : now;
    const arrived = ausDay(isNaN(parsed.getTime()) ? now : parsed);
    own = arrived[0] * 12 + arrived[1] - 1;
  }
  const today = ausDay(now);
  const open = today[0] * 12 + today[1] - 1 - (today[2] <= CLOSE_DAY ? 1 : 0);
  const m = Math.min(Math.max(own, open), open + 1);
  const year = Math.floor(m / 12);
  const month = (m % 12) + 1;
  const fy = "FY" + String(month >= 7 ? year + 1 : year).substring(2);
  const note =
    own < open ? monthName(own) + " closed on " + CLOSE_DAY + " " + monthName(own + 1) + ", so it goes in " + monthName(m) + "." : "";
  return { folder: fy + "/" + fy + "-" + String(year).substring(2) + (month < 10 ? "0" : "") + month, note };
}

// ---------------------------------------------------------------------------------------
// Labels a PO number is printed after, and payment terms (labels.ts)
// ---------------------------------------------------------------------------------------

// The number after a label is 4 to 7 digits, or a digital PO's D and five digits.
const LABELS: [string, RegExp][] = [
  ["PO", /\bp\.?\s?\/?o\.?\s*(?:no\.?|number|num\.?|#)?\s*[:#\-]?\s*(D[ \-]?[1-9]\d{4}|\d{4,7})\b/gi],
  ["Purchase order", /\bpurchase\s*order\s*(?:no\.?|number|num\.?|#)?\s*[:#\-]?\s*(D[ \-]?[1-9]\d{4}|\d{4,7})\b/gi],
  ["Order No", /\border\s*(?:no\.?|number|num\.?|#|ref\.?)\s*[:#\-]?\s*(D[ \-]?[1-9]\d{4}|\d{4,7})\b/gi],
  ["Order", /\border\s*:\s*(D[ \-]?[1-9]\d{4}|\d{4,7})\b/gi],
  ["Your order", /\b(?:your|customer|cust\.?)\s*order\b\.?\s*[:#\-]?\s*(D[ \-]?[1-9]\d{4}|\d{4,7})\b/gi],
  ["Your ref", /\b(?:your|customer|cust\.?)\s*ref(?:erence)?\.?\s*(?:no\.?|#)?\s*[:#\-]?\s*(D[ \-]?[1-9]\d{4}|\d{4,7})\b/gi],
  ["Your no", /\byour\s*(?:no\.?|number|#)\s*[:#\-]?\s*(D[ \-]?[1-9]\d{4}|\d{4,7})\b/gi],
];

// A plain "Reference" could be anything, so it counts only when its number is in the log, and
// never after a word saying whose it is ("account reference" is our account with them).
const WEAK_LABELS: [string, RegExp][] = [
  ["Reference", /\breference\s*(?:no\.?|number|#)?\s*[:#\-]?\s*(D[ \-]?[1-9]\d{4}|\d{4,7})\b/gi],
];
const OTHER_REFERENCE = /\b(?:account|our|payment|cover|bank|transaction|remittance|deposit|bpay|eft|crn|biller|unique)\W*$/i;

// labelledNumbers (labels.ts): the labels' numbers, each with its tier. A label is tier 3, below
// the PO field (1) and handwriting (2); a plain Reference comes after every other place (4).
// "Sales order" is the supplier's own number, never ours.
function labelledNumbers(content: string): { po: number; label: string; tier: number }[] {
  const out: { po: number; label: string; tier: number }[] = [];
  const groups: [[string, RegExp][], number][] = [
    [LABELS, 3],
    [WEAK_LABELS, 4],
  ];
  for (const [labels, tier] of groups) {
    for (const [label, re] of labels) {
      re.lastIndex = 0;
      let m = re.exec(content);
      while (m) {
        const before = content.substring(Math.max(0, m.index - 8), m.index).toLowerCase();
        const whose = content.substring(Math.max(0, m.index - 20), m.index);
        if (before.indexOf("sales") < 0 && (tier < 4 || !OTHER_REFERENCE.test(whose))) {
          out.push({ po: poFromToken(m[1] ?? ""), label, tier });
        }
        m = re.exec(content);
      }
    }
  }
  return out;
}

// termsOf (labels.ts): the payment terms, Document Intelligence's own field, else the words after
// "Terms:" in the text. (Production also looks in a "Terms" table cell; tables are left out.)
function termsOf(reading: AnalyzeResult, fields: { [name: string]: Field }): string {
  const field = text(fields["PaymentTerm"]).replace(/\s+/g, " ").trim();
  if (field) {
    return field;
  }
  const inText = /\bterms\s*:\s*([^\n]{2,40})/i.exec(reading.content || "");
  return inText ? (inText[1] ?? "").trim() : "";
}

/**
 * dueFromTerms (labels.ts): the due date the terms give, from the invoice date. "30 days EOM" and
 * "End of Month + 21 Days" are the end of the invoice's month plus that many days, "Net 30" the
 * invoice date plus 30, "20th of the following month" the 20th of next month, "COD" the invoice
 * date. Anything else, plain "EOM" included, gives "" for a person to enter.
 */
function dueFromTerms(terms: string, invoiceDate: string): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(invoiceDate || "");
  if (!day) {
    return "";
  }
  const y = Number(day[1]);
  const m = Number(day[2]) - 1;
  const d = Number(day[3]);
  const t = (terms || "").toLowerCase().replace(/\s+/g, " ").trim();
  let due = 0;
  const month = "(?:eom|e\\.o\\.m\\.?|end of (?:the )?month|month end|end of$)";
  const eom = new RegExp("(\\d{1,3})(?:st|nd|rd|th)? ?(?:days? )?(?:from |after |following )?(?:the )?" + month).exec(t);
  const eomPlus = new RegExp(month + " ?\\+ ?(\\d{1,3})").exec(t);
  const following =
    /(\d{1,2})(?:st|nd|rd|th)? ?(?:day )?(?:of )?(?:the )?(?:following|next) month|(\d{1,2})(?:st|nd|rd|th)? ?(?:of )?(?:the )?month following/.exec(t);
  const days = /(?:net|nett|within) ?(\d{1,3})|(\d{1,3}) ?days?/.exec(t);
  if (eom || eomPlus) {
    due = Date.UTC(y, m + 1, Number(eom ? eom[1] : eomPlus ? eomPlus[1] : "0"));
  } else if (following) {
    due = Date.UTC(y, m + 1, Number(following[1] || following[2]));
  } else if (days) {
    due = Date.UTC(y, m, d + Number(days[1] || days[2]));
  } else if (/\b(?:cod|c\.o\.d|cash on (?:delivery|supply)|due on receipt|on receipt|immediate)/.test(t)) {
    due = Date.UTC(y, m, d);
  }
  return due ? new Date(due).toISOString().substring(0, 10) + "T12:00:00Z" : "";
}

// ---------------------------------------------------------------------------------------
// From the numbers found to one verdict about the PO and its book (decide.ts)
// ---------------------------------------------------------------------------------------

interface Decision {
  status: string; // Book found / Ambiguous / Book has no single site / Flagged /
  //                 Paper or digital / Not in PO log / No PO found
  po: string;
  foundIn: string;
  book: string;
  holder: string;
  enterprise: string;
  site: string;
  confirmed: boolean;
  explanation: string;
}

/**
 * decide (decide.ts). Only the best place that produced a number in a book gets a say: a stray
 * handwritten number can't overrule the PO field, and a label can't overrule handwriting. Five
 * digits read with no D, when a digital book holds them with one, could be either PO: a person
 * decides (Paper or digital), and it never files itself.
 */
function decide(read: Candidate[], noneFound: string): Decision {
  const candidates = sameWithD(read);
  const d: Decision = { status: "", po: "", foundIn: "", book: "", holder: "", enterprise: "", site: "", confirmed: false, explanation: "" };
  const found = candidates.filter((c) => c.books.length > 0 || c.twin.length > 0);
  const topTier = found.length > 0 ? Math.min(...found.map((c) => c.tier)) : -1;
  const inBook = found.filter((c) => c.tier === topTier);
  const best = inBook[0];
  const bestBook = best?.books[0];
  const unsure = inBook.filter((c) => c.twin.length > 0);
  const trusted = inBook.filter((c) => kindOf(c) === "site");
  const trustedSites = unique(trusted.map((c) => c.books[0]?.site ?? ""));

  if (best && bestBook && unsure.length === 0) {
    d.po = String(best.po);
    d.foundIn = best.foundIn;
    d.book = rangeName(bestBook.first, bestBook.last);
    d.holder = bestBook.holder;
    d.enterprise = bestBook.enterprise;
    d.site = bestBook.site;
    d.confirmed = bestBook.confirmed;
  }

  const u = unsure[0];
  const flagged = inBook.find((c) => kindOf(c) === "flagged");
  if (candidates.length === 0) {
    d.status = "No PO found";
    d.explanation = noneFound;
  } else if (!best) {
    d.status = "Not in PO log";
    d.explanation =
      "Found " + candidates.map((c) => poName(c.po) + " (" + c.foundIn + ")").join(", ") +
      ", but no book in the log covers " + (candidates.length > 1 ? "them." : "it.");
    const digital = candidates.find((c) => c.po >= DIGITAL_FLOOR);
    if (digital) {
      d.explanation += " " + poName(digital.po) + " is a digital PO's number, from the PO app: the log has no digital book that holds it.";
    }
  } else if (u) {
    // The number as read, and no book: nothing here may suggest a site.
    const paper = u.books.map((b) => bookName(b) + " (" + (b.site || "no site") + ")").join(" and ");
    const digital = u.twin.map((b) => bookName(b) + " (" + (b.site || "no site") + ")").join(" and ");
    d.status = "Paper or digital";
    d.po = String(u.po);
    d.foundIn = u.foundIn;
    d.explanation =
      "PO " + u.po + " (" + u.foundIn + ") has no D in front. " +
      (paper ? "It could be paper PO " + u.po + ", in " + paper + ", or digital PO " : "No paper book in the log holds it; with a D it's digital PO ") +
      poName(D_BASE + u.po) + ", in " + digital + ": a person decides.";
  } else if (flagged) {
    const book = flagged.books.find((b) => b.status === "Missing");
    d.status = "Flagged";
    d.explanation = "PO " + poName(flagged.po) + " is in " + (book ? bookName(book) : "a book") + ", which the log marks Missing.";
  } else if (trustedSites.length > 1) {
    d.status = "Ambiguous";
    d.explanation = "These POs point to different sites: " + trusted.map((c) => poName(c.po) + " -> " + (c.books[0]?.site ?? "")).join(", ") + ".";
  } else if (kindOf(best) === "overlap") {
    d.status = "Ambiguous";
    d.explanation =
      "PO " + poName(best.po) + " is in more than one book: " + best.books.map((b) => bookName(b) + " (" + (b.site || "no site") + ")").join(" and ") + ".";
  } else if (kindOf(best) === "nosite" && bestBook) {
    d.status = "Book has no single site";
    d.explanation =
      "PO " + poName(best.po) + " (" + best.foundIn + ") is in " + bookName(bestBook) +
      (bestBook.site === "MIXED" ? ", which is used for several sites (" + bestBook.enterprise + ")." : ", and the log gives no site for it.");
  } else if (bestBook) {
    d.status = "Book found";
    // Production joins these with a spaced hyphen; the site's copy rules want a comma.
    d.explanation =
      "PO " + poName(best.po) + " (" + best.foundIn + ") is in " + bookName(bestBook) + ", " + (bestBook.enterprise || "no enterprise") +
      (bestBook.confirmed ? ", which is " : ", which we think is ") + bestBook.site + ".";
  }
  return d;
}

// sameWithD (decide.ts): five digits read with no D in one place and with it in another (a PO
// field says 10012, the printed "Your order D10012" beside it) are one PO, the digital one, at the
// better of their two places.
function sameWithD(candidates: Candidate[]): Candidate[] {
  const out: Candidate[] = [];
  for (const c of candidates) {
    const d = D_BASE + c.po;
    const withD = candidates.find((o) => o.po === d && d >= D_FIRST && d <= D_LAST);
    const po = withD ? d : c.po;
    const same = out.find((o) => o.po === po);
    if (same) {
      if (c.tier < same.tier) {
        same.tier = c.tier;
        same.foundIn = c.foundIn;
      }
    } else if (withD) {
      out.push({ po: d, foundIn: c.foundIn, tier: c.tier, books: withD.books, twin: [] });
    } else {
      out.push({ po: c.po, foundIn: c.foundIn, tier: c.tier, books: c.books, twin: c.twin });
    }
  }
  return out;
}

// kindOf (decide.ts). "site": one trusted site. "nosite": MIXED or blank. "overlap": the books
// disagree. "flagged": a book is marked Missing. "none": in no book as read.
function kindOf(c: Candidate): string {
  if (c.books.length === 0) {
    return "none";
  }
  if (c.books.some((b) => b.status === "Missing")) {
    return "flagged";
  }
  if (unique(c.books.map((b) => b.site)).length > 1) {
    return "overlap";
  }
  const site = c.books[0]?.site ?? "";
  return !site || site === "MIXED" ? "nosite" : "site";
}

function bookName(b: Book): string {
  return (b.holder && b.holder !== "(blank)" ? b.holder + "'s book " : "book ") + rangeName(b.first, b.last);
}

// ---------------------------------------------------------------------------------------
// Which supplier on our list an invoice is from (suppliers.ts)
// ---------------------------------------------------------------------------------------

// Every word of a name counts, weighted by how rare it is in our list: a word in many names says
// little, a word in one name says who it is. A choice is the supplier when most of its name is on
// the invoice and no other choice comes close, or when a brand read on its own is in that one
// name only.

// Words that say nothing about who the supplier is.
const SUPPLIER_FILLER = ["pty", "ltd", "inc", "co", "the", "and", "of", "as", "abn", "acn", "tax", "invoice", "receipt",
  "statement", "australia", "australian"];
// Spellings of one word.
const SUPPLIER_SAME: { [word: string]: string } = { limited: "ltd", lt: "ltd", proprietary: "pty", company: "co",
  incorporated: "inc", queensland: "qld", government: "gov", govt: "gov", department: "gov", dept: "gov", tce: "terrace",
  mt: "mount" };
// How sure is sure: the share of the choice's name found, the score both ways, its lead over the
// next choice, how few names a brand's word may be in, and how much of what was read a
// government department's name must explain.
const SUPPLIER_RULES = { ofChoice: 0.75, score: 0.6, lead: 0.15, brandIn: 2, government: 0.8 };

interface SupplierChoice {
  name: string; // as our list has it
  names: string[]; // every spelling with these words
  words: string[]; // the words of its name that must be on the invoice
  notes: string[]; // words in brackets: they count when there, but needn't be
  joined: string[]; // each word run into the next
  squashed: string; // the whole name run together
}

interface SupplierIndex {
  choices: SupplierChoice[];
  count: { [word: string]: number }; // how many of the names a word is in
  weight: { [word: string]: number };
  unknown: number; // the weight of a word in none of them
}

interface SupplierFit {
  choice: SupplierChoice;
  ofChoice: number; // how much of the choice's name the read has
  ofRead: number; // how much of the read the choice explains
  score: number; // the two together
  rarest: number; // the fewest names any word found is in
  found: number; // the weight of the choice's words found
}

// What Document Intelligence read about who the invoice is from.
interface SupplierSaid {
  name: string; // the supplier's name, often its logo
  overAddress: string; // the name over its address
  toPay: string; // the name to pay
  address: string; // the supplier's address
}

// supplierIndex (suppliers.ts): our supplier list, ready to match. Irregular Supplier is never
// picked: that's for a person to choose.
function supplierIndex(names: string[]): SupplierIndex {
  const choices: SupplierChoice[] = [];
  const count: { [word: string]: number } = {};
  for (const raw of names) {
    const name = String(raw || "").trim();
    const bare = name.replace(/\([^)]*\)/g, " ");
    const words = supplierTokens(bare);
    const notes = supplierTokens((name.match(/\([^)]*\)/g) || []).join(" "));
    if (!name || /irregular/i.test(name) || words.length === 0) {
      continue;
    }
    const key = words.concat(notes).join(" ");
    const same = choices.find((c) => c.words.concat(c.notes).join(" ") === key);
    if (same) {
      same.names.push(name);
      continue;
    }
    choices.push({ name, names: [name], words, notes, joined: wordPairs(words),
      squashed: bare.toLowerCase().replace(/['`’]/g, "").replace(/[^a-z0-9]+/g, "") });
    for (const w of unique(words.concat(notes))) {
      count[w] = (count[w] || 0) + 1;
    }
  }
  const weight: { [word: string]: number } = {};
  for (const w of Object.keys(count)) {
    weight[w] = Math.log((choices.length + 1) / ((count[w] ?? 0) + 0.5));
  }
  return { choices, count, weight, unknown: Math.log((choices.length + 1) / 0.5) };
}

/**
 * supplierFrom (suppliers.ts): our name for the supplier, from what was read: its name, the name
 * over its address, the name to pay, and the first two together. When they name different
 * suppliers, the one that says more wins. With the text it went by, for Supplier As Read.
 * (Production also tries the customer's name when Document Intelligence swaps the two; that
 * needs the group's own name, so it's left out.)
 */
function supplierFrom(said: SupplierSaid, index: SupplierIndex): { name: string; read: string } {
  const tries = [said.name, said.overAddress, said.toPay, said.name && said.overAddress ? said.name + "\n" + said.overAddress : ""]
    .filter((t) => !!t && t.trim().length > 0);
  let best: SupplierFit | null = null;
  let read = "";
  for (const t of tries) {
    const fit = readAsChoice(t, index);
    if (fit && (!best || (fit.choice !== best.choice && fit.found > best.found))) {
      best = fit;
      read = t;
    }
  }
  if (!best) {
    const first = [said.name, said.overAddress, said.toPay].filter((t) => !!t && t.trim().length > 0);
    return { name: "", read: first[0] ?? "" };
  }
  const c = branchOf(best.choice, said.address + "\n" + said.overAddress, index);
  return { name: listedSpelling(c, tries.join("\n")), read };
}

// readAsChoice (suppliers.ts): the choice one name read is, or null when it isn't clearly one.
// Each line is tried on its own and with the lines next to it. A part is sure when its best
// choice is well ahead of the next one; when sure parts name different suppliers, the best must
// be well ahead of the rest.
function readAsChoice(said: string, index: SupplierIndex): SupplierFit | null {
  const sure: SupplierFit[] = [];
  let brand: SupplierFit | null = null;
  let brands = 0;
  for (const span of readSpans(said)) {
    const fits = index.choices.map((c) => supplierFit(span.words, c, index)).filter((x) => x.score > 0);
    fits.sort((a, b) => b.score - a.score);
    const top = fits[0];
    if (top) {
      const next = fits[1]?.score ?? 0;
      if (top.ofChoice >= SUPPLIER_RULES.ofChoice && top.score >= SUPPLIER_RULES.score && top.score - next >= SUPPLIER_RULES.lead &&
          (top.choice.words.indexOf("gov") < 0 || top.ofRead >= SUPPLIER_RULES.government)) {
        sure.push(top);
      }
    }
    // A brand on its own, at the top of the name: all of it in one name only, by a word few
    // names have.
    const whole = fits.filter((x) => x.ofRead >= 0.999);
    const only = whole[0];
    if (span.top && whole.length === 1 && only && only.rarest <= SUPPLIER_RULES.brandIn && (!brand || brand.choice !== only.choice)) {
      brand = only;
      brands++;
    }
  }
  sure.sort((a, b) => b.score - a.score);
  const first = sure[0];
  if (first) {
    const rival = sure.find((x) => x.choice !== first.choice);
    return !rival || first.score - rival.score >= SUPPLIER_RULES.lead ? first : null;
  }
  return brands === 1 ? brand : null;
}

// supplierFit (suppliers.ts): how much of the choice's name the read has, and of the read the
// choice explains, each by the words' weights. A word may be one letter off, two words may be
// one ("Ag Tech" and AgTech), and a long run of letters may be the name run together.
function supplierFit(read: string[], c: SupplierChoice, index: SupplierIndex): SupplierFit {
  let rarest = Infinity;
  const inChoice = c.words.map((t) => read.some((r) => oneOff(r, t)));
  const inRead = read.map((r) => c.words.some((t) => oneOff(r, t)));
  read.forEach((r, k) => {
    const note = c.notes.filter((t) => oneOff(r, t))[0];
    if (!inRead[k] && note !== undefined) {
      inRead[k] = true;
      rarest = Math.min(rarest, index.count[note] || 0);
    }
  });
  // Two words run together are compared letter for letter (one misread, none more or less).
  wordPairs(read).forEach((p, k) => {
    c.words.forEach((t, i) => {
      if (nearly(p, t)) {
        inChoice[i] = true;
        inRead[k] = true;
        inRead[k + 1] = true;
      }
    });
  });
  read.forEach((r, k) => {
    c.joined.forEach((p, i) => {
      if (nearly(r, p)) {
        inRead[k] = true;
        inChoice[i] = true;
        inChoice[i + 1] = true;
        rarest = 1;
      }
    });
    if (!inRead[k] && r.length >= 8 && c.squashed.indexOf(r) >= 0) {
      inRead[k] = true;
      rarest = 1;
      c.words.forEach((t, i) => {
        if (r.indexOf(t) >= 0) {
          inChoice[i] = true;
        }
      });
    }
  });
  const weigh = (w: string) => index.weight[w] ?? index.unknown;
  let found = 0;
  let all = 0;
  c.words.forEach((w, i) => {
    all += weigh(w);
    if (inChoice[i]) {
      found += weigh(w);
      rarest = Math.min(rarest, index.count[w] || 0);
    }
  });
  let explained = 0;
  let total = 0;
  read.forEach((w, i) => {
    total += weigh(w);
    if (inRead[i]) {
      explained += weigh(w);
    }
  });
  const ofChoice = all > 0 ? found / all : 0;
  const ofRead = total > 0 ? explained / total : 0;
  const score = ofChoice + ofRead > 0 ? (2 * ofChoice * ofRead) / (ofChoice + ofRead) : 0;
  return { choice: c, ofChoice, ofRead, score, rarest, found };
}

// oneOff (suppliers.ts): the same word, allowing one letter misread, or one letter more or less
// in a long word.
function oneOff(x: string, y: string): boolean {
  if (x.length === y.length) {
    return nearly(x, y);
  }
  const a = x.length < y.length ? x : y;
  const b = x.length < y.length ? y : x;
  if (a.length < 6 || b.length !== a.length + 1) {
    return false;
  }
  let i = 0;
  while (i < a.length && a.charAt(i) === b.charAt(i)) {
    i++;
  }
  return a.substring(i) === b.substring(i + 1);
}

// readSpans (suppliers.ts): the parts of a name read worth trying, each line and up to three lines
// together, and whether the part starts at the top. "T/A" and "trading as" start a line; a line
// ending in "and", "&", "of" or "-" goes on to the next.
function readSpans(said: string): { words: string[]; top: boolean }[] {
  const raw = said.replace(/\bt\s*\/\s*as?\b|\btrading\s+as\b/gi, "\n").split(/\r?\n/);
  const whole: string[] = [];
  for (const line of raw) {
    const last = whole[whole.length - 1];
    if (last !== undefined && /(\band|&|\bof|\bfor|\bthe|-)\s*$/i.test(last)) {
      whole[whole.length - 1] = last + " " + line;
    } else {
      whole.push(line);
    }
  }
  const lines = whole.map((l) => supplierTokens(l)).filter((t) => t.length > 0);
  const out: { words: string[]; top: boolean }[] = [];
  for (let a = 0; a < lines.length; a++) {
    let words: string[] = [];
    for (let b = a; b < lines.length && b < a + 3; b++) {
      words = words.concat(lines[b] ?? []);
      out.push({ words, top: a === 0 });
    }
  }
  return out;
}

// supplierTokens (suppliers.ts): a name's words, lower case, plurals and apostrophes off, single
// letters joined (B&W), P/L as Pty Ltd, and the filler left out.
function supplierTokens(name: string): string[] {
  const s = (name || "")
    .toLowerCase()
    .replace(/['`’]/g, "")
    .replace(/\bp\s*\/\s*l\b/g, " pty ltd ")
    .replace(/\bnorthern\s+territory\b/g, " nt ")
    .replace(/\bnew\s+south\s+wales\b/g, " nsw ")
    .replace(/\b([a-z0-9])\s+and\s+([a-z0-9])\b/g, "$1$2")
    .replace(/\b([a-z0-9])\s*&\s*([a-z0-9])\b/g, "$1$2")
    .replace(/\./g, "")
    .replace(/\b([a-z])\s+(?=[a-z]\b)/g, "$1");
  const out: string[] = [];
  const parts = s.split(/[^a-z0-9]+/).filter((w) => w.length > 0);
  parts.forEach((raw, i) => {
    // A single letter that starts a name is part of it.
    if (raw.length === 1 && i === 0 && parts.length > 1) {
      out.push(raw);
      return;
    }
    let w = SUPPLIER_SAME[raw] || raw;
    if (w.length > 4 && /ies$/.test(w)) {
      w = w.substring(0, w.length - 3) + "y";
    } else if (w.length > 3 && /[^s]s$/.test(w)) {
      w = w.substring(0, w.length - 1);
    }
    w = SUPPLIER_SAME[w] || w;
    if (w.length >= 2 && SUPPLIER_FILLER.indexOf(w) < 0) {
      out.push(w);
    }
  });
  return out;
}

function wordPairs(words: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < words.length; i++) {
    out.push((words[i] ?? "") + (words[i + 1] ?? ""));
  }
  return out;
}

// branchOf (suppliers.ts): a more specific choice of the same supplier whose extra words are all
// in its address (a supplier's branch in one town).
function branchOf(c: SupplierChoice, address: string, index: SupplierIndex): SupplierChoice {
  const where = supplierTokens(address);
  if (where.length === 0) {
    return c;
  }
  const more = index.choices.filter((x) => x !== c && x.words.length > c.words.length && c.words.every((w) => x.words.indexOf(w) >= 0) &&
    x.words.filter((w) => c.words.indexOf(w) < 0).every((w) => where.some((a) => oneOff(a, w))));
  return more.length === 1 && more[0] ? more[0] : c;
}

// listedSpelling (suppliers.ts): of a supplier listed under more than one spelling, the longest
// one the invoice has, else the first in the list.
function listedSpelling(c: SupplierChoice, said: string): string {
  const flat = (v: string) => " " + v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
  const had = c.names.filter((n) => flat(said).indexOf(flat(n)) >= 0);
  had.sort((a, b) => b.length - a.length);
  return had[0] ?? c.name;
}

// nearly (suppliers.ts): the same word, allowing one misread letter in a word of five or more.
function nearly(x: string, y: string): boolean {
  if (x === y) {
    return true;
  }
  if (x.length < 5 || x.length !== y.length) {
    return false;
  }
  let differ = 0;
  for (let i = 0; i < x.length; i++) {
    if (x.charAt(i) !== y.charAt(i)) {
      differ++;
    }
  }
  return differ <= 1;
}

// ---------------------------------------------------------------------------------------
// The site an invoice's addresses name: a suggestion for a person, never a decision (address.ts)
// ---------------------------------------------------------------------------------------

/**
 * siteFromAddresses (address.ts): looked for where the goods went (ship to, site), then who it's
 * billed to, then what someone wrote on it (the PO field, handwriting); the first of those that
 * names a site has the say. This never files anything: an invoice files itself only on its PO.
 */
function siteFromAddresses(fields: { [name: string]: Field }, handwritten: string[]): { sites: string; read: string } {
  const said = (names: string[]): string => {
    const lines: string[] = [];
    for (const n of names) {
      for (const line of addressLines(text(fields[n]))) {
        if (!lines.some((l) => l.toLowerCase() === line.toLowerCase())) {
          lines.push(line);
        }
      }
    }
    return lines.join(", ");
  };
  const places: { label: string; text: string }[][] = [
    [
      { label: "Ship to", text: said(["ShippingAddressRecipient", "ShippingAddress"]) },
      { label: "Site", text: said(["ServiceAddressRecipient", "ServiceAddress"]) },
    ],
    [{ label: "Bill to", text: said(["CustomerName", "CustomerAddressRecipient", "CustomerAddress", "BillingAddressRecipient", "BillingAddress"]) }],
    [{ label: "PO field", text: said(["PurchaseOrder"]) }, ...handwritten.map((h) => ({ label: "Handwritten", text: h }))],
  ];
  for (const tier of places) {
    const sites: string[] = [];
    const read: string[] = [];
    for (const place of tier) {
      const named = sitesNamed(place.text);
      for (const s of named) {
        if (sites.indexOf(s) < 0) {
          sites.push(s);
        }
      }
      if (named.length > 0) {
        read.push(place.label + ": " + place.text);
      }
    }
    if (sites.length > 0) {
      return { sites: sites.join(", "), read: read.join("; ") };
    }
  }
  return { sites: "", read: "" };
}

function addressLines(value: string): string[] {
  return (value || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, ""))
    .filter((l) => l.length > 0);
}

// sitesNamed (address.ts): the sites a text names, read word by word: a name may run into the
// next word or be split, and may have a letter or two misread. Where two names fit at the same
// word, the longer.
function sitesNamed(value: string): string[] {
  const words = (value || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 0);
  const names = SITE_NAMES.map(([spelt, sites, most]) => {
    const parts = spelt.toLowerCase().split(/[^a-z0-9]+/);
    return { name: parts.join(""), words: parts.length, most, sites };
  });
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    let best: string[] = [];
    let bestLength = 0;
    for (const n of names) {
      const run = words.slice(i, i + n.words + 1).join("").substring(0, n.name.length + n.most);
      if (n.name.length > bestLength && run.charAt(0) === n.name.charAt(0) && editsToStart(n.name, run) <= n.most) {
        best = n.sites;
        bestLength = n.name.length;
      }
    }
    for (const s of best) {
      if (out.indexOf(s) < 0) {
        out.push(s);
      }
    }
  }
  return out;
}

// editsToStart (address.ts): how many letters misread, missing or extra make the start of run
// into name. Whatever follows in run doesn't count.
function editsToStart(name: string, run: string): number {
  let row: number[] = [];
  for (let j = 0; j <= run.length; j++) {
    row.push(j);
  }
  for (let i = 1; i <= name.length; i++) {
    const next: number[] = [i];
    for (let j = 1; j <= run.length; j++) {
      const cost = name.charAt(i - 1) === run.charAt(j - 1) ? 0 : 1;
      next.push(Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + cost));
    }
    row = next;
  }
  return Math.min(...row);
}

// ---------------------------------------------------------------------------------------
// Sites that file by person (folders.ts)
// ---------------------------------------------------------------------------------------

// In a year a site files by person, its year folder holds a folder per book holder, with the
// month folders inside: "FY27 - Odette". The flow passes what it found as "PWF|FY27 - Odette;".
const PERSON_FOLDER = /^(FY\d{2})\s*(?:Invoices?\s*)?-\s*(.+)$/i;

interface PersonFolder {
  name: string;
  folder: string;
}

// site -> year -> its person folders.
type PersonFolders = { [site: string]: { [fy: string]: PersonFolder[] } };

// personFoldersFrom (folders.ts)
function personFoldersFrom(found: string | undefined): PersonFolders {
  const out: PersonFolders = {};
  for (const entry of (found || "").split(";")) {
    const bar = entry.indexOf("|");
    if (bar < 0) continue;
    const site = entry.substring(0, bar).trim().toUpperCase();
    const folder = entry.substring(bar + 1).trim();
    const m = PERSON_FOLDER.exec(folder);
    const fy = m?.[1];
    const name = m?.[2];
    if (!site || !fy || !name || /^\d+$/.test(name.trim())) continue;
    const years = out[site] || (out[site] = {});
    (years[fy.toUpperCase()] || (years[fy.toUpperCase()] = [])).push({ name: name.trim(), folder });
  }
  return out;
}

function personKey(name: string): string {
  return (name || "").toLowerCase().replace(/\s+/g, " ").trim();
}

// holderFits (folders.ts): whether a book's holder goes in the folder of this name: the name, or
// the name and more, as a word.
function holderFits(holder: string, name: string): boolean {
  const h = personKey(holder);
  const n = personKey(name);
  return n !== "" && (h === n || h.indexOf(n + " ") === 0);
}

// personOf (folders.ts): the person whose folder a filed invoice is in.
function personOf(fileFolder: string): string {
  const m = /^FY\d{2}\/FY\d{2}\s*(?:Invoices?\s*)?-\s*([^/]+)\//i.exec(fileFolder || "");
  return m?.[1] ? m[1].trim() : "";
}

interface PersonPick {
  folder: string;
  person: string;
  why: string; // when set, why it can't go anywhere yet: for the person who forwards it
}

// personFolder (folders.ts): where an invoice for a site goes, given its month folder: there, or,
// in a year the site files by person, inside the book holder's folder.
function personFolder(site: string, month: string, person: string, found: PersonFolders): PersonPick {
  const fy = month.split("/")[0] ?? "";
  const there = found[site]?.[fy] ?? [];
  if (there.length === 0) return { folder: month, person: "", why: "" };
  // When two fit, the longer name.
  const pick = there.filter((p) => holderFits(person, p.name)).sort((a, b) => personKey(b.name).length - personKey(a.name).length)[0];
  if (pick) return { folder: fy + "/" + pick.folder + "/" + (month.split("/")[1] ?? ""), person: pick.name, why: "" };
  const names = " (there are: " + there.map((p) => p.name).join(", ") + ").";
  return { folder: "", person: "", why: site + " files " + fy + "'s invoices by person, and " +
    (personKey(person) === "" ? "its PO book has no Taken By in the log" : person.trim() + " has no folder in " + fy) + names };
}

// ---------------------------------------------------------------------------------------
// What a file is, its fingerprints, and copies (repeats.ts)
// ---------------------------------------------------------------------------------------

// A row of the Invoices list as the flow's Already read step sends it: only what the checks read.
export interface EarlierRow {
  ID: number;
  Title: string;
  ContentKey: string;
  InvoiceKey: string;
  InvoiceNo: string;
  Total: number | null;
  InvoiceDate: string | null;
  POField: string;
  PONumber: number | null;
  Filing: string;
  FileTo: string;
  FileFolder: string;
}

// One invoice read in this run, when its file arrived (copies are taken in that order), its text.
interface Received {
  row: InvoiceRow;
  created: string;
  content: string;
}

/** An earlier row to change in the Invoices list: one that a later copy replaced. */
export interface RowUpdate {
  id: number;
  fields: { Filing: string; FilingNote: string; SameAs: string };
}

// Everything read so far in one shape: a row of the list, or a row of this run.
interface Known {
  id: number; // the list item's ID; 0 for a row of this run
  row: InvoiceRow | null; // a row of this run, changed in place
  name: string;
  contentKey: string;
  invoiceKey: string;
  invoiceNo: string;
  total: number | null;
  date: string; // 2026-10-29, or ""
  po: string; // its PO number, or ""
  filing: string;
  fileTo: string;
  fileFolder: string;
}

// Filing values of a copy that has left the queue.
const GONE = ["Repeat", "Replaced"];
// Filing values of an invoice that has gone to a site, or is going by the rule.
const FORWARDED = ["Auto", "Would file", "To file", "Filed"];
/** Filing of a file that isn't an invoice, set aside as it's read. */
export const NOT_INVOICE = "Not an invoice";
/** How sure Document Intelligence must be of an invoice number for the number to count. */
export const NUMBER_SURE = 0.8;

/**
 * contentKey (repeats.ts): the text read, as a fingerprint. Only letters and digits count, so the
 * same file sent twice, or rebuilt by the supplier's software with the same text, gives the same
 * key. Too little text gives none, so two blank scans are never taken for one document.
 */
export function contentKey(content: string): string {
  const plain = (content || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return plain.length < 40 ? "" : plain.length.toString(36) + "-" + hash53(plain);
}

// hash53 (repeats.ts): cyrb53, a 53-bit string hash, in hex.
function hash53(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/**
 * documentKind (repeats.ts): what the document says it is. A credit note is kept, and never
 * counts as a copy of the invoice it credits. A statement, a payment or remittance advice, a
 * reminder about a bill, or a receipt for a payment is set aside when its heading (the first 400
 * characters) says so, unless it's a tax invoice too. A file with enough text and nothing on it
 * like a bill (a delivery docket, minutes, a poster) is set aside as "other".
 */
export function documentKind(content: string): string {
  // One space between words, as "Amount" and "due" can be read on two lines.
  const text = (content || "").toLowerCase().replace(/\s+/g, " ");
  const head = text.substring(0, 400);
  if (/\b(credit|adjustment)\s+(note|memo)\b/.test(text.substring(0, CREDIT_HEAD))) {
    return "credit";
  }
  const taxInvoice = text.indexOf("tax invoice") >= 0;
  if (saysStatement(content) && !taxInvoice) {
    return "statement";
  }
  if (/\b(payment|remittance)\s+advice\b/.test(head) && !taxInvoice) {
    return "advice";
  }
  if (REMINDER.test(head) && !taxInvoice) {
    return "reminder";
  }
  if (/\breceipt\b/.test(head.replace(NOT_A_RECEIPT, "")) && !taxInvoice) {
    return "receipt";
  }
  if (text.replace(/[^a-z0-9]/g, "").length >= ENOUGH_TEXT && !BILL_WORDS.test(text.replace(NOT_A_RECEIPT, ""))) {
    return "other";
  }
  return "invoice";
}

// saysStatement (repeats.ts): its heading says statement (a statement of attainment, a first aid
// certificate, isn't one).
function saysStatement(content: string): boolean {
  const head = (content || "").toLowerCase().replace(/\s+/g, " ").substring(0, 400);
  return /\bstatement\b/.test(head) && head.indexOf("statement of attainment") < 0;
}

// What a bill has on it somewhere: invoice, receipt, an amount or date due, a renewal notice, a
// credit or adjustment note, an account sale or its proceeds, or a total in dollars.
const BILL_WORDS = new RegExp("invoice|receipt|amount due|amount payable|total due|balance due|due date|" +
  "payment due|please pay|renewal notice|\\bbill\\b|credit note|adjustment note|account sale|proceeds|" +
  "\\btotal\\b[^a-z0-9]{0,6}\\$");
// "Receipt" that isn't a receipt: payment terms (due on receipt), or the receipt of something else.
const NOT_A_RECEIPT = /\b(on|upon|of|after) receipt\b|\breceipt of\b/g;
// Fewer letters and digits read than this, and a file is never taken for something other than a bill.
const ENOUGH_TEXT = 100;
// How far down a credit note says so: some suppliers print their branches first.
const CREDIT_HEAD = 1200;
// What a reminder about a bill calls itself.
const REMINDER = new RegExp("\\b(disconnection|payment reminder|reminder notice|friendly reminder|overdue (notice|reminder|account)|" +
  "final (notice|reminder)|past due|letter of demand)\\b");

// asideNote (repeats.ts): why a file that isn't an invoice was set aside.
function asideNote(kind: string, content: string): string {
  if (kind === "statement") {
    return "A statement, not an invoice: set aside.";
  }
  if (kind === "advice") {
    const remittance = /\bremittance\s+advice\b/.test((content || "").toLowerCase().substring(0, 400));
    return (remittance ? "A remittance advice" : "A payment advice") + ", not an invoice: set aside.";
  }
  if (kind === "reminder") {
    return "A reminder about a bill, not an invoice: set aside.";
  }
  if (kind === "receipt") {
    return "A receipt for a payment, not an invoice: set aside.";
  }
  return "Not an invoice: nothing on it says invoice, receipt or amount due. Set aside.";
}

// numberKey (repeats.ts): an invoice number as a key, letters and digits only, without a leading
// "INV", "No." or zeros, as the same number is read "INV-0029" on one copy and "0029" on another.
function numberKey(id: string): string {
  return (id || "").toUpperCase().replace(/[^A-Z0-9]/g, "")
    .replace(/^(TAXINVOICE|INVOICE|INV|NO)(?=[0-9])/, "").replace(/^0+(?=[0-9])/, "");
}

/**
 * invoiceKey (repeats.ts): which supplier's which invoice it is, when that's clear: one invoice in
 * the file, its number read at least 80% sure, a supplier named, and an invoice or a credit note
 * (a credit note's own number counts, however sure). Otherwise "", and only its text can show
 * that it's a copy.
 */
function invoiceKey(v: InvoiceRow, reading: AnalyzeResult): string {
  const documents = reading.documents || [];
  const fields: { [name: string]: Field } = documents.length === 1 ? documents[0]?.fields || {} : {};
  const id = fields["InvoiceId"];
  const sure = !!id && id.confidence !== undefined && id.confidence >= NUMBER_SURE;
  const kind = documentKind(reading.content || "");
  const credit = kind === "credit" && documents.length === 1 ? creditNote(reading.content || "", text(id)) : null;
  const number = credit && credit.number ? numberKey(credit.number) : sure ? numberKey(text(id)) : "";
  const supplier = supplierKey(v);
  if ((kind !== "invoice" && kind !== "credit") || !supplier || number.length < 3) {
    return "";
  }
  return kind + "|" + supplier + "|" + number;
}

// supplierKey (repeats.ts): our name for it, else the name read, letters and digits only.
function supplierKey(v: InvoiceRow): string {
  return (v.Supplier || v.SupplierRead || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// keyRow (repeats.ts): a row just read gets its two keys.
function keyRow(v: InvoiceRow, item: Reading) {
  const reading = item.reading;
  const read = !!reading && v.Status !== "Not read";
  v.ContentKey = read && reading ? contentKey(reading.content || "") : "";
  v.InvoiceKey = read && reading ? invoiceKey(v, reading) : "";
}

function knownFromList(e: EarlierRow): Known {
  return { id: e.ID, row: null, name: e.Title, contentKey: e.ContentKey, invoiceKey: e.InvoiceKey, invoiceNo: e.InvoiceNo,
    total: e.Total, date: (e.InvoiceDate || "").substring(0, 10), po: poOf(e.PONumber, e.POField), filing: e.Filing,
    fileTo: e.FileTo, fileFolder: e.FileFolder };
}

function knownFromRow(v: InvoiceRow): Known {
  return { id: 0, row: v, name: v.Title, contentKey: v.ContentKey, invoiceKey: v.InvoiceKey, invoiceNo: v.InvoiceNo,
    total: v.Total, date: (v.InvoiceDate || "").substring(0, 10), po: poOf(v.PONumber, v.POField), filing: v.Filing,
    fileTo: v.FileTo, fileFolder: v.FileFolder };
}

// poOf (repeats.ts): its PO number, the one found in a book, else the first number in the PO
// field as read.
function poOf(poNumber: number | null, poField: string): string {
  if (poNumber !== null && poNumber > 0) {
    return String(poNumber);
  }
  const found = numbersIn(poField.replace(/\s*\(\d+% sure\)$/, ""));
  return found[0] !== undefined ? String(found[0]) : "";
}

/**
 * sortRepeats (repeats.ts): each invoice read in this run against everything read before it, in
 * the order the files arrived. The same text as a file already read is a Repeat. The same
 * supplier's same invoice number with other text is a later copy: while the earlier copy waits,
 * the later one replaces it; once the earlier copy has gone to a site, the later one takes its
 * place if its PO, total or date changed, and is otherwise a Repeat. Changes this run's rows in
 * place, and returns the earlier rows to mark Replaced.
 */
function sortRepeats(received: Received[], earlier: EarlierRow[], now: Date, people: PersonFolders): RowUpdate[] {
  setAsideStatements(received);
  const known: Known[] = earlier.map((e) => knownFromList(e)).sort((a, b) => a.id - b.id);
  const updates: RowUpdate[] = [];
  const ordered = received.slice().sort((a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : 0));
  for (const r of ordered) {
    const v = r.row;
    if (v.Filing === NOT_INVOICE) {
      continue; // what isn't an invoice is never a copy, and nothing is a copy of it
    }
    const mine = knownFromRow(v);
    const sameText = v.ContentKey ? latest(known, (k) => k.contentKey === v.ContentKey) : undefined;
    const found = v.InvoiceKey ? latest(known, (k) => k.invoiceKey === v.InvoiceKey) : undefined;
    const sameInvoice = found && GONE.indexOf(found.filing) < 0 ? found : undefined;
    if (sameText) {
      markRepeat(v, sameText, "the same text");
    } else if (sameInvoice) {
      const changes = changesBetween(sameInvoice, mine);
      const what = changes.length > 0 ? changes.join(", ") : "same PO, total and date";
      const forwarded = FORWARDED.indexOf(sameInvoice.filing) >= 0 && !!sameInvoice.fileTo;
      if (!forwarded) {
        v.SameAs = sameInvoice.name;
        v.FilingNote = "Latest copy of invoice " + v.InvoiceNo + ": replaces " + sameInvoice.name + " (" + what + "). " + v.FilingNote;
        replace(sameInvoice, v, what, updates);
      } else if (changes.length > 0) {
        if (takePlace(v, sameInvoice, what, r.created, now, people)) {
          replace(sameInvoice, v, what, updates);
        }
      } else {
        markRepeat(v, sameInvoice, "invoice " + v.InvoiceNo + " again, already forwarded to " + sameInvoice.fileTo + ", with the " + what);
      }
    }
    mine.filing = v.Filing;
    mine.fileTo = v.FileTo;
    known.push(mine);
  }
  return updates;
}

/**
 * setAsideStatements (repeats.ts): a statement that's a tax invoice too, sent with the invoices it
 * lists, each as its own PDF. Its heading says statement, and two or more invoices of this run
 * from the same supplier, whose numbers it prints, add up to its total to the cent: so it's set
 * aside like any statement, before anything can be taken for a copy of it, and nobody pays twice.
 * Otherwise it waits for a person, as a statement that is the bill itself does.
 */
function setAsideStatements(received: Received[]) {
  for (const r of received) {
    const v = r.row;
    if ((v.Filing !== "Waiting" && v.Filing !== "Auto") || v.Total === null || !saysStatement(r.content)) {
      continue;
    }
    const printed = r.content.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const listed: InvoiceRow[] = [];
    for (const o of received) {
      const w = o.row;
      const number = numberKey(w.InvoiceNo);
      if (o !== r && w.Filing !== NOT_INVOICE && documentKind(o.content) === "invoice" && w.Total !== null &&
          supplierKey(w) === supplierKey(v) && number.length >= 5 && printed.indexOf(number) >= 0 &&
          !listed.some((x) => numberKey(x.InvoiceNo) === number)) {
        listed.push(w);
      }
    }
    const sum = listed.reduce((s, w) => s + (w.Total || 0), 0);
    if (listed.length >= 2 && Math.abs(sum - v.Total) < 0.005) {
      const numbers = listed.map((w) => w.InvoiceNo);
      v.Filing = NOT_INVOICE;
      v.FileTo = "";
      v.FileFolder = "";
      v.InvoiceKey = "";
      v.FilingNote = "A statement, not an invoice: its invoices " + numbers.slice(0, -1).join(", ") + " and " +
        numbers[numbers.length - 1] + " came on their own. Set aside.";
    }
  }
}

// latest (repeats.ts): the latest copy that matches and is still in play; else the latest that
// matches at all.
function latest(known: Known[], test: (k: Known) => boolean): Known | undefined {
  let gone: Known | undefined = undefined;
  for (let i = known.length - 1; i >= 0; i--) {
    const k = known[i];
    if (k && test(k)) {
      if (GONE.indexOf(k.filing) < 0) {
        return k;
      }
      gone = gone || k;
    }
  }
  return gone;
}

/** changesBetween (repeats.ts): what changed between two copies of an invoice that matters for
    paying it: the PO, the total (by half a cent or more), or the invoice date. */
function changesBetween(before: Known, after: Known): string[] {
  const out: string[] = [];
  if (before.po !== after.po) {
    // As people write them: D10012 for a digital PO.
    const shown = (po: string): string => poName(Number(po));
    out.push(!before.po ? "PO " + shown(after.po) + " added" : !after.po ? "PO " + shown(before.po) + " gone" :
      "PO " + shown(before.po) + ", now " + shown(after.po));
  }
  if (before.total !== null && after.total !== null && Math.abs(before.total - after.total) >= 0.005) {
    out.push("total " + dollars(before.total) + ", now " + dollars(after.total));
  }
  if (before.date && after.date && before.date !== after.date) {
    out.push("dated " + dayMonthYear(before.date) + ", now " + dayMonthYear(after.date));
  }
  return out;
}

/** dollars (repeats.ts): 1552.02 as $1,552.02. */
export function dollars(amount: number): string {
  return "$" + amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// markRepeat (repeats.ts): a copy, out of the queue, never filed, the copy it repeats named.
function markRepeat(v: InvoiceRow, of: Known, why: string) {
  v.Filing = "Repeat";
  v.FileTo = "";
  v.FileFolder = "";
  v.SameAs = of.name;
  v.FilingNote = "A repeat of " + of.name + ": " + why + ".";
}

// takePlace (repeats.ts): a later copy of an invoice already forwarded, with something changed.
// It goes where the earlier one went, into the month open now, and into the same person's folder
// on a site that files by person; unless its own PO already files it. When that person's folder
// isn't there, it waits for a person instead and the earlier one stays: false.
function takePlace(v: InvoiceRow, before: Known, what: string, created: string, now: Date, found: PersonFolders): boolean {
  v.SameAs = before.name;
  if (v.Filing === "Auto") {
    v.FilingNote = "Takes the place of " + before.name + ", forwarded to " + before.fileTo + " (" + what + "). " + v.FilingNote;
    return true;
  }
  const month = monthFolder(v.InvoiceDate ? v.InvoiceDate.substring(0, 10) : "", created, now);
  const place = personFolder(before.fileTo, month.folder, personOf(before.fileFolder) || (v.BookSite === before.fileTo ? v.Holder : ""), found);
  if (place.why) {
    v.FilingNote = "A later copy of " + before.name + ", forwarded to " + before.fileTo + " (" + what + "), so it waits: " + place.why;
    return false;
  }
  v.FileTo = before.fileTo;
  v.FileFolder = place.folder;
  v.Filing = "Auto";
  v.FilingNote = "Takes the place of " + before.name + ", forwarded to " + before.fileTo + (place.person ? ", " + place.person + "'s folder" : "") +
    " (" + what + ")." + (month.note ? " " + month.note : "");
  return true;
}

// replace (repeats.ts): the earlier copy leaves the queue, or the site, for the later one.
function replace(before: Known, by: InvoiceRow, what: string, updates: RowUpdate[]) {
  const note = "Replaced by " + by.Title + ", a later copy of invoice " + by.InvoiceNo + " (" + what + ").";
  before.filing = "Replaced";
  if (before.row) {
    before.row.Filing = "Replaced";
    before.row.FilingNote = note;
    before.row.SameAs = by.Title;
  } else if (before.id > 0) {
    updates.push({ id: before.id, fields: { Filing: "Replaced", FilingNote: note, SameAs: by.Title } });
  }
}

// ---------------------------------------------------------------------------------------
// One night's run (invoices.main.ts)
// ---------------------------------------------------------------------------------------

/** The miniature's own record of one file's way through the night, stage by stage. Production
    writes only the final row; this keeps what each rule said before the next one ran. */
export interface FileTrace {
  decided: { status: string; explanation: string }; // checkInvoice, through decide
  kind: string; // documentKind
  filed: { filing: string; fileTo: string; fileFolder: string; note: string }; // fileOrWait
  keyed: { contentKey: string; invoiceKey: string }; // keyRow
}

export interface Night {
  rows: InvoiceRow[]; // one per file, in the order read
  traces: FileTrace[];
  updates: RowUpdate[]; // earlier rows that a later copy replaced
  summary: string; // the run's own one-line summary
}

/**
 * main (invoices.main.ts), as runNight: one night's files, read in order, each checked, filed or
 * kept waiting, and keyed; then every copy sorted across the night. `earlier` is the newest rows
 * of the Invoices list, `folders` the person folders the flow found on the sites, and `now` the
 * time the check runs.
 */
export function runNight(readings: Reading[], books: Book[], suppliers: string[], earlier: EarlierRow[], folders: string, now: Date): Night {
  const index = supplierIndex(suppliers);
  const found = personFoldersFrom(folders);
  const rows: InvoiceRow[] = [];
  const traces: FileTrace[] = [];
  const received: Received[] = [];
  for (const r of readings) {
    const content = r.reading ? r.reading.content || "" : "";
    const checked = checkInvoice(r, books);
    const decided = { status: checked.Status, explanation: checked.Explanation };
    const row = fileOrWait(checked, r, index, found, now);
    const filed = { filing: row.Filing, fileTo: row.FileTo, fileFolder: row.FileFolder, note: row.FilingNote };
    keyRow(row, r);
    rows.push(row);
    traces.push({ decided, kind: documentKind(content), filed, keyed: { contentKey: row.ContentKey, invoiceKey: row.InvoiceKey } });
    received.push({ row, created: r.created || "", content });
  }
  const updates = sortRepeats(received, earlier, now, found);
  const repeats = rows.filter((v) => v.Filing === "Repeat").length;
  const later = rows.filter((v) => v.SameAs !== "" && v.Filing !== "Repeat" && v.Filing !== "Replaced").length;
  const summary = rows.length + (rows.length === 1 ? " new invoice read" : " new invoices read") +
    (repeats > 0 ? ", " + repeats + (repeats === 1 ? " repeat" : " repeats") : "") +
    (later > 0 ? ", " + later + " replacing an earlier copy" : "") + setAside(rows);
  return { rows, traces, updates, summary };
}

// setAside (invoices.main.ts): what was set aside as not an invoice, for the summary: ", 1
// statement, 1 payment advice and 1 other file set aside", or "" when nothing was.
function setAside(rows: InvoiceRow[]): string {
  const notes = rows.filter((v) => v.Filing === NOT_INVOICE).map((v) => v.FilingNote);
  const statements = notes.filter((n) => n.indexOf("A statement,") === 0).length;
  const advices = notes.filter((n) => n.indexOf(" advice, not an invoice") > 0).length;
  const others = notes.length - statements - advices;
  const parts: string[] = [];
  if (statements > 0) {
    parts.push(statements + (statements === 1 ? " statement" : " statements"));
  }
  if (advices > 0) {
    parts.push(advices + (advices === 1 ? " payment advice" : " payment advices"));
  }
  if (others > 0) {
    parts.push(others + (parts.length > 0 ? (others === 1 ? " other file" : " other files") :
      others === 1 ? " file that isn't an invoice" : " files that aren't invoices"));
  }
  if (parts.length === 0) {
    return "";
  }
  return ", " + (parts.length === 1 ? parts[0] : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1]) + " set aside";
}

/**
 * fileOrWait (invoices.main.ts). The one rule for filing without a person: its PO is in a book
 * whose site is confirmed. Such an invoice is marked Auto, into its month's folder (on a site that
 * files by person, inside the book holder's folder). Everything else waits, with its reason. What
 * isn't an invoice is set aside first, so a PO number on it can't file it either.
 */
function fileOrWait(v: InvoiceRow, item: Reading, suppliers: SupplierIndex, found: PersonFolders, now: Date): InvoiceRow {
  const fields: { [name: string]: Field } = item.reading ? fieldsOf(item.reading) : {};
  const supplier = supplierFrom({ name: text(fields["VendorName"]), overAddress: text(fields["VendorAddressRecipient"]),
    toPay: text(fields["RemittanceAddressRecipient"]), address: text(fields["VendorAddress"]) }, suppliers);
  v.Supplier = supplier.name;
  v.SupplierRead = supplier.read;
  const content = item.reading ? item.reading.content || "" : "";
  const named = siteFromAddresses(fields, item.reading ? handwritingOf(item.reading) : []);
  v.AddressSite = named.sites;
  v.AddressRead = named.read;
  const kind = documentKind(content);
  if (kind !== "invoice" && kind !== "credit") {
    v.FileTo = "";
    v.FileFolder = "";
    v.Filing = NOT_INVOICE;
    v.FilingNote = asideNote(kind, content);
    return v;
  }
  const month = monthFolder(v.InvoiceDate ? v.InvoiceDate.substring(0, 10) : "", item.created || "", now);
  const place = personFolder(v.BookSite, month.folder, v.Holder, found);
  if (v.Status === "Book found" && v.SiteConfirmed && SITE_CODES.indexOf(v.BookSite) >= 0 && !place.why) {
    v.FileTo = v.BookSite;
    v.FileFolder = place.folder;
    v.Filing = "Auto";
    v.FilingNote = "Files itself: PO " + (v.PONumber === null ? "" : poName(v.PONumber)) + " is in a book confirmed as " + v.BookSite + "'s" +
      (place.person ? ", into " + place.person + "'s folder." : ".") + (month.note ? " " + month.note : "");
  } else if (v.Status === "Book found" && v.SiteConfirmed && SITE_CODES.indexOf(v.BookSite) >= 0) {
    v.FileTo = "";
    v.FileFolder = "";
    v.Filing = "Waiting";
    v.FilingNote = place.why;
  } else {
    v.FileTo = "";
    v.FileFolder = "";
    v.Filing = "Waiting";
    v.FilingNote = waitingReason(v);
  }
  if (kind === "credit") {
    const credit = creditNote(content, text(fields["InvoiceId"]).replace(/\s+/g, " ").trim());
    v.FilingNote = "A credit note" + (credit.credits ? " against invoice " + credit.credits : "") + ". " + v.FilingNote;
  }
  return v;
}

// A credit note's own number, printed after its label, and the invoice it credits, printed after
// "Original invoice", "Crediting inv", "Refer invoice", "Against invoice" or "Inv:".
const CREDIT_OWN = /\b(?:credit\s*note|adjustment\s*note|adjustment|credit)\s*(?:no\b\.?|number\b|#)\s*[:#]?\s*([a-z0-9][a-z0-9\-\/]*\d[a-z0-9\-\/]*)/i;
const CREDITS_LABEL = new RegExp("\\b(?:original\\s*invoice(?:\\s*(?:no\\b\\.?|number\\b|#))?|crediting\\s*inv(?:oice)?\\b\\.?\\s*#?|" +
  "refer(?:ence)?\\s*invoice(?:\\s*(?:no\\b\\.?|number\\b|#))?|against\\s*inv(?:oice)?\\b\\.?(?:\\s*(?:no\\b\\.?|number\\b|#))?|" +
  "inv(?:oice)?\\s*:)", "gi");
// The number after one of those: a short prefix and digits, without a word run on after it.
const CREDITS_NUMBER = /^\s*[:#]?\s*((?:[A-Z]{1,3} )?[A-Z]{0,4}-?\d[A-Za-z0-9\-\/]*)/;

// creditNote (invoices.main.ts): a credit note keeps its own number, so two credit notes against
// one invoice are never taken for copies, and its note names the invoice it credits.
function creditNote(content: string, invoiceId: string): { number: string; credits: string } {
  const text = (content || "").replace(/\s+/g, " ");
  const own = CREDIT_OWN.exec(text);
  const number = own?.[1] ? own[1].toUpperCase() : "";
  const same = (a: string, b: string): boolean => numberKey(a) === numberKey(b);
  const itself = number || invoiceId;
  let credits = "";
  CREDITS_LABEL.lastIndex = 0;
  let m = CREDITS_LABEL.exec(text);
  while (m && !credits) {
    const found = CREDITS_NUMBER.exec(text.substring(m.index + m[0].length));
    const value = found?.[1] ? found[1].replace(/(\d)[A-Za-z]{4,}$/, "$1") : "";
    if (value && !same(value, itself)) {
      credits = value;
    }
    m = CREDITS_LABEL.exec(text);
  }
  if (!credits && number && invoiceId && !same(number, invoiceId)) {
    credits = invoiceId;
  }
  return { number, credits };
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** dayMonthYear (invoices.main.ts): 2026-09-25 as 25 Sep 2026 (production writes 25/09/2026). */
export function dayMonthYear(iso: string): string {
  return Number(iso.substring(8, 10)) + " " + (SHORT_MONTHS[Number(iso.substring(5, 7)) - 1] ?? "") + " " + iso.substring(0, 4);
}

// waitingReason (invoices.main.ts): why an invoice waits for the accounts team.
function waitingReason(v: InvoiceRow): string {
  if (v.Status === "Book found") {
    return "The log only guesses that book " + v.Book + " (" + (v.Enterprise || v.Holder) + ") is " + v.BookSite + "'s, so a person confirms the site.";
  }
  const why: { [status: string]: string } = {
    "No PO found": "No PO number on it.",
    "Not in PO log": "Its PO number isn't in any book in the log.",
    Ambiguous: "It has two PO numbers pointing at different sites.",
    "Paper or digital": "Its PO number has no D: it could be a paper PO or a digital one.",
    "Book has no single site": "Its book is shared between sites.",
    Flagged: "Its book is marked in the log (for example missing).",
  };
  return why[v.Status] || v.Status;
}

/**
 * checkInvoice (invoices.main.ts): what was read, and the PO. A PO number is looked for in these
 * places, best first: the PO field Document Intelligence found (tier 1), anything handwritten
 * (tier 2), a number printed right after a label like "PO", "Order No" or "Your order" (tier 3),
 * and one after a plain "Reference", only if it's in the log (tier 4). Only the best place that
 * gives a number in the log gets a say (decide).
 */
function checkInvoice(item: Reading, books: Book[]): InvoiceRow {
  const v: InvoiceRow = { Title: item.name || "", Supplier: "", SupplierRead: "", InvoiceNo: "", InvoiceDate: null, DueDate: null,
    Total: null, POField: "", PONumber: null, FoundIn: "", Book: "", Holder: "", Enterprise: "", BookSite: "", SiteConfirmed: false,
    AddressSite: "", AddressRead: "", Status: "", Explanation: "", Handwriting: "", FileTo: "", FileFolder: "", Filing: "",
    FilingNote: "", ContentKey: "", InvoiceKey: "", SameAs: "" };
  const reading = item.reading;
  if (!reading || reading.content === undefined) {
    v.Status = "Not read";
    return v;
  }
  const content = reading.content;
  const fields = fieldsOf(reading);
  v.InvoiceNo = text(fields["InvoiceId"]).replace(/\s+/g, " ").trim();
  const credit = documentKind(content) === "credit" ? creditNote(content, v.InvoiceNo) : null;
  if (credit && credit.number) {
    v.InvoiceNo = credit.number;
  }
  const dateField = fields["InvoiceDate"];
  if (dateField && dateField.valueDate) {
    // Midday UTC, so the date shows as the same day in Australia.
    v.InvoiceDate = dateField.valueDate.substring(0, 10) + "T12:00:00Z";
  }
  // The due date printed on it, unless that's before the invoice date; else the one its payment
  // terms give.
  const dueField = fields["DueDate"];
  const invoiceDay = v.InvoiceDate ? v.InvoiceDate.substring(0, 10) : "";
  const printed = dueField && dueField.valueDate ? dueField.valueDate.substring(0, 10) : "";
  let dueNote = "";
  if (printed && (!invoiceDay || printed >= invoiceDay)) {
    v.DueDate = printed + "T12:00:00Z";
  } else {
    if (printed) {
      dueNote = " The due date read, " + dayMonthYear(printed) + ", is before the invoice date, so it isn't used.";
    }
    const terms = termsOf(reading, fields);
    const fromTerms = dueFromTerms(terms, invoiceDay);
    if (fromTerms) {
      v.DueDate = fromTerms;
      dueNote += " Due " + dayMonthYear(fromTerms) + ", worked out from its payment terms: " + terms + ".";
    } else if (terms && !invoiceDay) {
      dueNote += " Its payment terms (" + terms + ") count from the invoice date, which couldn't be read: enter the due date.";
    } else if (terms) {
      dueNote += " Its payment terms (" + terms + ") don't give a date: enter the due date.";
    }
  }
  const totalField = fields["InvoiceTotal"];
  if (totalField && totalField.valueCurrency && totalField.valueCurrency.amount !== undefined) {
    v.Total = totalField.valueCurrency.amount;
  }
  // A credit, as a minus amount, however it's printed.
  if (credit && v.Total !== null && v.Total > 0) {
    v.Total = -v.Total;
  }
  const poField = fields["PurchaseOrder"];
  const poText = poField ? poField.content || poField.valueString || "" : "";
  if (poText) {
    v.POField = poText + (poField && poField.confidence !== undefined ? " (" + Math.round(poField.confidence * 100) + "% sure)" : "");
  }
  const hand = handwritingOf(reading);
  v.Handwriting = hand.join(" | ").substring(0, 1000);

  const candidates: Candidate[] = [];
  for (const n of numbersIn(poText)) {
    addCandidate(candidates, books, n, "typed in the PO field", 1);
  }
  for (const t of hand) {
    for (const n of numbersIn(t)) {
      addCandidate(candidates, books, n, "handwritten", 2);
    }
  }
  for (const l of labelledNumbers(content)) {
    if (l.tier < 4 || inLog(books, l.po)) {
      addCandidate(candidates, books, l.po, "next to '" + l.label + "'", l.tier);
    }
  }
  const d = decide(candidates, "No PO number found: " + (poText ? "the PO field has no number in it" : "the PO field is empty") +
    (hand.length > 0 ? ", and nothing handwritten looks like one." : ", and nothing on it is handwritten."));
  v.Status = d.status;
  v.PONumber = d.po ? Number(d.po) : null;
  v.FoundIn = d.foundIn;
  v.Book = d.book;
  v.Holder = d.holder;
  v.Enterprise = d.enterprise;
  v.BookSite = d.site;
  v.SiteConfirmed = d.confirmed;
  v.Explanation = d.explanation + dueNote;
  return v;
}
