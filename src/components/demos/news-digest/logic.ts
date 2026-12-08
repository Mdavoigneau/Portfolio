/**
 * The weekday agriculture news digest, ported from production.
 *
 *   feeds > dedupe > 24-hour cutoff > triage > scrape > summarise > rank > render > send
 *
 * main.py runs the pipeline, template.py lays out the email, markets.py reads
 * the prices and history.py keeps what the price sources do not. Every
 * function below names the one it mirrors. The rules are production's; the
 * plumbing is not:
 *
 *   - nothing is fetched: feeds, article pages and prices arrive as data;
 *   - nothing calls a model: a ModelClient answers with precomputed JSON
 *     (./morning.ts), and this file parses it exactly as production does;
 *   - an article body travels as its length, not its text;
 *   - where a function returns more than production's does, the extra is a
 *     trace for the miniature's panels, and its type says so.
 *
 * Pure TypeScript: no React, no clock, no network.
 */

// ---------------------------------------------------------------- config

/** main.py config. Production reads the first two from app settings; here the sliders set them. */
export const MAX_ITEMS = 12;
export const TRIAGE_FACTOR = 1.5;
export const WINDOW_HOURS = 24;
export const MAX_BODY_CHARS = 7000; // about 1,800 tokens
export const SUMMARY_WORDS = 30; // summaries run 20 to 30 words; shorten() holds the ceiling

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** AEST. Production's TZ is a fixed UTC+10, with no daylight saving. */
const TZ_MS = 10 * HOUR_MS;

// ---------------------------------------------------------------- dates

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

interface Clock {
  year: number;
  month: number;
  date: number;
  weekday: number;
  hours: number;
  minutes: number;
}

/** An instant read on an AEST wall clock. */
function aest(ms: number): Clock {
  const d = new Date(ms + TZ_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    date: d.getUTCDate(),
    weekday: d.getUTCDay(),
    hours: d.getUTCHours(),
    minutes: d.getUTCMinutes(),
  };
}

const monthName = (m: number): string => MONTH_NAMES[m] ?? "";
const dayName = (w: number): string => DAY_NAMES[w] ?? "";
const pad2 = (n: number): string => String(n).padStart(2, "0");

/** strftime("%-d %b") in AEST, as subject_for writes it: "16 Sep". */
export function shortStamp(ms: number): string {
  const c = aest(ms);
  return `${c.date} ${monthName(c.month).slice(0, 3)}`;
}

/** strftime("%-d %B %Y") in AEST, as render writes it: "16 September 2026". */
export function longStamp(ms: number): string {
  const c = aest(ms);
  return `${c.date} ${monthName(c.month)} ${c.year}`;
}

/** strftime("%A") in AEST: "Wednesday". */
export function weekdayOf(ms: number): string {
  return dayName(aest(ms).weekday);
}

/** A time of day in AEST: "09:10". */
export function timeLabel(ms: number): string {
  const c = aest(ms);
  return `${pad2(c.hours)}:${pad2(c.minutes)}`;
}

/** A date in AEST: "Wed 16 Sep", or "Wed 16 Sep 2026" with the year. */
export function dateLabel(ms: number, withYear = false): string {
  const c = aest(ms);
  return `${dayName(c.weekday).slice(0, 3)} ${c.date} ${monthName(c.month).slice(0, 3)}${withYear ? ` ${c.year}` : ""}`;
}

/** A feed time as the panels show it: "Tue 15 Sep 16:05". Given the run's
    time, a stamp from another year carries its year: "Wed 17 Sep 2025 10:00". */
export function clockLabel(ms: number, now?: number): string {
  return `${dateLabel(ms, now !== undefined && aest(now).year !== aest(ms).year)} ${timeLabel(ms)}`;
}

