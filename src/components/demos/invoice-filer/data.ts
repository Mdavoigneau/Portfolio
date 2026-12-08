/**
 * The invented night the miniature runs on: one day's PDFs in the accounts mailbox, what
 * Document Intelligence read from each, the PO book log, the supplier list, and the rows that
 * earlier nights wrote. Everything is synthetic: the sites, the people who hold PO books, the
 * suppliers, every invoice and PO number, every amount. Nothing here is random, so there is no
 * seed: every value is written out.
 *
 * Document Intelligence is a cloud service, so its readings are precomputed: each file below is
 * the text and fields the prebuilt-invoice model would return for it.
 *
 * The day is fixed. The files arrive on Wed 18 Nov 2026 and the check runs at 2 am on Thu 19 Nov,
 * while October is still open. The page can move the day to Thu 19 Nov, so that the check runs
 * at 2 am on Fri 20 Nov, after October has closed.
 */

import { dollars, runNight, type AnalyzeResult, type Book, type EarlierRow, type Field, type Night, type Reading } from "./logic";

// ---------------------------------------------------------------------------------------
// The two days the page offers
// ---------------------------------------------------------------------------------------

export interface Day {
  id: "18" | "19";
  arrived: string; // the day the files came in
  label: string;
  runAt: string; // 2 am the next morning, Australian eastern time, as an instant
  runLabel: string;
  readOn: string; // the day the check reads them
}

export const DAYS: readonly [Day, Day] = [
  { id: "18", arrived: "2026-11-18", label: "Wed 18 Nov", runAt: "2026-11-18T16:00:00Z", runLabel: "2 am Thu 19 Nov 2026", readOn: "Thu 19 Nov" },
  { id: "19", arrived: "2026-11-19", label: "Thu 19 Nov", runAt: "2026-11-19T16:00:00Z", runLabel: "2 am Fri 20 Nov 2026", readOn: "Fri 20 Nov" },
];

// A time on a day in Australian eastern time (UTC+10, as production counts it), as an instant.
function arrival(day: string, hhmm: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1, (hh ?? 0) - 10, mm ?? 0)).toISOString().substring(0, 19) + "Z";
}

// ---------------------------------------------------------------------------------------
// The log, the supplier list and the person folders
// ---------------------------------------------------------------------------------------

/** The PO book log: paper books, and the PO app's digital ones (D10001-D10100 is 1010001 to 1010100). */
export const BOOKS: Book[] = [
  { first: 10001, last: 10100, holder: "Mae Kincannon", enterprise: "Kelvanna cattle", site: "KLD", confirmed: true, status: "Finished" },
  { first: 33301, last: 33400, holder: "Hamish Quarrell", enterprise: "Brallagong cattle", site: "BRG", confirmed: true, status: "Missing" },
  { first: 38001, last: 38100, holder: "Lachie Fennimore", enterprise: "Mobile workshop", site: "MIXED", confirmed: true, status: "Issued" },
  { first: 41001, last: 41100, holder: "Ingrid Solberg", enterprise: "Kelvanna cattle", site: "KLD", confirmed: true, status: "Issued" },
  { first: 41101, last: 41200, holder: "Tobias Wren", enterprise: "Tindarra cropping", site: "TPL", confirmed: false, status: "Issued" },
  { first: 45201, last: 45300, holder: "Barnaby Vane", enterprise: "Pindawarra cropping", site: "PWF", confirmed: true, status: "Issued" },
  { first: 45301, last: 45400, holder: "Odette Marchbank", enterprise: "Pindawarra cropping", site: "PWF", confirmed: true, status: "Issued" },
  { first: 1010001, last: 1010100, holder: "Hamish Quarrell", enterprise: "Brallagong cattle", site: "BRG", confirmed: true, status: "Issued" },
  { first: 1010101, last: 1010200, holder: "Odette Marchbank", enterprise: "Pindawarra cropping", site: "PWF", confirmed: true, status: "Issued" },
];

/** Our supplier list, the one every site shares. */
export const SUPPLIERS: string[] = [
  "Corvell Freightlines",
  "Drellick Diesel & Auto",
  "Wexcombe Rural Supplies",
  "Kittering Electrical",
  "Marrowbank Stockfeeds",
  "Orrin Telecom",
  "Pellmore Rural Supplies",
  "Quillon Hire & Haulage",
  "Saxonbury Meats",
  "Tamberlin Tyre & Battery",
  "Varga & Loxley Diesel",
];

