/**
 * The miniature's invented region: towns, roads, routes, stations, the fuel-card feed and the
 * card's rate sheet. Every name and every price is invented; nothing comes from the real map.
 *
 * The region is drawn in km east and south of its north-west corner, 240 km by 168 km, and set
 * on open sea at 31° S, 154° E: the production distance maths gets real latitudes and
 * longitudes to work on, and no point lands on a real place.
 */

import type { CardSettings, CardSite, ContractStation, LatLng, Pt, Source } from "./logic";

/** "Today", fixed so the miniature never reads the visitor's clock: Thu 3 Dec 2026, 7:30 am. */
export const NOW = Date.parse("2026-12-03T07:30:00+10:00");
export const TODAY = "Thu 3 Dec 2026";

// ---- The frame ----

export const REGION = { w: 240, h: 168 }; // km
const NORTH = -31;
const WEST = 154;
const KY = 110.57; // km per degree of latitude, the figure closest() uses
const KX = 111.32 * Math.cos(((NORTH - REGION.h / KY / 2) * Math.PI) / 180); // km per degree of longitude, mid-region

const round4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** A point given in km east and south of the corner, as latitude and longitude. */
export function at(x: number, y: number): LatLng {
  return { lat: round4(NORTH - y / KY), lng: round4(WEST + x / KX) };
}

/** Back from latitude and longitude to km east and south of the corner, for drawing. */
export function xy(p: LatLng): [number, number] {
  return [(p.lng - WEST) * KX, (NORTH - p.lat) * KY];
}

// ---- Towns and roads ----

export type TownId =
  | "fennick"
  | "kilvarra"
  | "quillabar"
  | "lantern"
  | "dunmarrow"
  | "tarrowin"
  | "corvane"
  | "brackenby"
  | "harlow"
  | "saltbush";

export interface Town {
  id: TownId;
  name: string;
  x: number;
  y: number;
  /** The side of the dot the name would rather sit on; the map moves it when that side is taken. */
  label: "above" | "below" | "left" | "right";
}

export const TOWNS: Record<TownId, Town> = {
  fennick: { id: "fennick", name: "Fennick", x: 30, y: 26, label: "left" },
  kilvarra: { id: "kilvarra", name: "Kilvarra", x: 77, y: 53, label: "below" },
  quillabar: { id: "quillabar", name: "Quillabar", x: 122, y: 85, label: "above" },
  lantern: { id: "lantern", name: "Lantern Creek", x: 171, y: 110, label: "below" },
  dunmarrow: { id: "dunmarrow", name: "Dunmarrow", x: 216, y: 141, label: "below" },
  tarrowin: { id: "tarrowin", name: "Tarrowin", x: 42, y: 126, label: "left" },
  corvane: { id: "corvane", name: "Corvane", x: 83, y: 107, label: "below" },
  brackenby: { id: "brackenby", name: "Brackenby", x: 165, y: 61, label: "above" },
  harlow: { id: "harlow", name: "Harlow Crossing", x: 210, y: 27, label: "left" },
  saltbush: { id: "saltbush", name: "Saltbush Gap", x: 110, y: 154, label: "below" },
};

/** Where a driver can be, or be headed: the towns in the From and To boxes. */
export const PLACES: TownId[] = ["tarrowin", "fennick", "harlow", "brackenby", "dunmarrow", "saltbush"];

export interface Road {
  id: string;
  name: string;
  kind: "highway" | "road" | "track";
  pts: [number, number][]; // km, end to end
}

