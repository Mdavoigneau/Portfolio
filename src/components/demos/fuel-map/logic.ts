/**
 * The fuel map's rules, ported from the production code. Pure TypeScript: no React, no page.
 *
 * Production keeps them in two files:
 *   public/app.js   the phone page: the distance between two points, the all-in price, the
 *                   ranking along a route, the ranking of what is in view, the price thirds
 *                   behind the pin colours, opening hours, the hand-off links, and the line
 *                   that dates each source's prices;
 *   src/<card>.ts   the Worker's fuel-card module, named after the card's brand (left out
 *                   here): which pump prices to trust, and the card price, which is the pump
 *                   price less the discount for the site's class.
 *
 * Each port names the function it mirrors. Where production reads something global (the
 * station list, the map's bounds, the GPS fix, the clock), the port takes it as an argument,
 * so the same inputs always give the same answer.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

/** A route point as production keeps it: [lat, lng]. */
export type Pt = readonly [number, number];

// ---- Stations ----

/** Three networks: two contract suppliers, each sending a weekly price file, and a fuel card. */
export type Network = "A" | "B" | "card";

/** Prices in c/L after the group's discount. Production also carries AdBlue; the miniature
    prices diesel only, so its data has no petrol either. */
export interface Prices {
  diesel?: number | undefined;
  ulp?: number | undefined;
  pulp?: number | undefined;
}

export interface Station extends LatLng {
  id: string;
  name: string;
  network: Network;
  /** The badge on the pin and in the list: "Supplier A", "Supplier B" or "Fuel card". */
  supplier: string;
  /** Why the pin's location is not confirmed yet, or "" when it is. */
  check: string;
  hours?: string;
  /** The name the site goes by in the map apps. */
  listing?: string;
  address?: string;
  prices: Prices;
}

/** A station on the diesel map: one that has a diesel price. */
export interface DieselStation extends Station {
  prices: Prices & { diesel: number };
}

/** Anything with a diesel price: all the ranking needs. */
export interface Priced {
  prices: { diesel: number };
}

/** A contract supplier's station, priced from the supplier's latest file. */
export interface ContractStation extends Omit<Station, "network" | "prices"> {
  network: "A" | "B";
  diesel: number;
}

/** A fuel-card site and its entry in the public price feed, e.g. { Diesel: 191.4, _updated: ISO }. */
export interface CardSite extends Omit<Station, "network" | "prices"> {
  network: "card";
  class: CardClass;
  feed: FeedPrices;
}

// ---- Fuel-card prices (production: src/<card>.ts) ----

/** The card's rate sheet sorts sites into classes, each with its own discount off the pump. */
export type CardClass = "truckStop" | "highway" | "town" | "outer";

export interface Rate {
  diesel: number; // c/L off the pump price
  petrol: number;
}

/** Production also lets the office switch whole states off; the invented region is one state. */
export interface CardSettings {
  rates: Record<CardClass, Rate>;
  classes: CardClass[]; // the classes shown on the map
}

/** One site's prices as the feed names them: "Diesel", "Premium Diesel", "U91", "U95", "U98",
    plus "_updated", when they last changed. */
export type FeedPrices = Record<string, number | string>;

/** A site's pump prices in c/L and when they last changed. */
export interface Pump {
  diesel?: number | undefined;
  premiumDiesel?: boolean; // the diesel is premium, because that is all the site sells
  ulp?: number | undefined;
  pulp?: number | undefined;
  at?: string | undefined;
}

/** A price unchanged for longer than this is from a site that stopped reporting. */
export const OLDEST_PRICE_DAYS = 60;

/**
 * A site's pump prices from its feed entry. A price counts only above 30 and below 700 c/L
 * (anything else is a slip, such as dollars for cents) and is kept to 0.1 c. A site whose
 * prices have not changed for OLDEST_PRICE_DAYS gets nothing. Diesel falls back to premium
 * diesel when that is all the site sells.
 * Production: pumpFrom() in src/<card>.ts, with `now` standing in for Date.now().
 */