/** What the flow found in the sites' year folders: Pindawarra files FY27 by person. */
export const PERSON_FOLDERS = "PWF|FY27 - Odette;PWF|FY27 - Wendell";

// ---------------------------------------------------------------------------------------
// Document Intelligence's readings
// ---------------------------------------------------------------------------------------

// One file as printed, and what the prebuilt-invoice model reads off it.
interface Paper {
  lines: string[]; // the text, top to bottom; empty lines are left out
  vendor?: string | undefined;
  invoiceId?: [string, number] | undefined; // the number read, and how sure the model was
  po?: [string, number] | undefined;
  total?: number | undefined;
  date?: string | undefined;
  due?: string | undefined;
  terms?: string | undefined;
  shipTo?: string[] | undefined; // recipient, then the address
  site?: string[] | undefined;
  billTo?: string[] | undefined;
  handwritten?: string[] | undefined; // lines written on it by hand
}

function di(p: Paper): AnalyzeResult {
  const content = p.lines.filter((l) => l !== "").join("\n");
  const fields: { [name: string]: Field } = {};
  if (p.vendor) fields["VendorName"] = { content: p.vendor };
  if (p.invoiceId) fields["InvoiceId"] = { content: p.invoiceId[0], confidence: p.invoiceId[1] };
  if (p.po) fields["PurchaseOrder"] = { content: p.po[0], confidence: p.po[1] };
  if (p.total !== undefined) fields["InvoiceTotal"] = { content: dollars(p.total), valueCurrency: { amount: p.total } };
  if (p.date) fields["InvoiceDate"] = { valueDate: p.date };
  if (p.due) fields["DueDate"] = { valueDate: p.due };
  if (p.terms) fields["PaymentTerm"] = { content: p.terms };
  const address = (name: string, lines: string[] | undefined) => {
    const [recipient, ...rest] = lines ?? [];
    if (recipient) fields[name + "Recipient"] = { content: recipient };
    if (rest.length > 0) fields[name] = { content: rest.join("\n") };
  };
  address("ShippingAddress", p.shipTo);
  address("ServiceAddress", p.site);
  address("BillingAddress", p.billTo);
  // Handwriting is marked by where it sits in the text, as the model's styles mark it.
  const styles = (p.handwritten ?? []).map((h) => ({ isHandwritten: true, spans: [{ offset: content.indexOf(h), length: h.length }] }));
  return { content, documents: [{ fields }], styles };
}

const BILL_TO = ["Accounts payable", "PO Box 412", "Yarrowmere QLD"];
const BILLED = "Bill to: Accounts payable, PO Box 412, Yarrowmere QLD";

// 2026-10-29 as printed: 29/10/2026.
function slashed(iso: string): string {
  return iso.substring(8, 10) + "/" + iso.substring(5, 7) + "/" + iso.substring(0, 4);
}

/** What a resent copy prints that the page lets you change. */
export interface Printed {
  po: string; // "" for none
  total: number;
  date: string; // "" when no date was read
}

// Orrin Telecom's bill for November, first as sent, then as the copy reprinted on request.
function orrin(p: Printed, reprint: boolean): AnalyzeResult {
  return di({
    lines: [
      "Orrin Telecom Pty Ltd",
      reprint ? "COPY INVOICE, reprinted 17/11/2026 at your request" : "",
      "Tax invoice 7730042",
      (p.date ? "Issue date " + slashed(p.date) + "   " : "") + "Account 5512 0934",
      p.po ? "Your order " + p.po : "",
      "Accounts payable, PO Box 412, Yarrowmere QLD",
      "Mobile fleet plan, 14 services, November 2026",
      "Plan charges 172.68   GST 17.27",
      "Total due " + dollars(p.total) + " by 25/11/2026",
    ],
    vendor: "Orrin Telecom Pty Ltd",
    invoiceId: ["7730042", 0.96],
    po: p.po ? [p.po, 0.92] : undefined,
    total: p.total,
    date: p.date || undefined,
    due: "2026-11-25",
    billTo: BILL_TO,
  });
}

