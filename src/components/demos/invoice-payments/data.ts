/**
 * The invented group: five business units, each with its own SharePoint library, and 34 invoice files in
 * every state the app knows. Every site, person, supplier, file name, reference and amount is made up,
 * and the day is fixed at Thursday 3 Dec 2026, a payment-run day.
 */

import type { Config, LibraryItem, PaymentsState, Person, Site, Status } from "./logic";

/** mulberry32: a small seeded generator, so the invented IDs are the same on every load. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261203);
const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join("");
/** An invented GUID, shaped like SharePoint's list and file IDs. */
const guid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(rand() * 4)).toString(16)}${hex(3)}-${hex(12)}`;

export const TODAY = "2026-12-03";

const person = (name: string): Person => ({ name, email: `${name.toLowerCase().replace(" ", ".")}@example.com` });

/** Signed in: an accounts officer at head office. */
export const ME = person("Jo Ferris");

/** Settings' Manager rows: the site managers a request can go to. */
export const APPROVERS: Person[] = [
  person("Ruth Calloway"),
  person("Owen Pryce"),
  person("Mara Kellett"),
  person("Dev Achari"),
];

const site = (code: string, name: string, path: string, supField = "Supplier"): Site => ({
  code,
  name,
  url: `https://tenant.sharepoint.com/sites/${path}`,
  listId: guid(),
  supField,
});

export const SITES: Site[] = [
  site("HOF", "Head Office", "HeadOffice"),
  site("GFS", "Gidgee Flat Station", "GidgeeFlatStation"),
  // One library's Supplier column was created under another name, so its internal name differs.
  site("SBP", "Stringybark Plains Farming", "StringybarkPlains", "Supplier_x0020_Name"),
  site("BCC", "Boobook Creek Cattle", "BoobookCreekCattle"),
  site("WHI", "Wattle Hollow Irrigation", "WattleHollowIrrigation"),
];

interface FileSpec {
  site: string;
  id: number;
  name: string;
  status: Status;
  supplier?: string;
  due?: string;
  comment?: string;
  payRef?: string;
  modified: string;
  amount: number;
  /** Earlier Approval Comments, oldest first. */
  history?: string[];
}