/** An ISO calendar date ("2026-09-15") moved by n days. */
export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** 0 for Sunday to 6 for Saturday. */
export function weekdayIndex(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

/** template.py, _day: "%a %-d %b", so "Tue 15 Sep"; empty when there is no date. */
export function day(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  return `${dayName(d.getUTCDay()).slice(0, 3)} ${d.getUTCDate()} ${monthName(d.getUTCMonth()).slice(0, 3)}`;
}

// ---------------------------------------------------------------- feeds

export type FeedKind = "Trade press" | "Industry body" | "Government" | "General news";

/** feeds.py: one entry of FEEDS, listed in priority order. */
export interface Feed {
  readonly id: string;
  readonly url: string;
  readonly source: string;
  /** The article page can be fetched for full text (no paywall). */
  readonly scrapable: boolean;
  readonly kind: FeedKind;
  readonly note?: string;
}

/** One RSS entry, with feedparser's field names. */
export interface FeedEntry {
  /** A key for the miniature; feeds carry none, production works with list positions. */
  readonly id: string;
  readonly title: string;
  readonly link: string;
  readonly published?: string;
  readonly updated?: string;
  readonly created?: string;
  /** feedparser's entry.summary: the <description>, HTML and all. */
  readonly summary: string;
  /** content:encoded, for feeds that carry the full text. Held as lengths here. */
  readonly content?: readonly { readonly chars: number }[];
}

export interface FeedSource {
  readonly feed: Feed;
  readonly entries: readonly FeedEntry[];
}

/** main.py, Item. */
export interface Item {
  readonly id: string;
  readonly feed: Feed;
  readonly title: string;
  readonly link: string;
  /** epoch milliseconds */
  readonly published: number;
  readonly excerpt: string;
  readonly source: string;
  readonly scrapable: boolean;
  /** The article text's length. Production holds the text itself. */
  body: number;
  summary: string;
  tags: string[];
  /** A government decision; the template gives these their own section. */
  policy: boolean;
}

/** main.py, Item.text_for_model, as a length: the scraped body, else the excerpt, capped. */
export function textForModel(item: Item): number {
  return Math.min(item.body || item.excerpt.length, MAX_BODY_CHARS);
}

const MONTH_KEYS = [
  "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const ZONES: Record<string, number> = {
  UT: 0, UTC: 0, GMT: 0, Z: 0,
  AST: -400, ADT: -300, EST: -500, EDT: -400, CST: -600, CDT: -500, MST: -700, MDT: -600, PST: -800, PDT: -700,
};

/**
 * Python's email.utils.parsedate_to_datetime, for the shape feed dates take:
 * "Tue, 15 Sep 2026 16:05:00 +1000". It throws where Python raises ValueError;
 * the rarer reorderings Python tolerates are left out. What matters here is
 * that a month must be one of its names, so "Sept" is rejected. A date with no
 * zone (or "-0000") comes back naive, as in Python.
 */
export function parsedateToDatetime(data: string): { ms: number; naive: boolean } {
  const fail = () => new Error(`Invalid date value or format "${data}"`);
  let parts = data.split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (first === undefined) throw fail();
  if (first.endsWith(",") || DAY_KEYS.includes(first.toLowerCase())) {
    parts = parts.slice(1);
  } else {
    const i = first.lastIndexOf(",");
    if (i >= 0) parts[0] = first.slice(i + 1);
  }
  if (parts.length === 4) {
    const s = parts[3] ?? "";
    let i = s.indexOf("+");
    if (i === -1) i = s.indexOf("-");
    if (i > 0) parts = [...parts.slice(0, 3), s.slice(0, i), s.slice(i)];
    else parts.push(""); // no zone
  }
  if (parts.length < 5) throw fail();
  let [dd = "", mm = "", yy = "", tm = "", tz = ""] = parts;
  mm = mm.toLowerCase();
  if (!MONTH_KEYS.includes(mm)) {
    [dd, mm] = [mm, dd.toLowerCase()];
    if (!MONTH_KEYS.includes(mm)) throw fail();
  }
  const month = MONTH_KEYS.indexOf(mm) % 12;
  const date = Number(dd.replace(/,$/, ""));
  let year = Number(yy.replace(/,$/, ""));
  const clock = tm.replace(/,$/, "").split(":").map(Number);
  if (clock.length < 2 || clock.length > 3) throw fail();
  const [hh = NaN, mi = NaN, ss = 0] = clock;
  if ([date, year, hh, mi, ss].some((n) => !Number.isInteger(n))) throw fail();
  if (year < 100) year += year > 68 ? 1900 : 2000;

  const zone = tz.toUpperCase();
  let offset: number | null = null;
  if (zone in ZONES) offset = ZONES[zone] ?? null;
  else if (/^[+-]?\d+$/.test(zone)) offset = zone.startsWith("-") && Number(zone) === 0 ? null : Number(zone);

  const wall = Date.UTC(year, month, date, hh, mi, ss);
  const check = new Date(wall);
  if (check.getUTCDate() !== date || check.getUTCMonth() !== month) throw fail(); // Python's datetime() refuses 31 Sep
  if (offset === null) return { ms: wall, naive: true };
  // -0500 means five hours behind UTC
  const minutes = Math.sign(offset) * (Math.floor(Math.abs(offset) / 100) * 60 + (Math.abs(offset) % 100));
  return { ms: wall - minutes * 60_000, naive: false };
}

/** main.py, parse_date: the entry's first readable date, as epoch milliseconds. */
export function parseDate(entry: FeedEntry): number | null {
  for (const key of ["published", "updated", "created"] as const) {
    const raw = entry[key];
    if (!raw) continue;
    // One source writes September as "Sept", which the email date parser
    // rejects, so every September item it sent was dropped as undated.
    const fixed = raw.replace(/\bSept\b/gi, "Sep");
    try {
      return parsedateToDatetime(fixed).ms; // a naive date is read as UTC
    } catch {
      continue;
    }
  }
  return null;
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…",
};

/** The part of Python's html.unescape the feeds need: named entities above, and numeric ones. */
function unescape(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref.startsWith("#x") || ref.startsWith("#X")) return String.fromCodePoint(parseInt(ref.slice(2), 16));
    if (ref.startsWith("#")) return String.fromCodePoint(parseInt(ref.slice(1), 10));
    return ENTITIES[ref.toLowerCase()] ?? whole;
  });
}