export function pumpFrom(prices: FeedPrices | undefined, now: number): Pump | null {
  if (!prices) return null;
  const price = (name: string) => {
    const v = prices[name];
    return typeof v === "number" && v > 30 && v < 700 ? Math.round(v * 10) / 10 : undefined;
  };
  const at = typeof prices._updated === "string" && !Number.isNaN(Date.parse(prices._updated)) ? prices._updated : undefined;
  if (at && now - Date.parse(at) > OLDEST_PRICE_DAYS * 864e5) return null;
  const regular = price("Diesel");
  const pump: Pump = { diesel: regular ?? price("Premium Diesel"), ulp: price("U91"), pulp: price("U95") ?? price("U98"), at };
  if (regular === undefined && pump.diesel !== undefined) pump.premiumDiesel = true;
  return pump.diesel !== undefined || pump.ulp !== undefined || pump.pulp !== undefined ? pump : null;
}

/**
 * A fuel-card site as the map shows it: only when its class is switched on and it has a pump
 * price that is not stale, at the pump prices less its class's discount, each kept to 0.1 c.
 * The phone gets the result alone, never the pump price or the discount.
 * Production: <card>Station() in src/<card>.ts, which first looks the pump price up by the
 * site's feed code; here the site's own pump price is passed in.
 */
export function cardStation(site: CardSite, settings: CardSettings, pump: Pump | null, now: number): Station | null {
  if (!settings.classes.includes(site.class)) return null;
  if (!pump || (pump.at && now - Date.parse(pump.at) > OLDEST_PRICE_DAYS * 864e5)) return null;
  const rate = settings.rates[site.class];
  const less = (v: number | undefined, off: number) => (v === undefined ? undefined : Math.round((v - off) * 10) / 10);
  const prices = Object.fromEntries(
    Object.entries({ diesel: less(pump.diesel, rate.diesel), ulp: less(pump.ulp, rate.petrol), pulp: less(pump.pulp, rate.petrol) })
      .filter(([, v]) => v !== undefined)
  ) as Prices;
  const { feed, class: siteClass, ...shown } = site; // the phone needs neither the feed entry nor the class
  return { ...shown, prices };
}

/**
 * Every station the phone gets, slimmed from mapData() in src/data.ts: a contract station takes
 * the price in its supplier's file, a fuel-card site its card price. Then, as load() in
 * public/app.js does, only the stations with a diesel price stay on the diesel map.
 */
export function mapStations(
  contract: readonly ContractStation[],
  card: readonly CardSite[],
  settings: CardSettings,
  now: number
): DieselStation[] {
  const shown: Station[] = [
    ...contract.map(({ diesel, ...s }): Station => ({ ...s, prices: { diesel } })),
    ...card.flatMap((site) => {
      const station = cardStation(site, settings, pumpFrom(site.feed, now), now);
      return station ? [station] : [];
    }),
  ];
  return shown.filter((s): s is DieselStation => s.prices.diesel != null);
}

// ---- What a stop really costs (production: public/app.js) ----

/** What a detour costs a loaded truck. Production: the TRUCK constant in public/app.js; here
    the fill, the fuel use and the driver's rate come from the sliders. */
export interface Truck {
  fillLitres: number; // litres bought at the stop
  litresPer100km: number; // fuel burned on the detour
  driverPerHour: number; // $ of driver time
  kmh: number; // average detour speed
  roadFactor: number; // road km per straight-line km
}

export const TRUCK: Truck = { fillLitres: 800, litresPer100km: 55, driverPerHour: 40, kmh: 80, roadFactor: 1.3 };
export const CORRIDOR_KM = 15; // stations this close to the route count as "along the way"
export const LIST_SIZE = 8;

/** Prices on screen: one decimal. Production: fmt() in public/app.js. */
export const fmt = (n: number) => n.toFixed(1);