// Varga & Loxley's hose repair at Kelvanna Downs, first as sent, then reissued with freight added.
function varga(p: Printed, reissued: boolean): AnalyzeResult {
  return di({
    lines: [
      "Varga & Loxley Diesel Pty Ltd",
      "TAX INVOICE VL-30871",
      reissued ? "Reissued 17/11/2026: freight added" : "",
      p.date ? "Date " + slashed(p.date) : "",
      p.po ? "Customer order: " + p.po : "",
      BILLED,
      "Kelvanna Downs: loader hydraulic hoses replaced, call-out and labour   2,104.91",
      reissued ? "Freight   272.73" : "",
      "Total " + dollars(p.total) + " inc GST   Terms: 14 days",
    ],
    vendor: "Varga & Loxley Diesel Pty Ltd",
    invoiceId: ["VL-30871", 0.93],
    po: p.po ? [p.po, 0.93] : undefined,
    total: p.total,
    date: p.date || undefined,
    terms: "14 days",
    site: ["Kelvanna Downs", "Loader, main yards"],
    billTo: BILL_TO,
  });
}

const PELLMORE_20417 = di({
  lines: [
    "Pellmore Rural Supplies Pty Ltd",
    "TAX INVOICE 20417",
    "Invoice date 21/10/2026   Due date 30/11/2026",
    BILLED,
    "Deliver to: Kelvanna Downs, machinery shed",
    "Your order 41017",
    "6 x Trough float valve 25 mm   552.00",
    "120 x Steel star picket 1.8 m   1,120.73",
    "Subtotal 1,672.73   GST 167.27   Total $1,840.00",
  ],
  vendor: "Pellmore Rural Supplies Pty Ltd",
  invoiceId: ["20417", 0.97],
  po: ["41017", 0.94],
  total: 1840,
  date: "2026-10-21",
  due: "2026-11-30",
  shipTo: ["Kelvanna Downs", "Machinery shed, via Yarrowmere QLD"],
  billTo: BILL_TO,
});

// ---------------------------------------------------------------------------------------
// Tonight's inbox
// ---------------------------------------------------------------------------------------

export interface InboxFile {
  id: number; // its place in the inbox, in the order it arrived
  name: string;
  time: string; // when it arrived, Australian eastern time
  reading: AnalyzeResult;
  /** A resent copy: what it prints, which the page lets you change, and the earlier row it copies. */
  edit?: { start: Printed; print: (p: Printed) => AnalyzeResult; earlier: number };
}

const ORRIN_TONIGHT: Printed = { po: "", total: 189.95, date: "2026-11-04" };
const VARGA_TONIGHT: Printed = { po: "41020", total: 2615.4, date: "2026-10-29" };