/** Highways are split at each town, so a route is a list of whole pieces. */
export const ROADS: Road[] = [
  { id: "quill-1", name: "Quill Highway", kind: "highway", pts: [[30, 26], [40, 30], [50, 36], [59, 39], [68, 46], [77, 53]] },
  { id: "quill-2", name: "Quill Highway", kind: "highway", pts: [[77, 53], [85, 60], [94, 64], [102, 69], [110, 77], [116, 81], [122, 85]] },
  { id: "quill-3", name: "Quill Highway", kind: "highway", pts: [[122, 85], [130, 90], [139, 93], [149, 99], [157, 102], [165, 106], [171, 110]] },
  { id: "quill-4", name: "Quill Highway", kind: "highway", pts: [[171, 110], [181, 117], [190, 121], [198, 128], [207, 134], [216, 141]] },
  { id: "harlow-1", name: "Harlow Highway", kind: "highway", pts: [[42, 126], [50, 123], [59, 121], [69, 116], [76, 110], [83, 107]] },
  { id: "harlow-2", name: "Harlow Highway", kind: "highway", pts: [[83, 107], [91, 103], [99, 99], [106, 94], [114, 89], [122, 85]] },
  { id: "harlow-3", name: "Harlow Highway", kind: "highway", pts: [[122, 85], [130, 81], [138, 78], [145, 73], [152, 69], [158, 64], [165, 61]] },
  { id: "harlow-4", name: "Harlow Highway", kind: "highway", pts: [[165, 61], [172, 56], [181, 51], [189, 46], [196, 38], [203, 32], [210, 27]] },
  { id: "west", name: "Western Road", kind: "road", pts: [[30, 26], [28, 38], [26, 53], [30, 67], [32, 80], [30, 94], [34, 107], [38, 118], [42, 126]] },
  { id: "gap", name: "Gap Road", kind: "road", pts: [[122, 85], [125, 96], [122, 109], [118, 120], [117, 131], [113, 142], [110, 154]] },
  { id: "south-1", name: "Southern Road", kind: "road", pts: [[42, 126], [50, 134], [61, 139], [74, 144], [86, 146], [99, 151], [110, 154]] },
  { id: "south-2", name: "Southern Road", kind: "road", pts: [[110, 154], [123, 156], [138, 157], [152, 154], [166, 154], [181, 150], [195, 147], [206, 144], [216, 141]] },
  { id: "east", name: "Eastern Road", kind: "road", pts: [[210, 27], [214, 40], [218, 54], [221, 70], [219, 86], [221, 102], [218, 117], [218, 130], [216, 141]] },
  { id: "ridge", name: "Ridge Road", kind: "road", pts: [[77, 53], [88, 48], [101, 46], [114, 45], [126, 46], [138, 50], [149, 54], [157, 58], [165, 61]] },
  { id: "ninebark", name: "Ninebark track", kind: "track", pts: [[148, 71], [150, 75], [153, 79]] },
  { id: "wedgetail", name: "Wedgetail track", kind: "track", pts: [[185, 48], [188, 53], [191, 58]] },
];

/** Scenery for the drawing only: a river draining into a salt lake, and two state forests. */
export const TERRAIN = {
  river: [[0, 92], [12, 95], [22, 91], [34, 96], [46, 104], [58, 108], [70, 104], [82, 96], [92, 90], [104, 92], [114, 100], [124, 106], [132, 113], [138, 121], [141, 129]] as [number, number][],
  lake: { x: 150, y: 135, rx: 13, ry: 6 },
  forests: [
    [[44, 72], [58, 66], [72, 70], [76, 84], [66, 96], [50, 94], [42, 84]],
    [[176, 76], [192, 70], [206, 76], [208, 92], [196, 100], [180, 96], [172, 86]],
  ] as [number, number][][],
};

/** The roads each route takes, worked out in advance (the shortest way on these roads), in
    place of the routing service production asks. Keyed "from>to"; the way back reverses it. */
export const ITINERARIES: Record<string, string[]> = {
  "tarrowin>fennick": ["west"],
  "tarrowin>harlow": ["harlow-1", "harlow-2", "harlow-3", "harlow-4"],
  "tarrowin>brackenby": ["harlow-1", "harlow-2", "harlow-3"],
  "tarrowin>dunmarrow": ["south-1", "south-2"],
  "tarrowin>saltbush": ["south-1"],
  "fennick>harlow": ["quill-1", "ridge", "harlow-4"],
  "fennick>brackenby": ["quill-1", "ridge"],
  "fennick>dunmarrow": ["quill-1", "quill-2", "quill-3", "quill-4"],
  "fennick>saltbush": ["west", "south-1"],
  "harlow>brackenby": ["harlow-4"],
  "harlow>dunmarrow": ["east"],
  "harlow>saltbush": ["harlow-4", "harlow-3", "gap"],
  "brackenby>dunmarrow": ["harlow-3", "quill-3", "quill-4"],
  "brackenby>saltbush": ["harlow-3", "gap"],
  "dunmarrow>saltbush": ["south-2"],
};