/** Great-circle distance in km (haversine). Production: km() in public/app.js. */
export function km(a: LatLng, b: LatLng): number {
  const p = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * p) / 2) ** 2 +
    Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(((b.lng - a.lng) * p) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** The price on the map plus the detour's fuel and driver time, spread over the litres bought
    (c/L). Production: allIn() in public/app.js. */
export function allIn(s: Priced, detourKm: number, truck: Truck = TRUCK): number {
  const price = s.prices.diesel;
  const dollars = detourKm * (truck.litresPer100km / 100) * (price / 100) + (detourKm / truck.kmh) * truck.driverPerHour;
  return price + (dollars / truck.fillLitres) * 100;
}

export type Tier = "cheap" | "mid" | "dear";

/** The diesel prices that end the cheapest and the middle thirds, over every station on the
    map. Production: worked out in load(), public/app.js. */
export function tiersOf(stations: readonly Priced[]): [number, number] {
  const sorted = stations.map((s) => s.prices.diesel).sort((a, b) => a - b);
  return [sorted[Math.floor(sorted.length / 3)] ?? 0, sorted[Math.floor((sorted.length * 2) / 3)] ?? 0];
}

/** Which third a station's price falls in; its pin and its row take that colour.
    Production: tier() in public/app.js. */
export function tier(s: Priced, tiers: readonly [number, number]): Tier {
  const p = s.prices.diesel;
  return p <= tiers[0] ? "cheap" : p <= tiers[1] ? "mid" : "dear";
}

/** Opening hours worth flagging: anything that isn't round the clock.
    Production: limitedHours() in public/app.js. */
export const limitedHours = (s: { hours?: string }) => (s.hours && s.hours !== "24/7" ? s.hours : "");

/** One row of a ranking. */
export interface Ranked<S extends Priced = DieselStation> {
  s: S;
  cost: number; // all in, c/L
  extra: number; // what the detour adds, c/L
  kind: "detour" | "round trip" | null; // null: ranked on price alone
  detour: number; // road km the cost was worked out on
  note: string;
}

/**
 * Distance from a station to the route line, and how far along the route that point is. Each
 * segment is flattened to km around the station's latitude, and the station is projected onto
 * it, clamped to its ends. pts are [lat, lng]; cum is the km run to each point.
 * Production: closest() in public/app.js.
 */
export function closest(s: LatLng, pts: readonly Pt[], cum: readonly number[]): { off: number; at: number } {
  const kx = 111.32 * Math.cos((s.lat * Math.PI) / 180);
  const ky = 110.57;
  let off = Infinity;
  let at = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [aLat, aLng] = pts[i]!;
    const [bLat, bLng] = pts[i + 1]!;
    const ax = (aLng - s.lng) * kx;
    const ay = (aLat - s.lat) * ky;
    const dx = (bLng - aLng) * kx;
    const dy = (bLat - aLat) * ky;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < off) {
      off = d;
      at = cum[i]! + t * (cum[i + 1]! - cum[i]!);
    }
  }
  return { off, at };
}

/** The km run to each point of a route. Production builds it at the top of rankAlong(). */
export function cumulative(pts: readonly Pt[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const [aLat, aLng] = pts[i - 1]!;
    const [bLat, bLng] = pts[i]!;
    cum.push(cum[i - 1]! + km({ lat: aLat, lng: aLng }, { lat: bLat, lng: bLng }));
  }
  return cum;
}

/**
 * Route: the stations within CORRIDOR_KM of the line, ranked by price plus the detour off it
 * and back, that detour being twice the distance off the route, times the road factor.
 * pts are [lat, lng]. Production: rankAlong() in public/app.js, which also marks each station
 * on or off the route for its pin; here a station is on the route when it is in the result.
 */
export function rankAlong<S extends LatLng & Priced>(pts: readonly Pt[], stations: readonly S[], truck: Truck = TRUCK): Ranked<S>[] {
  const cum = cumulative(pts);
  const lats = pts.map((p) => p[0]);
  const lngs = pts.map((p) => p[1]);
  const pad = CORRIDOR_KM / 80; // degrees, generous
  const box = {
    south: Math.min(...lats) - pad,
    north: Math.max(...lats) + pad,
    west: Math.min(...lngs) - pad,
    east: Math.max(...lngs) + pad,
  };
  const ranked: Ranked<S>[] = [];
  for (const s of stations) {
    if (s.lat < box.south || s.lat > box.north || s.lng < box.west || s.lng > box.east) continue;
    const { off, at } = closest(s, pts, cum);
    if (off > CORRIDOR_KM) continue;
    const detour = 2 * off * truck.roadFactor;
    const cost = allIn(s, detour, truck);
    const where = off < 1 ? "on the route" : `${Math.round(off)} km off route`;
    ranked.push({ s, cost, extra: cost - s.prices.diesel, kind: "detour", detour, note: `km ${Math.round(at)} · ${where}` });
  }
  return ranked.sort((a, b) => a.cost - b.cost);
}

/** The map's view, in degrees. */
export interface Bounds {
  south: number;
  north: number;
  west: number;
  east: number;
}

/**
 * No route: the stations in view, ranked by price plus the round trip from the driver when the
 * phone knows where they are, else by price alone. Production: rankInView() in public/app.js,
 * which reads the map's bounds and the GPS fix (both arguments here) and, with no fix, notes
 * each station's state; the invented region is one state, so that note is left blank.
 */