/** main.py, clean: tags out, entities decoded, whitespace collapsed. */
export function clean(text: string): string {
  return unescape(text.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/** main.py, fetch_feeds: the link a story is known by, query string and trailing slash stripped. */
export function normaliseLink(link: string): string {
  return (link.split("?")[0] ?? "").replace(/\/+$/, "");
}

export type EntryFate = "kept" | "duplicate" | "older" | "undated" | "no link";

/** Trace: what happened to one entry, for the panels. */
export interface EntryTrace {
  readonly entry: FeedEntry;
  readonly feed: Feed;
  readonly link: string;
  readonly when: number | null;
  readonly fate: EntryFate;
  /** for a duplicate, the feed whose copy was kept */
  readonly keptBy: Feed | null;
}

/** Trace: production's per-feed log line, "ok ... 7 new of 8" or "EMPTY". */
export interface FeedTrace {
  readonly feed: Feed;
  readonly status: "ok" | "EMPTY";
  readonly entries: number;
  readonly kept: number;
}

export interface FetchResult {
  /** what production returns: the window, newest first */
  readonly items: Item[];
  readonly feeds: readonly FeedTrace[];
  readonly entries: readonly EntryTrace[];
}

/**
 * main.py, fetch_feeds. Feeds are read in priority order, so when two carry
 * the same link the earlier feed's copy is kept: trade press before general
 * news. A link is only marked seen once its entry passes the date check.
 */
export function fetchFeeds(sources: readonly FeedSource[], cutoff: number): FetchResult {
  const items: Item[] = [];
  const seen = new Map<string, Feed>(); // production keeps a set; the map also remembers who kept the link
  const feeds: FeedTrace[] = [];
  const entries: EntryTrace[] = [];

  for (const { feed, entries: list } of sources) {
    if (!list.length) {
      // The classic trap: 200 OK, valid content-type, nothing inside.
      feeds.push({ feed, status: "EMPTY", entries: 0, kept: 0 });
      continue;
    }
    let kept = 0;
    for (const e of list) {
      const link = normaliseLink(e.link);
      const keptBy = seen.get(link);
      if (!link || keptBy) {
        entries.push({ entry: e, feed, link, when: null, fate: keptBy ? "duplicate" : "no link", keptBy: keptBy ?? null });
        continue;
      }
      const when = parseDate(e);
      if (when === null || when < cutoff) {
        entries.push({ entry: e, feed, link, when, fate: when === null ? "undated" : "older", keptBy: null });
        continue;
      }
      // A feed that carries the full text needs no scraping later.
      let excerpt = clean(e.summary);
      let body = Math.max(0, ...(e.content ?? []).map((c) => c.chars));
      // One source puts the whole document in <description>; everyone else puts a teaser there.
      if (excerpt.length > 800 && excerpt.length > body) {
        body = excerpt.length;
        excerpt = excerpt.slice(0, 400);
      }
      seen.set(link, feed);
      kept += 1;
      items.push({
        id: e.id,
        feed,
        title: clean(e.title) || "(untitled)",
        link,
        published: when,
        excerpt,
        source: feed.source,
        scrapable: feed.scrapable,
        body,
        summary: "",
        tags: [],
        policy: false,
      });
      entries.push({ entry: e, feed, link, when, fate: "kept", keptBy: null });
    }
    feeds.push({ feed, status: "ok", entries: list.length, kept });
  }

  items.sort((a, b) => b.published - a.published); // stable, like Python's sort
  return { items, feeds, entries };
}

// ---------------------------------------------------------------- the model

/**
 * Stands in for the OpenAI client. Each method returns what production reads
 * from resp.choices[0].message.content, a JSON string, or throws as a failed
 * call would. In the miniature the answers are precomputed (./morning.ts).
 */
export interface ModelClient {
  triage(items: readonly Item[], n: number): string;
  summarise(item: Item): string;
  rank(items: readonly Item[], n: number): string;
}

export type CallState = "skipped" | "ok" | "empty" | "failed";

/** JSON in, an object out; anything else throws, as .get() on a non-dict would in Python. */
function parseObject(content: string): Record<string, unknown> {
  const data: unknown = JSON.parse(content);
  if (typeof data !== "object" || data === null || Array.isArray(data)) throw new TypeError("not a JSON object");
  return data as Record<string, unknown>;
}

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const isIndex = (i: unknown, length: number): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < length;

/** Python's round() on a float: an exact half goes to the even neighbour, so round(10.5) is 10. */
export function pyRound(x: number): number {
  if (!Number.isFinite(x)) return x;
  const floor = Math.floor(x);
  const diff = x - floor;
  if (diff !== 0.5) return diff > 0.5 ? floor + 1 : floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

// ---------------------------------------------------------------- triage

/** main.py, triage: the catalogue the call reads, one line per story, headline and 200 characters of excerpt. */
export function triageCatalogue(items: readonly Item[]): string[] {
  return items.map((it, idx) => `[${idx}] (${it.source}) ${it.title} -- ${it.excerpt.slice(0, 200)}`);
}

export interface TriageResult {
  /** what production returns */
  readonly candidates: Item[];
  readonly n: number;
  readonly call: CallState;
  /** the ids the call returned, most promising first */
  readonly keep: readonly number[];
}

/**
 * main.py, triage. Cut the day's catalogue down before scraping or
 * summarising anything. With nothing to cut there is no call. On any failure
 * it returns everything: more expensive, but it never silently drops the
 * day's news because one call went wrong.
 */
export function triage(client: ModelClient, items: Item[], n: number): TriageResult {
  if (items.length <= n) return { candidates: items, n, call: "skipped", keep: [] };
  try {
    const keep = asList(parseObject(client.triage(items, n))["keep"]).filter((i) => isIndex(i, items.length));
    const chosen = keep.flatMap((i) => items[i] ?? []);
    if (chosen.length) return { candidates: chosen.slice(0, n), n, call: "ok", keep };
    return { candidates: items, n, call: "empty", keep }; // nothing usable; keeping all
  } catch {
    return { candidates: items, n, call: "failed", keep: [] }; // keeping all
  }
}

// ---------------------------------------------------------------- scrape

/** What fetching an article page gives back: the HTTP status, and the extracted text's length. */
export interface Page {
  readonly status: number;
  readonly text: number;
}

export type ScrapeOutcome = "in the feed" | "not scrapable" | "scraped" | "refused" | "no longer than the excerpt";

/** Trace: one candidate's body, for the panels. */
export interface ScrapeTrace {
  readonly item: Item;
  readonly outcome: ScrapeOutcome;
  readonly page: Page | null;
}

/** main.py, scrape_one: only a 200 with more text than the excerpt replaces it. */
function scrapeOne(page: Page | undefined, item: Item): ScrapeTrace {
  if (!page || page.status !== 200) return { item, outcome: "refused", page: page ?? null };
  if (page.text > item.excerpt.length) {
    item.body = page.text;
    return { item, outcome: "scraped", page };
  }
  return { item, outcome: "no longer than the excerpt", page };
}

/**
 * main.py, scrape_bodies. Only sources verified as unpaywalled are fetched,
 * and only for stories without a body yet. Production fetches four at a time
 * with a second's pause; here every page is already in hand. The trace covers
 * every candidate, but only the targets are fetched.
 */
export function scrapeBodies(items: readonly Item[], fetchPage: (item: Item) => Page | undefined): ScrapeTrace[] {
  return items.map((item): ScrapeTrace => {
    if (item.body) return { item, outcome: "in the feed", page: null };
    if (!item.scrapable) return { item, outcome: "not scrapable", page: null };
    return scrapeOne(fetchPage(item), item);
  });
}

// ---------------------------------------------------------------- summarise

/** The summary prompt's rule for the policy flag, word for word. */
export const POLICY_RULE =
  'Set "policy" to true only if the article reports a government decision that changes the rules or the money for ' +
  "Australian agriculture: a law or regulation made or changed, a funding program, a trade deal, tariff or " +
  "market-access ruling, a biosecurity or export rule, a water or land-use decision. Federal, state, or a foreign " +
  "government's where it directly hits Australian exports. Lobbying, commentary, calls for action, court cases and " +
  "company news are false.";

const words = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** Python's re.split(r"(?<=[.!?])\s+", text), without a lookbehind. */
const sentences = (text: string): string[] => text.replace(/([.!?])\s+/g, "$1\u0000").split("\u0000");

/**
 * main.py, shorten: hold a summary to about `limit` words. Whole sentences
 * are kept where they fit, so a cut lands on a full stop rather than
 * mid-clause. Three words over is let through: a 32-word summary reads better
 * whole than clipped.
 */
export function shorten(text: string, limit = SUMMARY_WORDS): string {
  const all = words(text);
  if (all.length <= limit + 3) return text.trim();
  const kept: string[] = [];
  let count = 0;
  for (const sentence of sentences(text.trim())) {
    const n = words(sentence).length;
    if (count + n > limit + 3) break;
    kept.push(sentence);
    count += n;
  }
  if (count >= Math.floor(limit / 2)) return kept.join(" ");
  // Python's rstrip(",;:-" plus the en and em dash, written here as \u2013 and \u2014)
  return all.slice(0, limit).join(" ").replace(/[,;:\-\u2013\u2014]+$/, "") + "…";
}

/** Trace: one summarise step, for the panels. */
export interface SummaryTrace {
  readonly item: Item;
  /** false when the text was too short to spend a call on */
  readonly called: boolean;
  readonly failed: boolean;
  /** the model's summary before shorten() */
  readonly raw: string | null;
}

/** main.py, summarise_one. */
export function summariseOne(client: ModelClient, item: Item): SummaryTrace {
  if (textForModel(item) < 120) {
    // nothing worth spending a call on
    item.summary = shorten(item.excerpt);
    return { item, called: false, failed: false, raw: null };
  }
  try {
    const data = parseObject(client.summarise(item));
    const text = data["summary"] || item.excerpt;
    if (typeof text !== "string") throw new TypeError("summary is not text");
    item.summary = shorten(text.trim());
    item.tags = asList(data["tags"]).map((t) => String(t).toLowerCase()).slice(0, 3);
    item.policy = String(data["policy"]).toLowerCase() === "true";
    return { item, called: true, failed: false, raw: text.trim() };
  } catch {
    item.summary = shorten(item.excerpt);
    return { item, called: true, failed: true, raw: null };
  }
}

/** main.py, summarise: one call per candidate (six at a time in production). */
export function summarise(client: ModelClient, items: readonly Item[]): SummaryTrace[] {
  return items.map((item) => summariseOne(client, item));
}

// ---------------------------------------------------------------- rank

/** main.py, rank: the catalogue the call reads. [policy] marks what the summariser flagged. */
export function rankCatalogue(items: readonly Item[]): string[] {
  return items.map(
    (it, idx) => `[${idx}] (${it.source})${it.policy ? " [policy]" : ""} ${it.title} -- ${it.summary.slice(0, 200)}`
  );
}

export interface RankPick {
  readonly id: number;
  readonly duplicates: readonly number[];
}

export interface RankResult {
  /** what production returns */
  readonly chosen: Item[];
  readonly n: number;
  readonly call: CallState;
  /** the picks the loop took, as parsed */
  readonly picks: readonly RankPick[];
  /** ids set aside as another pick's duplicate */
  readonly dropped: ReadonlySet<number>;
}

/**
 * main.py, rank. The model picks the n most significant, Australian stories
 * first, and lists same-event stories as duplicates of the best one, which are
 * then skipped. With nothing to cut there is no call; if the call fails the
 * first n go out in the order they came in. Production's log calls that feed
 * order, though after a triage answer it is triage's order.
 */
export function rank(client: ModelClient, items: Item[], n: number): RankResult {
  if (items.length <= n) return { chosen: items, n, call: "skipped", picks: [], dropped: new Set() };
  const dropped = new Set<number>();
  const picks: RankPick[] = [];
  try {
    const chosen: Item[] = [];
    for (const p of asList(parseObject(client.rank(items, n))["picks"])) {
      if (typeof p !== "object" || p === null) throw new TypeError("a pick is not an object");
      const { id, duplicates } = p as Record<string, unknown>;
      if (isIndex(id, items.length) && !dropped.has(id)) {
        const dupes = asList(duplicates).filter((d): d is number => Number.isInteger(d));
        chosen.push(items[id] as Item);
        dupes.forEach((d) => dropped.add(d));
        picks.push({ id, duplicates: dupes });
      }
    }
    if (chosen.length) return { chosen: chosen.slice(0, n), n, call: "ok", picks, dropped };
  } catch {
    return { chosen: items.slice(0, n), n, call: "failed", picks: [], dropped: new Set() };
  }
  return { chosen: items.slice(0, n), n, call: "empty", picks, dropped };
}

// ---------------------------------------------------------------- markets.py

/** Each chart covers the two weeks to its board's latest price. */
export const TREND_SPAN_DAYS = 14;

/** An ISO date and a price, oldest first. */
export type Point = readonly [date: string, value: number];
export type Tier = "High" | "Mid" | "Low" | "";

/** markets.py, Quote. A graded board's quotes carry High, Mid or Low. */
export class Quote {
  readonly name: string;
  history: Point[];
  readonly tier: Tier;
  readonly note: string;

  constructor(name: string, history: Point[], tier: Tier = "", note = "") {
    this.name = name;
    this.history = history;
    this.tier = tier;
    this.note = note;
  }

  private get latest(): Point {
    const p = this.history[this.history.length - 1];
    if (!p) throw new RangeError(`${this.name} has no prices`);
    return p;
  }

  get last(): number {
    return this.latest[1];
  }

  /** Quote.change: the latest price minus the one before it. */
  get change(): number | null {
    const n = this.history.length;
    const a = this.history[n - 2];
    const b = this.history[n - 1];
    return a && b ? b[1] - a[1] : null;
  }

  get asOf(): string {
    return this.latest[0];
  }

  /** Quote.trend: the prices in the two weeks to the latest one. */
  get trend(): number[] {
    const start = addDays(this.asOf, -TREND_SPAN_DAYS);
    return this.history.filter(([d]) => d >= start).map(([, v]) => v);
  }
}

interface BoardOptions {
  unit?: string;
  source?: string;
  decimals?: number;
  quotes?: Quote[];
  credit?: string;
  period?: string;
  combined?: boolean;
  error?: string;
}

/** markets.py, Board: one source, one unit and one as-of date. */
export class Board {
  readonly name: string;
  readonly unit: string;
  readonly source: string;
  readonly decimals: number;
  quotes: Quote[];
  /** attribution printed under the panel */
  readonly credit: string;
  /** shown instead of the date when prices are posted, say, monthly */
  readonly period: string;
  /** one chart with every quote on it, instead of one per row */
  readonly combined: boolean;
  /** set when the source failed; the board renders as unavailable */
  readonly error: string;

  constructor(name: string, o: BoardOptions = {}) {
    this.name = name;
    this.unit = o.unit ?? "";
    this.source = o.source ?? "";
    this.decimals = o.decimals ?? 1;
    this.quotes = o.quotes ?? [];
    this.credit = o.credit ?? "";
    this.period = o.period ?? "";
    this.combined = o.combined ?? false;
    this.error = o.error ?? "";
  }

  get asOf(): string | null {
    return this.quotes.reduce<string | null>((max, q) => (max === null || q.asOf > max ? q.asOf : max), null);
  }

  /** Board.days: every day one of the quotes priced, in the two weeks to the board's latest price. */
  get days(): string[] {
    const asOf = this.asOf;
    if (asOf === null) return [];
    const start = addDays(asOf, -TREND_SPAN_DAYS);
    return [...new Set(this.quotes.flatMap((q) => q.history.map(([d]) => d)).filter((d) => d >= start))].sort();
  }
}

/** One row of a cattle indicator's source: calendar days, with each sale's head count. */
export interface IndicatorRow {
  readonly date: string;
  readonly value: number;
  readonly headCount: number;
}

/** What each price source hands over this morning (invented, in ./data.ts). */
export interface MarketSources {
  readonly cattle: readonly { readonly name: string; readonly tier: Tier; readonly rows: readonly IndicatorRow[] }[];
  /** a daily report: its date, that day's price and the previous trading day's */
  readonly cotton: { readonly date: string; readonly today: number; readonly previous: number };
  readonly diesel: readonly Point[];
  readonly audusd: readonly Point[];
}

/**
 * markets.py, the cattle indicator reader. Production names it after its
 * real source, so here it takes the name of what it does. The source carries
 * the last sale forward over weekends and non-sale days. Keep the first day
 * of each run, so the date shown is the sale date and the change compares two
 * real sales rather than Friday with Thursday. A run is a repeat of both the
 * value and the head count.
 */
export function saleDays(rows: readonly IndicatorRow[]): Point[] {
  if (!rows.length) throw new Error("no rows for the indicator");
  const points: Point[] = [];
  let seen: string | null = null;
  for (const row of rows) {
    const key = `${row.value}|${row.headCount}`;
    if (key !== seen) {
      points.push([row.date, row.value]);
      seen = key;
    }
  }
  return points;
}

/** markets.py, cattle: three graded indicators that share a unit, drawn on one chart. */
export function cattle(src: MarketSources["cattle"]): Board {
  return new Board("Cattle", {
    unit: "c/kg lwt",
    source: "Saleyard Index Service",
    decimals: 1,
    combined: true,
    quotes: src.map((ind) => new Quote(ind.name, saleDays(ind.rows), ind.tier)),
    credit: "Cattle: Saleyard Index Service national indicators.",
  });
}

/** markets.py, _prior_weekday. */
export function priorWeekday(iso: string): string {
  let d = addDays(iso, -1);
  while (weekdayIndex(d) === 0 || weekdayIndex(d) === 6) d = addDays(d, -1);
  return d;
}

/**
 * markets.py, cotton. The daily report gives a price and the previous day's
 * beside it, and no history; anything older comes from history.py's store.
 */
export function cotton(report: MarketSources["cotton"]): Board {
  const prior = priorWeekday(report.date);
  return new Board("Cotton", {
    unit: "A$/bale",
    source: "Lint Exchange",
    decimals: 0,
    quotes: [new Quote("Base grade spot", [[prior, report.previous], [report.date, report.today]])],
    credit: "Cotton: Lint Exchange daily spot report, extended from the digest's stored history.",
  });
}

/** markets.py, fuel: the terminal gate price, a plain average of the terminals. */
export function fuel(points: readonly Point[]): Board {
  return new Board("Fuel", {
    unit: "c/L inc GST, terminal gate",
    source: "Terminal Price Survey",
    decimals: 1,
    quotes: [new Quote("Diesel", [...points], "", "Average of five terminals")],
    credit: "Fuel: Terminal Price Survey, average of five terminals.",
  });
}

/** markets.py, _recent: a long series cut to three weeks back from its latest point. */
export function recent(points: readonly Point[]): Point[] {
  const last = points[points.length - 1];
  if (!last) return [];
  const start = addDays(last[0], -(TREND_SPAN_DAYS + 7));
  return points.filter((p) => p[0] >= start);
}

/** markets.py, dollar. */
export function dollar(points: readonly Point[]): Board {
  return new Board("Australian dollar", {
    unit: "US$ per A$1",
    source: "Central bank, 4pm",
    decimals: 4,
    quotes: [new Quote("AUD/USD", recent(points))],
    credit: "AUD/USD: central bank 4pm rate.",
  });
}

/** markets.py, fetch_all: every board, in display order. Never throws: a dead source becomes an unavailable board. */
export function fetchAll(src: MarketSources): Board[] {
  const boards: [string, () => Board][] = [
    ["Cattle", () => cattle(src.cattle)],
    ["Cotton", () => cotton(src.cotton)],
    ["Fuel", () => fuel(src.diesel)],
    ["Australian dollar", () => dollar(src.audusd)],
  ];
  return boards.map(([name, read]) => {
    try {
      const board = read();
      board.quotes = board.quotes.filter((q) => q.history.length);
      if (!board.quotes.length) throw new Error("no prices");
      return board;
    } catch (err) {
      return new Board(name, { error: String(err) });
    }
  });
}

// ---------------------------------------------------------------- history.py

/** One row of the price file that history.py keeps on a git branch of its own. */
export interface StoredRow {
  readonly date: string;
  readonly board: string;
  readonly quote: string;
  readonly value: number;
}

const KEEP_DAYS = 400;
const seriesKey = (board: string, quote: string): string => `${board}|${quote}`;

/** history.py, load: every stored series, oldest first. */
function load(rows: readonly StoredRow[]): Map<string, Point[]> {
  const series = new Map<string, Point[]>();
  const sorted = [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const r of sorted) {
    const k = seriesKey(r.board, r.quote);
    series.set(k, [...(series.get(k) ?? []), [r.date, r.value]]);
  }
  return series;
}

/**
 * history.py, merge: extend each quote back with the stored days before its
 * own first day. Stored days only ever extend a series backwards, so a
 * source's fresh numbers always win.
 */
function merge(boards: readonly Board[], stored: ReadonlyMap<string, readonly Point[]>): void {
  for (const board of boards) {
    for (const q of board.quotes) {
      const first = q.history[0];
      if (first) {
        const older = (stored.get(seriesKey(board.name, q.name)) ?? []).filter((p) => p[0] < first[0]);
        q.history = [...older, ...q.history];
      }
    }
  }
}

export interface SaveResult {
  readonly rows: readonly StoredRow[];
  readonly added: readonly StoredRow[];
  readonly revised: readonly { readonly row: StoredRow; readonly was: number }[];
}

/**
 * history.py, save, without the git plumbing (hash-object, mktree,
 * commit-tree, push): the rows the price file would hold after the send. Every
 * price the boards hold is written over what was stored, and 400 days are kept.
 */
function save(boards: readonly Board[], stored: readonly StoredRow[], today: string): SaveResult {
  const rowKey = (r: { date: string; board: string; quote: string }) => `${r.date}|${r.board}|${r.quote}`;
  const rows = new Map(stored.map((r) => [rowKey(r), r]));
  const added: StoredRow[] = [];
  const revised: { row: StoredRow; was: number }[] = [];
  for (const board of boards) {
    for (const q of board.quotes) {
      for (const [date, value] of q.history) {
        const row = { date, board: board.name, quote: q.name, value: Number(value.toFixed(4)) };
        const before = rows.get(rowKey(row));
        if (!before) added.push(row);
        else if (before.value !== row.value) revised.push({ row, was: before.value });
        rows.set(rowKey(row), row);
      }
    }
  }
  const cutoff = addDays(today, -KEEP_DAYS);
  const kept = [...rows.entries()]
    .filter(([, r]) => r.date >= cutoff)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)) // written sorted by date, board and quote
    .map(([, r]) => r);
  return { rows: kept, added, revised };
}

/** history.py, as production calls it: history.load(), history.merge(), history.save(). */
export const history = { load, merge, save };

// ---------------------------------------------------------------- template.py

export const BRAND = "The Morning Muster";
/** The masthead breaks the wordmark over two lines. */
export const WORDMARK = ["The Morning", "Muster"] as const;
export const TAGLINE = "Australian farm news, sorted before breakfast.";
export const SENDER = "digest@morningmuster.example";
export const MODEL_NAME = "an OpenAI model";

const DOT = " · ";
/** What every chart covers, from markets.TREND_SPAN: "2-week trend". */
export const TREND = `${Math.floor(TREND_SPAN_DAYS / 7)}-week trend`;
const SPARK_H = 20; // mini-chart height in px, one line of market text

/** template.py, _num: thousands separators and a fixed number of decimals. */
export function num(value: number, decimals: number): string {
  const [whole = "0", frac] = Math.abs(value).toFixed(decimals).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${value < 0 ? "-" : ""}${grouped}${frac === undefined ? "" : `.${frac}`}`;
}

/** template.py, domain_of: where a link goes, so the reader knows before clicking. */
export function domainOf(url: string): string {
  return /^https?:\/\/(?:www\.)?([^/]+)/.exec(url)?.[1] ?? "the source";
}

/** template.py, _source_line: the source, then the tags. */
export function sourceLine(item: Item): string {
  return item.tags.length ? `${item.source}${DOT}${item.tags.join(", ")}` : item.source;
}

/**
 * main.py, subject_for. Production separates the name and the date with a
 * dash; the site's copy rules swap in a middle dot.
 */
export function subjectFor(items: readonly Item[], now: number): string {
  const stamp = shortStamp(now);
  return items.length ? `Morning Muster${DOT}${stamp}` : `Morning Muster${DOT}${stamp} (quiet day)`;
}

/**
 * template.py, preheader_for: the grey line the inbox shows after the
 * subject. Leading with the top headline makes the preview worth reading.
 * Production joins the headline and the rest with a dash; here, a comma.
 */
export function preheaderFor(items: readonly Item[], stamp: string): string {
  const lead = items[0];
  if (!lead) return `Nothing new in the last ${WINDOW_HOURS} hours. A quiet day, not a failure.`;
  const rest = items.length - 1;
  return lead.title + (rest ? `, and ${rest} more from ${stamp}.` : `, ${stamp}.`);
}

export type ChangeCell = { readonly kind: "none" } | { readonly kind: "unch" } | { readonly kind: "up" | "down"; readonly shown: string };

/** template.py, _change: an up arrow, a down arrow, or UNCH when the move rounds to nothing. */
export function changeCell(q: Quote, decimals: number): ChangeCell {
  const c = q.change;
  if (c === null) return { kind: "none" };
  const shown = num(Math.abs(c), decimals);
  if (!Number(shown.replace(/,/g, ""))) return { kind: "unch" };
  return { kind: c > 0 ? "up" : "down", shown };
}

export interface Spark {
  /** bar heights in px; the last bar is today's */
  readonly heights: readonly number[];
  readonly bar: number;
  readonly gap: number;
}

/**
 * template.py, _spark: a mini bar chart. Bars scale between the window's own
 * low and high, which is what makes a 2% move visible at 20px; the numbers
 * beside it carry the magnitude. Two bars say no more than the change column
 * does, so a source with only today and yesterday gets no chart at all.
 */
export function spark(values: readonly number[]): Spark | null {
  if (values.length < 3) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  // A fortnight of weekdays is at most 11 bars: 3px wide, 2px apart. More need thinner ones.
  const [bar, gap] = values.length <= 11 ? [3, 2] : [2, 1];
  const heights = values.map((v) => (hi === lo ? Math.floor(SPARK_H / 2) : pyRound(3 + ((v - lo) / (hi - lo)) * (SPARK_H - 3))));
  return { heights, bar, gap };
}

const SPARK_CHARS = "▁▂▃▄▅▆▇█";

/** template.py, _text_spark: the same idea in eight block characters, for the plain-text part. */
export function textSpark(values: readonly number[]): string {
  if (values.length < 3) return "";
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const top = SPARK_CHARS.length - 1;
  return values.map((v) => SPARK_CHARS[hi === lo ? Math.floor(top / 2) : pyRound(((v - lo) / (hi - lo)) * top)]).join("");
}

export interface QuoteRow {
  readonly quote: Quote;
  readonly last: string;
  readonly change: ChangeCell;
  readonly spark: Spark | null;
  readonly sparkLabel: string;
  /** the grade for the right-hand column; on a charted board it sits behind a swatch of its line's colour */
  readonly tag: { readonly tier: Tier; readonly swatch: boolean } | null;
  /** a row with both a mini chart and a grade keeps the grade as grey text by its name */
  readonly byName: Tier;
}

export interface BoardView {
  readonly board: Board;
  readonly meta: string;
  readonly rows: readonly QuoteRow[];
  /** a combined board's one chart: alt text, and the first and last day printed beneath it */
  readonly chart: { readonly alt: string; readonly first: string; readonly last: string } | null;
}

/**
 * template.py, _board_rows: one commodity, a header naming unit, source and
 * date, then its quotes. Every row has the same four columns: name, price,
 * change, and a right-hand column for the row's mini chart or its grade.
 * The miniature always has a combined board's chart; production falls back to
 * a mini chart per row when the chart image failed.
 */
export function boardRows(board: Board): BoardView {
  if (board.error) return { board, meta: "Unavailable today", rows: [], chart: null };
  const d = board.decimals;
  const charted = board.combined;
  const meta = [board.unit, board.source, board.period || day(board.asOf)].filter(Boolean).join(DOT);
  const rows = board.quotes.map((q): QuoteRow => {
    const trend = q.trend;
    const label = `${TREND}, ${num(trend[0] ?? q.last, d)} to ${num(trend[trend.length - 1] ?? q.last, d)}`;
    const mini = charted ? null : spark(trend);
    const tag = charted || q.tier ? { tier: q.tier, swatch: charted } : null;
    return { quote: q, last: num(q.last, d), change: changeCell(q, d), spark: mini, sparkLabel: label, tag, byName: mini && q.tier ? q.tier : "" };
  });
  let chart: BoardView["chart"] = null;
  if (charted) {
    const days = board.days;
    const first = day(days[0] ?? null);
    const last = day(days[days.length - 1] ?? null);
    // template.py, _chart_rows: the image is text-free, so its alt text carries the numbers
    const alt = `${board.name}, ${first} to ${last}: ` + board.quotes.map((q) => `${q.name} ${num(q.trend[0] ?? q.last, d)} to ${num(q.last, d)}`).join("; ");
    chart = { alt, first, last };
  }
  return { board, meta, rows, chart };
}

export type Section =
  | { readonly kind: "lead"; readonly eyebrow: string; readonly item: Item }
  | { readonly kind: "markets"; readonly eyebrow: string; readonly boards: readonly BoardView[]; readonly credits: string }
  | { readonly kind: "rail"; readonly eyebrow: string; readonly policy: boolean; readonly stories: readonly { readonly number: string; readonly item: Item }[] }
  | { readonly kind: "policy-quiet"; readonly eyebrow: string; readonly text: string }
  | { readonly kind: "quiet"; readonly title: string; readonly text: string };

export interface Email {
  readonly preheader: string;
  readonly stamp: string;
  readonly weekday: string;
  readonly sections: readonly Section[];
  readonly stats: string;
}

/** template.py, _markets_panel. */
function marketsPanel(boards: readonly Board[]): Section[] {
  if (!boards.length) return [];
  const credits = boards.filter((b) => b.credit && !b.error).map((b) => b.credit).join(" ");
  return [{ kind: "markets", eyebrow: `Markets${DOT}day change${DOT}${TREND}`, boards: boards.map(boardRows), credits }];
}

/** template.py, _rail: a labelled run of numbered stories, numbered on from `start`. */
function rail(eyebrow: string, items: readonly Item[], start: number, policy: boolean): Section {
  return { kind: "rail", eyebrow, policy, stories: items.map((item, i) => ({ number: String(start + i).padStart(2, "0"), item })) };
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/**
 * template.py, render. The lead story, then the Markets table, then the
 * Policy rail (or a line saying there was none), then Also today, numbered
 * on from the policy stories. A quiet day still sends, and says so. The
 * markup is React's (./EmailPreview.tsx); the sections and their order are
 * decided here.
 */
export function render(items: readonly Item[], generated: number, markets: readonly Board[]): Email {
  const stamp = longStamp(generated);
  const sections: Section[] = [];
  const lead = items[0];
  if (lead) {
    const rest = items.slice(1);
    const policy = rest.filter((it) => it.policy);
    const others = rest.filter((it) => !it.policy);
    sections.push({ kind: "lead", eyebrow: lead.policy ? `Lead story${DOT}Policy` : "Lead story", item: lead });
    sections.push(...marketsPanel(markets));
    if (policy.length) sections.push(rail(`Policy${DOT}${plural(policy.length, "announcement", "announcements")}`, policy, 2, true));
    // template.py, _policy_quiet: the Policy slot on a day without one, so its absence reads as news
    else if (!lead.policy) sections.push({ kind: "policy-quiet", eyebrow: "Policy", text: `No major policy announcements in the last ${WINDOW_HOURS} hours.` });
    if (others.length) sections.push(rail(`Also today${DOT}${plural(others.length, "story", "stories")}`, others, 2 + policy.length, false));
  } else {
    // The digest is its own heartbeat: a quiet day still sends, and says so.
    sections.push({
      kind: "quiet",
      title: "A quiet day.",
      text: `Nothing new in the last ${WINDOW_HOURS} hours. The job ran fine. This is a quiet day, not a failure.`,
    });
    sections.push(...marketsPanel(markets));
  }
  const stats = `${plural(items.length, "story", "stories")}${DOT}last ${WINDOW_HOURS}h${DOT}summarised with ${MODEL_NAME}`;
  return { preheader: preheaderFor(items, stamp), stamp, weekday: weekdayOf(generated), sections, stats };
}

const RULE = "-".repeat(52);

/** template.py, _text_markets. */
function textMarkets(boards: readonly Board[]): string[] {
  if (!boards.length) return [];
  const lines = [`MARKETS${DOT}day change, ${TREND}`, ""];
  for (const b of boards) {
    if (b.error) {
      lines.push(`${b.name.toUpperCase()}  unavailable today`, "");
      continue;
    }
    lines.push(`${b.name.toUpperCase()}  ` + [b.unit, b.source, b.period || day(b.asOf)].filter(Boolean).join(" | "));
    for (const q of b.quotes) {
      const c = q.change;
      let chg = c === null ? "" : `${c < 0 ? "-" : "+"}${num(Math.abs(c), b.decimals)}`;
      if (chg && !Number(chg.replace(/,/g, ""))) chg = "unch";
      lines.push(`  ${q.name.padEnd(16)} ${q.tier.padEnd(5)} ${num(q.last, b.decimals).padStart(9)} ${chg.padStart(9)}  ${textSpark(q.trend)}`);
      if (q.note) lines.push(`  ${q.note}`);
    }
    lines.push("");
  }
  lines.push(boards.filter((b) => b.credit && !b.error).map((b) => b.credit).join(" "), "", RULE, "");
  return lines;
}

/** template.py, _text_story. */
function textStory(n: number, it: Item): string[] {
  return [`${n}. ${it.title}`, `   ${it.source}` + (it.tags.length ? ` | ${it.tags.join(", ")}` : ""), "", `   ${it.summary}`, "", `   ${it.link}`, "", RULE, ""];
}

/**
 * template.py, render_text: the text/plain part Resend sends beside the
 * HTML, in the same order. Production marks a few joins with a double hyphen;
 * the site's copy rules swap in a middle dot or a full stop.
 */
export function renderText(items: readonly Item[], generated: number, markets: readonly Board[]): string {
  const lines = [BRAND.toUpperCase(), `${weekdayOf(generated)} ${longStamp(generated)}`, "=".repeat(52), ""];
  const lead = items[0];
  if (!lead) {
    lines.push(`Nothing new in the last ${WINDOW_HOURS} hours. The job ran fine.`, "This is a quiet day, not a failure.", "");
    lines.push(...textMarkets(markets));
  } else {
    const rest = items.slice(1);
    const policy = rest.filter((it) => it.policy);
    const others = rest.filter((it) => !it.policy);
    lines.push(lead.policy ? `LEAD STORY${DOT}POLICY` : "LEAD STORY"); // mirrors the ink panel in the HTML part
    lines.push(...textStory(1, lead));
    lines.push(...textMarkets(markets));
    if (policy.length) lines.push("POLICY", "");
    else if (!lead.policy) lines.push("POLICY", "", `No major policy announcements in the last ${WINDOW_HOURS} hours.`, "", RULE, "");
    policy.forEach((it, i) => lines.push(...textStory(2 + i, it)));
    if (others.length) lines.push("ALSO TODAY", "");
    others.forEach((it, i) => lines.push(...textStory(2 + policy.length + i, it)));
  }
  lines.push(
    `${plural(items.length, "story", "stories")} | last ${WINDOW_HOURS}h | summarised with ${MODEL_NAME}`,
    "",
    `${TAGLINE} Sent from ${SENDER}.`,
    `Reply to change the feeds, or email ${SENDER} to unsubscribe.`
  );
  return lines.join("\n");
}

// ---------------------------------------------------------------- build

export interface BuildInput {
  /** the run's instant; production uses the clock */
  readonly now: number;
  readonly feeds: readonly FeedSource[];
  readonly fetchPage: (item: Item) => Page | undefined;
  readonly client: ModelClient;
  readonly markets: MarketSources;
  /** the price file as its branch holds it */
  readonly stored: readonly StoredRow[];
  readonly maxItems: number;
  readonly triageFactor: number;
}

/** Trace: one quote's history before and after history.merge, for the Markets panel. */
export interface HistoryTrace {
  readonly board: string;
  readonly quote: string;
  readonly source: readonly Point[];
  readonly stored: readonly Point[];
  readonly merged: readonly Point[];
}

/** main.py, Digest: everything one run produces, plus the traces the panels read. */
export interface Digest {
  readonly now: number;
  readonly cutoff: number;
  readonly fetched: FetchResult;
  /** null on a quiet day: build() returns before any model call */
  readonly triage: TriageResult | null;
  readonly scrape: readonly ScrapeTrace[];
  readonly summaries: readonly SummaryTrace[];
  readonly rank: RankResult | null;
  /** the stories the email carries, in order */
  readonly items: readonly Item[];
  readonly markets: readonly Board[];
  readonly histories: readonly HistoryTrace[];
  readonly subject: string;
  readonly email: Email;
  readonly text: string;
}

/**
 * main.py, build: run the whole pipeline. Prices first, since they don't
 * depend on the news and a quiet day still shows them; then the feeds; then,
 * only if anything is in the window, triage before anything that costs money
 * per story.
 */
export function build(input: BuildInput): Digest {
  const { now } = input;
  const cutoff = now - WINDOW_HOURS * HOUR_MS;

  const markets = fetchAll(input.markets);
  const before = markets.flatMap((b) => b.quotes.map((q) => ({ board: b.name, quote: q.name, source: q.history.slice() })));
  const stored = history.load(input.stored);
  history.merge(markets, stored);
  const histories = before.map((h): HistoryTrace => {
    const q = markets.find((b) => b.name === h.board)?.quotes.find((x) => x.name === h.quote);
    return { ...h, stored: stored.get(seriesKey(h.board, h.quote)) ?? [], merged: q ? q.history.slice() : [] };
  });

  const fetched = fetchFeeds(input.feeds, cutoff);

  const digest = (items: Item[], steps: Pick<Digest, "triage" | "scrape" | "summaries" | "rank">): Digest => ({
    now,
    cutoff,
    fetched,
    ...steps,
    items,
    markets,
    histories,
    subject: subjectFor(items, now),
    email: render(items, now, markets),
    text: renderText(items, now, markets),
  });

  // No items in the window: a quiet day, sent before a model client is even made.
  if (!fetched.items.length) return digest([], { triage: null, scrape: [], summaries: [], rank: null });

  // Triage first: everything below this line costs money per story.
  const triaged = triage(input.client, fetched.items, pyRound(input.maxItems * input.triageFactor));
  const scrape = scrapeBodies(triaged.candidates, input.fetchPage);
  const summaries = summarise(input.client, triaged.candidates);
  const ranked = rank(input.client, triaged.candidates, input.maxItems);
  return digest(ranked.chosen, { triage: triaged, scrape, summaries, rank: ranked });
}