export const INBOX: InboxFile[] = [
  {
    id: 1,
    name: "Pellmore statement Oct 2026.pdf",
    time: "08:02",
    reading: di({
      lines: [
        "Pellmore Rural Supplies Pty Ltd",
        "CUSTOMER STATEMENT / TAX INVOICE",
        "Statement date 31/10/2026   Account PRS-0418",
        "Accounts payable, PO Box 412, Yarrowmere QLD",
        "Date   Document   Amount",
        "21/10/2026   Invoice 20417   1,840.00",
        "28/10/2026   Invoice 20452   612.35",
        "Balance due $2,452.35   Please pay by 30/11/2026",
      ],
      vendor: "Pellmore Rural Supplies Pty Ltd",
      total: 2452.35,
      date: "2026-10-31",
      due: "2026-11-30",
      billTo: BILL_TO,
    }),
  },
  { id: 2, name: "Pellmore INV 20417.pdf", time: "08:02", reading: PELLMORE_20417 },
  {
    id: 3,
    name: "Pellmore INV 20452.pdf",
    time: "08:02",
    reading: di({
      lines: [
        "Pellmore Rural Supplies Pty Ltd",
        "TAX INVOICE 20452",
        "Invoice date 28/10/2026   Terms: 30 days EOM",
        BILLED,
        "Deliver to: Tindarra Plains, silo complex",
        "Your order 41188",
        "2 x Auger flighting 6 inch   556.68",
        "Subtotal 556.68   GST 55.67   Total $612.35",
      ],
      vendor: "Pellmore Rural Supplies Pty Ltd",
      invoiceId: ["20452", 0.95],
      po: ["41188", 0.91],
      total: 612.35,
      date: "2026-10-28",
      terms: "30 days EOM",
      shipTo: ["Tindarra Plains", "Silo complex, via Yarrowmere QLD"],
      billTo: BILL_TO,
    }),
  },
  {
    id: 4,
    name: "Orrin Telecom 7730042 copy.pdf",
    time: "09:15",
    reading: orrin(ORRIN_TONIGHT, true),
    edit: { start: ORRIN_TONIGHT, print: (p) => orrin(p, true), earlier: 3117 },
  },
  // A colleague forwarded the supplier's own PDF to the mailbox again.
  { id: 5, name: "Pellmore INV 20417 (2).pdf", time: "10:41", reading: PELLMORE_20417 },
  {
    id: 6,
    name: "VL-30871 reissued.pdf",
    time: "11:30",
    reading: varga(VARGA_TONIGHT, true),
    edit: { start: VARGA_TONIGHT, print: (p) => varga(p, true), earlier: 3102 },
  },
  {
    id: 7,
    name: "Saxonbury payment advice.pdf",
    time: "12:05",
    reading: di({
      lines: [
        "PAYMENT ADVICE",
        "Saxonbury Meats Pty Ltd",
        "Paid to: Accounts payable, PO Box 412, Yarrowmere QLD",
        "Payment date 17/11/2026   Method EFT",
        "Paid for cattle received at our works on 11/11/2026: kill sheet 77104, 38 head",
        "Gross 49,630.20   Levies and fees 1,419.65   Net paid $48,210.55",
      ],
      vendor: "Saxonbury Meats Pty Ltd",
      total: 48210.55,
      date: "2026-11-17",
    }),
  },
  {
    id: 8,
    name: "Tamberlin credit CN-4471.pdf",
    time: "13:20",
    reading: di({
      lines: [
        "Tamberlin Tyre & Battery",
        "CREDIT NOTE",
        "Credit note no. CN-4471   Date 12/11/2026",
        "Original invoice no. TB-88213",
        "Your order 47710",
        "Accounts payable, PO Box 412, Yarrowmere QLD",
        "Returned: 1 x 12 V truck battery, wrong terminal layout   195.00",
        "GST 19.50   Credit total $214.50",
      ],
      vendor: "Tamberlin Tyre & Battery",
      invoiceId: ["CN-4471", 0.91],
      total: 214.5,
      date: "2026-11-12",
      billTo: BILL_TO,
    }),
  },
  {
    id: 9,
    name: "Marrowbank MS-55120.pdf",
    time: "14:48",
    reading: di({
      lines: [
        "MARROWBANK STOCKFEEDS",
        "Tax Invoice MS-55120   Date 10/11/2026",
        "Order ref 10042",
        BILLED,
        "Delivered to: Brallagong Station, silo 2",
        "28.0 t weaner pellets at $320.00 per tonne   8,960.00",
        "Total $8,960.00   Due 10/12/2026",
      ],
      vendor: "MARROWBANK STOCKFEEDS",
      invoiceId: ["MS-55120", 0.64],
      po: ["10042", 0.88],
      total: 8960,
      date: "2026-11-10",
      due: "2026-12-10",
      shipTo: ["Brallagong Station", "Silo 2, via Yarrowmere QLD"],
      billTo: BILL_TO,
    }),
  },
  {
    id: 10,
    name: "Kittering Electrical 9183.pdf",
    time: "15:10",
    reading: di({
      lines: [
        "Kittering Electrical",
        "TAX INVOICE 9183   Date 09/11/2026",
        BILLED,
        "Site: Pindawarra Farming, bore 4",
        "Replace pump controller and float switch, labour and parts   1,160.00",
        "GST 116.00   Total $1,276.00   Terms: 7 days",
        "PO 38064",
      ],
      vendor: "Kittering Electrical",
      invoiceId: ["9183", 0.9],
      total: 1276,
      date: "2026-11-09",
      terms: "7 days",
      site: ["Pindawarra Farming", "Bore 4"],
      billTo: BILL_TO,
      handwritten: ["PO 38064"],
    }),
  },
  {
    id: 11,
    name: "Corvell FL-20871.pdf",
    time: "16:33",
    reading: di({
      lines: [
        "Corvell Freightlines Pty Ltd",
        "Tax Invoice FL-20871   Date 13/11/2026",
        "PO number: 45230",
        BILLED,
        "Consignment C-66310: 2 pallets fencing wire, Yarrowmere depot to Pindawarra Farming",
        "Freight 3,093.27   GST 309.33   Total $3,402.60",
      ],
      vendor: "Corvell Freightlines Pty Ltd",
      invoiceId: ["FL-20871", 0.95],
      po: ["45230", 0.95],
      total: 3402.6,
      date: "2026-11-13",
      due: "2026-12-13",
      shipTo: ["Pindawarra Farming", "Machinery shed"],
      billTo: BILL_TO,
    }),
  },
  {
    id: 12,
    name: "Marrowbank docket DD-5521.pdf",
    time: "17:05",
    reading: di({
      lines: [
        "MARROWBANK STOCKFEEDS",
        "DELIVERY DOCKET DD-5521",
        "Delivered 16/11/2026 to Brallagong Station, silo 3",
        "26.5 t weaner pellets, bulk tipper, truck 7",
        "Weighbridge: gross 44.7 t, tare 18.2 t, net 26.5 t",
        "Goods received in good order and condition.",
        "Received by: station hand   Signature on file",
      ],
      vendor: "MARROWBANK STOCKFEEDS",
      date: "2026-11-16",
    }),
  },
];