export function rankInView<S extends LatLng & Priced>(
  bounds: Bounds,
  me: LatLng | null,
  stations: readonly S[],
  truck: Truck = TRUCK
): Ranked<S>[] {
  return stations
    .filter((s) => s.lat >= bounds.south && s.lat <= bounds.north && s.lng >= bounds.west && s.lng <= bounds.east)
    .map((s): Ranked<S> => {
      if (!me) return { s, cost: s.prices.diesel, extra: 0, kind: null, detour: 0, note: "" };
      const road = km(me, s) * truck.roadFactor;
      const cost = allIn(s, 2 * road, truck);
      return { s, cost, extra: cost - s.prices.diesel, kind: "round trip", detour: 2 * road, note: `~${Math.round(road)} km away` };
    })
    .sort((a, b) => a.cost - b.cost);
}

// ---- Leaving the map (production: public/app.js) ----

export interface AppLinks {
  google: string;
  apple: string;
  waze: string;
}

/**
 * The links that open a station in Google Maps, Apple Maps or Waze, at the station's own listing
 * where possible (opening hours, directions) rather than a bare pin. Fuel-card sites were not
 * looked up one by one, so a search for the listing's name and address opens them. A note in
 * brackets is dropped from the address. Production: appLinks() in public/app.js, which first
 * uses a station's own Google listing link when it has one; no invented station has one.
 */
export function appLinks(s: Station): AppLinks {
  const ll = `${s.lat},${s.lng}`;
  const address = (s.address || "").replace(/\s*\(.*?\)/g, "");
  const search = s.network === "card" && s.listing && address ? encodeURIComponent(`${s.listing}, ${address}`) : ll;
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${search}`,
    apple:
      s.listing && address
        ? `https://maps.apple.com/?q=${encodeURIComponent(`${s.listing}, ${address}`)}&sll=${ll}`
        : `https://maps.apple.com/?ll=${ll}&q=${encodeURIComponent(`${s.supplier} ${s.name}`)}`,
    waze: `https://waze.com/ul?ll=${ll}&navigate=yes`,
  };
}

/** A source of prices and the day they are from (YYYY-MM-DD). */
export interface Source {
  supplier: string;
  asOf: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-02" as "2 Dec". */
export const dayMonth = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""}`;

/**
 * The line that dates each source's prices, where a source more than 3 days old is marked old.
 * Production: showSources() in public/app.js, which writes the line into the page (with a note
 * for any supplier whose GST basis is unconfirmed, left out here) and dates by the phone's clock
 * and time zone; here the day starts at midnight UTC+10 and `now` is fixed.
 */
export function showSources(sources: readonly Source[], now: number): { supplier: string; label: string; stale: boolean }[] {
  return sources.map((src) => {
    const day = Date.parse(`${src.asOf}T00:00:00+10:00`);
    const stale = (now - day) / 864e5 > 3;
    return { supplier: src.supplier, label: dayMonth(src.asOf), stale };
  });
}

// ---- Miniature only: not in production ----

/** The detour's two costs, for the worked sum under the map. The same arithmetic as allIn(),
    split into its fuel and driver-time terms; production shows only the total. */
export function detourParts(s: Priced, detourKm: number, truck: Truck = TRUCK) {
  const price = s.prices.diesel;
  const fuelDollars = detourKm * (truck.litresPer100km / 100) * (price / 100);
  const timeDollars = (detourKm / truck.kmh) * truck.driverPerHour;
  return {
    fuelDollars,
    timeDollars,
    fuelCpl: (fuelDollars / truck.fillLitres) * 100,
    timeCpl: (timeDollars / truck.fillLitres) * 100,
  };
}

/** A route's length along its points. Production takes it from the routing service. */
export function lengthKm(pts: readonly Pt[]): number {
  return cumulative(pts).at(-1) ?? 0;
}

/** For the line under the list: the ranked station that is cheapest at the pump, beside the
    one ranked first. When they differ, the detour cost more than the price difference. */
export function pumpVersusAllIn<S extends Priced>(ranked: readonly Ranked<S>[]): { first: Ranked<S>; cheapest: Ranked<S> } | null {
  const first = ranked[0];
  if (!first) return null;
  const cheapest = ranked.reduce((best, r) => (r.s.prices.diesel < best.s.prices.diesel ? r : best), first);
  return { first, cheapest };
}