const FILES: FileSpec[] = [
  // On Approved: approved at the site, with a supplier, a due date and a comment.
  { site: "HOF", id: 1184, name: "Tinplate Hardware INV-58821.pdf", status: "Approved", supplier: "Tinplate Hardware", due: "2026-12-10", comment: "Hardware account, November", modified: "2026-11-27", amount: 1284.6 },
  { site: "GFS", id: 412, name: "Corella Pumps INV-20431.pdf", status: "Approved", supplier: "Corella Pumps", due: "2026-12-08", comment: "Bore pump service, north block", modified: "2026-11-25", amount: 3912 },
  { site: "GFS", id: 418, name: "Nightjar Diesel 7741.pdf", status: "Approved", supplier: "Nightjar Diesel", due: "2026-11-28", comment: "Diesel delivery, 4,000 L", modified: "2026-11-24", amount: 8264 },
  { site: "SBP", id: 207, name: "Silverleaf Seed Co INV-3307.pdf", status: "Approved", supplier: "Silverleaf Seed Co", due: "2026-12-15", comment: "Seed for the winter crop", modified: "2026-11-30", amount: 12365.4 },
  { site: "BCC", id: 331, name: "Ochre Vet Services 10452.pdf", status: "Approved", supplier: "Ochre Vet Services", due: "2026-12-11", comment: "Vet call-out, weaner vaccinations", modified: "2026-11-26", amount: 1840 },
  { site: "BCC", id: 336, name: "Tumbleweed Freight F-8812.pdf", status: "Approved", supplier: "Tumbleweed Freight", due: "2026-12-18", comment: "Cattle crates to the saleyards", modified: "2026-12-01", amount: 2475.5 },
  { site: "WHI", id: 95, name: "Quartzline Electrical Q-1190.pdf", status: "Approved", supplier: "Quartzline Electrical", due: "2026-12-14", comment: "Pivot motor rewiring", modified: "2026-11-28", amount: 4108.25 },
  { site: "WHI", id: 97, name: "Mudlark Earthmoving ME-2207.pdf", status: "Approved", supplier: "Mudlark Earthmoving", due: "2026-12-21", comment: "Channel desilting, east bay", modified: "2026-12-02", amount: 6930 },

  // Approved at the site but not ready, so on no tab: one has no supplier, one no due date, one no comment.
  { site: "SBP", id: 211, name: "SCAN_20261126_0915.pdf", status: "Approved", due: "2026-12-12", comment: "Fence repairs after the storm", modified: "2026-11-27", amount: 2210 },
  { site: "GFS", id: 421, name: "Pickett & Moss Fencing PM-604.pdf", status: "Approved", supplier: "Pickett & Moss Fencing", comment: "Fencing wire and posts, paddock 7", modified: "2026-11-29", amount: 5622.8 },
  { site: "HOF", id: 1190, name: "Cinderbark Tyres T-7781.pdf", status: "Approved", supplier: "Cinderbark Tyres", due: "2026-12-16", modified: "2026-12-01", amount: 3140 },

  // On Manager approval: one waiting, one approved, one rejected, and a direct request still waiting.
  {
    site: "BCC", id: 329, name: "Glasswing Water Carting WC-339.pdf", status: "Approved", supplier: "Glasswing Water Carting", due: "2026-12-09",
    comment: "[Mara Kellett's Approval needed, 01/12/2026, asked by Lena Marsh] Water carting, dry spell",
    history: ["Water carting, dry spell"], modified: "2026-12-01", amount: 7480,
  },
  {
    site: "WHI", id: 92, name: "Corella Pumps INV-20398.pdf", status: "Approved", supplier: "Corella Pumps", due: "2026-12-07",
    comment: "[Approved by Dev Achari, 30/11/2026, asked by Lena Marsh: quoted job, fine to pay] Replacement pump, lift station 2",
    history: [
      "Replacement pump, lift station 2",
      "[Dev Achari's Approval needed, 27/11/2026, asked by Lena Marsh] Replacement pump, lift station 2",
    ],
    modified: "2026-11-30", amount: 9860,
  },
  {
    site: "SBP", id: 203, name: "Nightjar Diesel 7702.pdf", status: "Approved", supplier: "Nightjar Diesel", due: "2026-12-04",
    comment: "[Rejected by Owen Pryce, 02/12/2026, asked by Jo Ferris: not our delivery, query the supplier] Diesel delivery, 2,500 L",
    history: [
      "Diesel delivery, 2,500 L",
      "[Owen Pryce's Approval needed, 01/12/2026, asked by Jo Ferris] Diesel delivery, 2,500 L",
    ],
    modified: "2026-12-02", amount: 5165,
  },
  {
    site: "GFS", id: 425, name: "Granary Row Stock Feed SF-118.pdf", status: "Pending Approval", supplier: "Granary Row Stock Feed", due: "2026-12-17",
    comment: "[Direct: Approval needed from Ruth Calloway, 02/12/2026, asked by Kit Lawson] Lick blocks for the breeders",
    history: ["Lick blocks for the breeders"], modified: "2026-12-02", amount: 3380,
  },

  // On Awaiting batch: two to number, two stamped with today's run, one the accounting system rejected.
  { site: "HOF", id: 1179, name: "Tinplate Hardware INV-58790.pdf", status: "Approved", supplier: "Tinplate Hardware", due: "2026-12-05", comment: "Workshop consumables", payRef: "AWAITING BATCH", modified: "2026-12-02", amount: 642.15 },
  { site: "GFS", id: 409, name: "Ochre Vet Services 10417.pdf", status: "Approved", supplier: "Ochre Vet Services", due: "2026-12-06", comment: "Preg testing, 300 head", payRef: "AWAITING BATCH", modified: "2026-12-02", amount: 2950 },
  { site: "SBP", id: 198, name: "Tumbleweed Freight F-8790.pdf", status: "Approved", supplier: "Tumbleweed Freight", due: "2026-12-03", comment: "Grain cartage to the port", payRef: "EFT 2026-12-03", modified: "2026-12-03", amount: 11240 },
  { site: "WHI", id: 89, name: "Mudlark Earthmoving ME-2188.pdf", status: "Approved", supplier: "Mudlark Earthmoving", due: "2026-12-04", comment: "Channel works, stage 1", payRef: "EFT 2026-12-03", modified: "2026-12-03", amount: 14600 },
  { site: "BCC", id: 324, name: "Pickett & Moss Fencing PM-588.pdf", status: "Approved", supplier: "Pickett & Moss Fencing", due: "2026-11-30", comment: "Yard panels", payRef: "[Rejected] EFT 2026-11-26", modified: "2026-11-27", amount: 4415 },

  // Paid over the last four runs, and one paid in May, older than the six months Paid loads.
  { site: "HOF", id: 1162, name: "Tinplate Hardware INV-58702.pdf", status: "Paid", supplier: "Tinplate Hardware", due: "2026-11-27", comment: "Hardware account, October", payRef: "EFT 2026-11-26", modified: "2026-11-26", amount: 1120.4 },
  { site: "GFS", id: 397, name: "Corella Pumps INV-20355.pdf", status: "Paid", supplier: "Corella Pumps", due: "2026-11-30", comment: "Bore pump parts", payRef: "EFT 2026-11-26", modified: "2026-11-26", amount: 2086 },
  { site: "SBP", id: 190, name: "Silverleaf Seed Co INV-3271.pdf", status: "Paid", supplier: "Silverleaf Seed Co", due: "2026-11-21", comment: "Fertiliser, top-dressing", payRef: "EFT 2026-11-19", modified: "2026-11-19", amount: 9412 },
  { site: "BCC", id: 317, name: "Ochre Vet Services 10388.pdf", status: "Paid", supplier: "Ochre Vet Services", due: "2026-11-20", comment: "Bull testing", payRef: "EFT 2026-11-19", modified: "2026-11-19", amount: 1375 },
  { site: "WHI", id: 84, name: "Quartzline Electrical Q-1162.pdf", status: "Paid", supplier: "Quartzline Electrical", due: "2026-11-14", comment: "Pump station switchboard", payRef: "EFT 2026-11-12", modified: "2026-11-12", amount: 6780 },
  { site: "GFS", id: 391, name: "Nightjar Diesel 7650.pdf", status: "Paid", supplier: "Nightjar Diesel", due: "2026-11-13", comment: "Diesel delivery, 3,000 L", payRef: "EFT 2026-11-12", modified: "2026-11-12", amount: 6198 },
  { site: "HOF", id: 1150, name: "Cinderbark Tyres T-7702.pdf", status: "Paid", supplier: "Cinderbark Tyres", due: "2026-11-07", comment: "Ute tyres, set of four", payRef: "EFT 2026-11-05", modified: "2026-11-05", amount: 1496 },
  { site: "BCC", id: 309, name: "Glasswing Water Carting WC-301.pdf", status: "Paid", supplier: "Glasswing Water Carting", due: "2026-11-06", comment: "Water carting, October", payRef: "EFT 2026-11-05", modified: "2026-11-05", amount: 5230 },
  { site: "SBP", id: 142, name: "Silverleaf Seed Co INV-2950.pdf", status: "Paid", supplier: "Silverleaf Seed Co", due: "2026-05-22", comment: "Seed for the summer crop", payRef: "EFT 2026-05-21", modified: "2026-05-21", amount: 8100 },

  // On no tab, counted only on the Dashboard: no status yet, waiting for the site, on hold, a duplicate.
  { site: "GFS", id: 427, name: "SCAN_20261202_1407.pdf", status: "", modified: "2026-12-02", amount: 1980 },
  { site: "WHI", id: 99, name: "Quartzline Electrical Q-1204.pdf", status: "", supplier: "Quartzline Electrical", due: "2026-12-20", modified: "2026-12-02", amount: 865 },
  { site: "BCC", id: 338, name: "Granary Row Stock Feed SF-131.pdf", status: "Pending Approval", supplier: "Granary Row Stock Feed", due: "2026-12-08", modified: "2026-11-30", amount: 2140 },
  { site: "HOF", id: 1188, name: "Tinplate Hardware INV-58821 copy.pdf", status: "Not Payable", supplier: "Tinplate Hardware", due: "2026-12-10", comment: "Duplicate of INV-58821", modified: "2026-11-28", amount: 1284.6 },
  { site: "SBP", id: 209, name: "Silverleaf Seed Co INV-3310.pdf", status: "Hold", supplier: "Silverleaf Seed Co", due: "2026-12-19", comment: "On hold, credit note to come", modified: "2026-11-30", amount: 3725 },
];

function libraryItem(f: FileSpec): LibraryItem {
  return {
    ID: f.id,
    Name: f.name,
    folder: `Invoices/${f.modified.slice(0, 7)}`,
    Identifier: guid(),
    Modified: f.modified,
    Payment: f.status,
    Supplier: f.supplier ?? "",
    DueDate: f.due ?? null,
    ApprovalComment: f.comment ?? "",
    PaymentDetails: f.payRef ?? "",
    commentVersions: f.history ?? [],
    amount: f.amount,
  };
}

export const CONFIG: Config = {
  today: TODAY,
  me: ME,
  sites: SITES,
  approvers: APPROVERS,
  // Settings' Overdue ignores, invented: a file with one of these statuses is never overdue.
  overdueIgnore: ["Paid", "Not Payable", "Statement Balanced"],
  paidMonths: 6,
};

export const INITIAL_STATE: PaymentsState = {
  config: CONFIG,
  libraries: Object.fromEntries(SITES.map((s) => [s.code, FILES.filter((f) => f.site === s.code).map(libraryItem)])),
  paidLoaded: false,
};