// ---- Stations ----

/* Stations are set out in km like the towns; the helpers turn that into a position in degrees. */
type ContractInput = Omit<ContractStation, "lat" | "lng" | "supplier" | "check"> & { x: number; y: number; check?: string };
type CardInput = Omit<CardSite, "lat" | "lng" | "supplier" | "network" | "check"> & { x: number; y: number; check?: string };

function contract({ x, y, check = "", ...s }: ContractInput): ContractStation {
  return { ...s, ...at(x, y), supplier: s.network === "A" ? "Supplier A" : "Supplier B", check };
}

function card({ x, y, check = "", ...s }: CardInput): CardSite {
  return { ...s, ...at(x, y), network: "card", supplier: "Fuel card", check };
}

/** When each source's prices are from: the suppliers' price files, and the card's feed. */
export const SOURCES: Source[] = [
  { supplier: "Supplier A", asOf: "2026-12-02" },
  { supplier: "Supplier B", asOf: "2026-11-27" },
  { supplier: "Fuel card", asOf: "2026-12-03" },
];

/** Contract stations, at the price in their supplier's latest file. */
export const CONTRACT: ContractStation[] = [
  contract({ id: "a-tarrowin", network: "A", name: "Tarrowin", x: 43, y: 128, diesel: 181.6, hours: "5am to 9pm", address: "2 Railway Parade, Tarrowin" }),
  contract({ id: "a-quillabar", network: "A", name: "Quillabar", x: 121, y: 86, diesel: 180.9, address: "41 Junction Street, Quillabar" }),
  contract({ id: "a-brackenby", network: "A", name: "Brackenby", x: 166, y: 62, diesel: 177.9, hours: "6am to 6pm", address: "Lot 3 Harlow Highway, Brackenby" }),
  contract({ id: "a-harlow", network: "A", name: "Harlow Crossing", x: 211, y: 28, diesel: 182.4, address: "9 Bridge Street, Harlow Crossing" }),
  contract({ id: "a-fennick", network: "A", name: "Fennick", x: 31, y: 27, diesel: 183.2, address: "17 Mill Road, Fennick" }),
  contract({ id: "a-dunmarrow", network: "A", name: "Dunmarrow", x: 215, y: 142, diesel: 179.8, address: "Saleyards Road, Dunmarrow" }),
  contract({
    id: "a-lantern",
    network: "A",
    name: "Lantern Creek",
    x: 172,
    y: 111,
    diesel: 181.1,
    address: "Quill Highway, Lantern Creek",
    check: "Pinned from the supplier's address list; nobody has checked it on site yet.",
  }),
  contract({ id: "a-saltbush", network: "A", name: "Saltbush Gap", x: 111, y: 155, diesel: 184.6, address: "3 Gap Road, Saltbush Gap" }),

  contract({ id: "b-ninebark", network: "B", name: "Ninebark Bore", x: 153, y: 79, diesel: 174.9, address: "Ninebark track, off the Harlow Highway" }),
  contract({
    id: "b-corvane",
    network: "B",
    name: "Corvane",
    x: 84,
    y: 105,
    diesel: 180.6,
    address: "Old weighbridge, Corvane",
    check: "The supplier lists this depot at the old weighbridge; the pin is a best guess.",
  }),
  contract({ id: "b-kilvarra", network: "B", name: "Kilvarra", x: 78, y: 51, diesel: 180.4, address: "22 Ridge Road, Kilvarra" }),
  contract({ id: "b-wedgetail", network: "B", name: "Wedgetail Siding", x: 191, y: 58, diesel: 176.4, address: "Wedgetail track, off the Harlow Highway" }),
  contract({ id: "b-dunmarrow", network: "B", name: "Dunmarrow West", x: 207, y: 135, diesel: 183.9, address: "Quill Highway, Dunmarrow" }),
  contract({ id: "b-tarrowin", network: "B", name: "Tarrowin East", x: 51, y: 124, diesel: 182.0, address: "88 Harlow Highway, Tarrowin" }),
];