// ---------------------------------------------------------------------------------------
// Earlier nights: the newest rows of the Invoices list, as the flow fetches them
// ---------------------------------------------------------------------------------------

interface EarlierFile {
  id: number; // the list item's ID
  name: string;
  arrived: string;
  runAt: string;
  readOn: string;
  reading: AnalyzeResult;
}

const EARLIER_FILES: EarlierFile[] = [
  {
    id: 3102,
    name: "VL-30871.pdf",
    arrived: arrival("2026-10-30", "14:20"),
    runAt: "2026-10-30T16:00:00Z",
    readOn: "Sat 31 Oct",
    reading: varga({ po: "41020", total: 2315.4, date: "2026-10-29" }, false),
  },
  {
    id: 3109,
    name: "Drellick DR-6610.pdf",
    arrived: arrival("2026-11-02", "11:05"),
    runAt: "2026-11-02T16:00:00Z",
    readOn: "Tue 3 Nov",
    reading: di({
      lines: [
        "DRELLICK DIESEL & AUTO",
        "TAX INVOICE DR-6610   Date 30/10/2026",
        "Your order D10007",
        BILLED,
        "Brallagong Station: service, generator set 2, filters and oil   842.50",
        "GST 84.25   Total $926.75",
      ],
      vendor: "DRELLICK DIESEL & AUTO",
      invoiceId: ["DR-6610", 0.96],
      po: ["D10007", 0.9],
      total: 926.75,
      date: "2026-10-30",
      due: "2026-11-30",
      shipTo: ["Brallagong Station", "Generator shed"],
      billTo: BILL_TO,
    }),
  },
  {
    id: 3117,
    name: "Orrin Telecom 7730042.pdf",
    arrived: arrival("2026-11-05", "09:40"),
    runAt: "2026-11-05T16:00:00Z",
    readOn: "Fri 6 Nov",
    reading: orrin({ po: "", total: 189.95, date: "2026-11-04" }, false),
  },
  {
    id: 3121,
    name: "Quillon QH-1187.pdf",
    arrived: arrival("2026-11-09", "13:12"),
    runAt: "2026-11-09T16:00:00Z",
    readOn: "Tue 10 Nov",
    reading: di({
      lines: [
        "Quillon Hire & Haulage",
        "TAX INVOICE QH-1187   Date 06/11/2026",
        "Your ref 41160",
        BILLED,
        "Excavator hire with operator, 3 days, Tindarra Plains   3,150.00",
        "GST 315.00   Total $3,465.00",
      ],
      vendor: "Quillon Hire & Haulage",
      invoiceId: ["QH-1187", 0.94],
      po: ["41160", 0.9],
      total: 3465,
      date: "2026-11-06",
      due: "2026-12-06",
      billTo: BILL_TO,
    }),
  },
  {
    id: 3126,
    name: "Drellick statement Oct.pdf",
    arrived: arrival("2026-11-11", "07:55"),
    runAt: "2026-11-11T16:00:00Z",
    readOn: "Thu 12 Nov",
    reading: di({
      lines: [
        "DRELLICK DIESEL & AUTO",
        "STATEMENT OF ACCOUNT   31/10/2026",
        "Accounts payable, PO Box 412, Yarrowmere QLD",
        "30/10/2026   DR-6610   926.75",
        "Balance owing $926.75",
      ],
      vendor: "DRELLICK DIESEL & AUTO",
      total: 926.75,
      date: "2026-10-31",
    }),
  },
  {
    id: 3130,
    name: "Corvell FL-20790.pdf",
    arrived: arrival("2026-11-13", "15:48"),
    runAt: "2026-11-13T16:00:00Z",
    readOn: "Sat 14 Nov",
    reading: di({
      lines: [
        "Corvell Freightlines Pty Ltd",
        "Tax Invoice FL-20790   Date 12/11/2026",
        "PO number: 45333",
        BILLED,
        "Consignment C-66184: 1 pallet irrigation fittings, Yarrowmere depot to Pindawarra Farming",
        "Freight 412.00   GST 41.20   Total $453.20",
      ],
      vendor: "Corvell Freightlines Pty Ltd",
      invoiceId: ["FL-20790", 0.96],
      po: ["45333", 0.94],
      total: 453.2,
      date: "2026-11-12",
      due: "2026-12-12",
      shipTo: ["Pindawarra Farming", "Pump shed"],
      billTo: BILL_TO,
    }),
  },
];