/** Fuel-card sites with their entry in this morning's price feed. Raw prices in c/L, as sent. */
export const CARD: CardSite[] = [
  card({ id: "c-tarrowin", name: "Tarrowin Truck Stop", class: "truckStop", x: 39, y: 119, hours: "24/7", listing: "Tarrowin Truck Stop", address: "Western Road, Tarrowin", feed: { Diesel: 193.9, _updated: "2026-12-02T19:05:00Z" } }),
  card({ id: "c-corvane", name: "Corvane Roadhouse", class: "highway", x: 76, y: 111, hours: "24/7", listing: "Corvane Roadhouse", address: "Harlow Highway, Corvane", feed: { Diesel: 191.4, _updated: "2026-12-01T22:40:00Z" } }),
  card({ id: "c-quillabar", name: "Quillabar Truck Stop", class: "truckStop", x: 114, y: 89, hours: "24/7", listing: "Quillabar Truck Stop", address: "1 Harlow Highway, Quillabar (enter by the weighbridge gate)", feed: { Diesel: 191.4, _updated: "2026-12-02T20:52:00Z" } }),
  card({ id: "c-quillabar-town", name: "Quillabar Town", class: "town", x: 129, y: 89, listing: "Quillabar Service Centre", address: "60 Junction Street, Quillabar", hours: "6am to 10pm", feed: { Diesel: 189.9, _updated: "2026-12-02T08:15:00Z" } }),
  card({ id: "c-brackenby", name: "Brackenby Roadhouse", class: "highway", x: 159, y: 66, hours: "24/7", listing: "Brackenby Roadhouse", address: "Harlow Highway, Brackenby", feed: { Diesel: 190.9, _updated: "2026-12-02T21:10:00Z" } }),
  card({ id: "c-brackenby-north", name: "Brackenby North", class: "town", x: 170, y: 54, hours: "24/7", listing: "Brackenby North Service Centre", address: "5 Station Street, Brackenby", feed: { Diesel: 190.4, _updated: "2026-11-30T23:30:00Z" } }),
  card({ id: "c-harlow", name: "Harlow Crossing Truck Stop", class: "truckStop", x: 203, y: 33, hours: "24/7", listing: "Harlow Crossing Truck Stop", address: "Harlow Highway, Harlow Crossing", feed: { Diesel: 194.9, _updated: "2026-12-02T18:45:00Z" } }),
  card({ id: "c-fennick", name: "Fennick Town", class: "town", x: 37, y: 31, hours: "6am to 9pm", listing: "Fennick Service Centre", address: "2 Mill Road, Fennick", feed: { Diesel: 192.9, _updated: "2026-12-01T06:00:00Z" } }),
  card({ id: "c-kilvarra", name: "Kilvarra Roadhouse", class: "highway", x: 69, y: 47, hours: "24/7", listing: "Kilvarra Roadhouse", address: "Quill Highway, Kilvarra", feed: { Diesel: 193.9, _updated: "2026-12-02T09:20:00Z" } }),
  card({ id: "c-lantern", name: "Lantern Creek Truck Stop", class: "truckStop", x: 164, y: 106, hours: "24/7", listing: "Lantern Creek Truck Stop", address: "Quill Highway, Lantern Creek", feed: { Diesel: 190.9, _updated: "2026-12-02T20:20:00Z" } }),
  card({ id: "c-dunmarrow", name: "Dunmarrow North", class: "town", x: 218, y: 128, hours: "24/7", listing: "Dunmarrow North Service Centre", address: "Eastern Road, Dunmarrow", feed: { Diesel: 191.9, _updated: "2026-12-02T03:35:00Z" } }),
  card({ id: "c-saltbush", name: "Saltbush Gap Roadhouse", class: "highway", x: 116, y: 145, hours: "24/7", listing: "Saltbush Gap Roadhouse", address: "Gap Road, Saltbush Gap", feed: { Diesel: 195.9, _updated: "2026-12-02T07:50:00Z" } }),
  card({ id: "c-mulgara", name: "Mulgara Bore", class: "outer", x: 118, y: 120, hours: "24/7", listing: "Mulgara Bore Roadhouse", address: "Gap Road, Mulgara Bore", feed: { "Premium Diesel": 203.9, _updated: "2026-12-02T01:00:00Z" } }),
  card({ id: "c-halfmoon", name: "Halfmoon Bore", class: "outer", x: 30, y: 67, hours: "24/7", listing: "Halfmoon Bore Roadhouse", address: "Western Road, Halfmoon Bore", feed: { Diesel: 196.9, _updated: "2026-09-24T04:10:00Z" } }),
  card({ id: "c-saltpan", name: "Saltpan Rest", class: "outer", x: 166, y: 154, hours: "24/7", listing: "Saltpan Rest", address: "Southern Road, Saltpan", feed: { Diesel: 1.979, _updated: "2026-12-02T07:40:00Z" } }),
  card({ id: "c-kestrel", name: "Kestrel Bend", class: "highway", x: 149, y: 99, hours: "24/7", listing: "Kestrel Bend Roadhouse", address: "Quill Highway, Kestrel Bend", feed: { Diesel: 190.4, _updated: "2026-12-02T19:55:00Z" } }),
  card({ id: "c-quandong", name: "Quandong Rest", class: "highway", x: 189, y: 46, hours: "24/7", listing: "Quandong Rest", address: "Harlow Highway, Quandong", feed: { Diesel: 192.4, _updated: "2026-12-02T12:25:00Z" } }),
  card({ id: "c-copperleaf", name: "Copperleaf Siding", class: "outer", x: 221, y: 70, hours: "7am to 7pm", listing: "Copperleaf Siding Store", address: "Eastern Road, Copperleaf Siding", feed: { Diesel: 189.4, _updated: "2026-11-29T05:05:00Z" } }),
  card({ id: "c-pardalote", name: "Pardalote Rest", class: "highway", x: 74, y: 144, hours: "24/7", listing: "Pardalote Rest", address: "Southern Road, Pardalote", feed: { Diesel: 193.4, _updated: "2026-12-02T10:30:00Z" } }),
  card({ id: "c-brolga", name: "Brolga Siding", class: "outer", x: 114, y: 45, hours: "24/7", listing: "Brolga Siding Roadhouse", address: "Ridge Road, Brolga Siding", feed: { Diesel: 190.9, _updated: "2026-12-01T21:15:00Z" } }),
];

/** The card's rate sheet: c/L off the pump price for each class, every class shown on the map. */
export const CARD_SETTINGS: CardSettings = {
  rates: {
    truckStop: { diesel: 12, petrol: 6 },
    highway: { diesel: 9.5, petrol: 5 },
    town: { diesel: 7, petrol: 4 },
    outer: { diesel: 4, petrol: 2 },
  },
  classes: ["truckStop", "highway", "town", "outer"],
};

export const CLASS_LABEL = { truckStop: "Truck stop", highway: "Highway", town: "Town", outer: "Outer" } as const;

// ---- Routes ----

/** A route's points as [lat, lng], joined from its roads, the way production gets them back
    from the routing service. */
export function routePoints(from: TownId, to: TownId): Pt[] {
  const forward = ITINERARIES[`${from}>${to}`];
  const roads = forward ?? [...(ITINERARIES[`${to}>${from}`] ?? [])].reverse();
  const start = TOWNS[from];
  const out: [number, number][] = [[start.x, start.y]];
  for (const id of roads) {
    const road = ROADS.find((r) => r.id === id);
    if (!road) continue;
    const [last] = out.slice(-1);
    const first = road.pts[0]!;
    const pts = last && last[0] === first[0] && last[1] === first[1] ? road.pts : [...road.pts].reverse();
    out.push(...pts.slice(1));
  }
  return out.map(([x, y]) => {
    const p = at(x, y);
    return [p.lat, p.lng] as const;
  });
}