/** A row from an earlier night, and what the page shows beside it. */
export interface Listed {
  row: EarlierRow;
  readOn: string;
  supplier: string;
  note: string;
}

/**
 * The earlier rows are not typed in: each earlier night is run through the same rules, against the
 * rows before it, so their fingerprints and filing are what the rules wrote at the time.
 */
export const EARLIER: Listed[] = EARLIER_FILES.reduce<Listed[]>((list, f) => {
  const night = runNight([{ name: f.name, created: f.arrived, reading: f.reading }], BOOKS, SUPPLIERS, list.map((l) => l.row), PERSON_FOLDERS, new Date(f.runAt));
  const r = night.rows[0];
  if (!r) return list;
  const row: EarlierRow = { ID: f.id, Title: r.Title, ContentKey: r.ContentKey, InvoiceKey: r.InvoiceKey, InvoiceNo: r.InvoiceNo, Total: r.Total,
    InvoiceDate: r.InvoiceDate, POField: r.POField, PONumber: r.PONumber, Filing: r.Filing, FileTo: r.FileTo, FileFolder: r.FileFolder };
  return [...list, { row, readOn: f.readOn, supplier: r.Supplier || r.SupplierRead, note: r.FilingNote }];
}, []);

// ---------------------------------------------------------------------------------------
// The night as the page runs it
// ---------------------------------------------------------------------------------------

/** A resent copy's fields as typed on the page. */
export interface Editable {
  po: string;
  total: string;
  date: string;
}
export type Edits = { [file: number]: Editable };

export function editableFrom(p: Printed): Editable {
  return { po: p.po, total: p.total.toFixed(2), date: p.date };
}

/** What a typed copy prints, or which field can't be read yet, and why. */
export function parseEdit(e: Editable): { printed: Printed } | { printed: null; field: "total" | "date"; problem: string } {
  const amount = e.total.replace(/[$,\s]/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(amount)) {
    return { printed: null, field: "total", problem: "Enter the total as an amount, like 2,315.40." };
  }
  if (e.date && (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || e.date < "2026-07-01" || e.date > "2027-06-30")) {
    return { printed: null, field: "date", problem: "Pick an invoice date from 1 Jul 2026 to 30 Jun 2027, or leave it empty." };
  }
  return { printed: { po: e.po.trim(), total: Number(amount), date: e.date } };
}

/** Whether a resent copy, as typed, prints anything other than what it was sent with. */
export function isEdited(file: InboxFile, typed: Editable | undefined): boolean {
  if (!file.edit || !typed) return false;
  const parsed = parseEdit(typed);
  if (!parsed.printed) return true;
  const sent = file.edit.start;
  return parsed.printed.po !== sent.po || parsed.printed.total !== sent.total || parsed.printed.date !== sent.date;
}

/** The files as the flow sends them on the chosen day, with any resent copy as typed. */
export function nightReadings(day: Day, edits: Edits): Reading[] {
  return INBOX.map((f) => {
    const typed = edits[f.id];
    const parsed = f.edit && typed ? parseEdit(typed) : null;
    const reading = f.edit && parsed?.printed ? f.edit.print(parsed.printed) : f.reading;
    return { name: f.name, created: arrival(day.arrived, f.time), reading };
  });
}

/** The night's run on the chosen day: the files as sent, and what the check made of them. */
export function runTonight(day: Day, edits: Edits): { readings: Reading[]; night: Night } {
  const readings = nightReadings(day, edits);
  const night = runNight(readings, BOOKS, SUPPLIERS, EARLIER.map((l) => l.row), PERSON_FOLDERS, new Date(day.runAt));
  return { readings, night };
}
