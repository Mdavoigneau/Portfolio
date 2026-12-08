/**
 * The miniature's morning, run: the invented feeds and prices in ./data.ts,
 * through production's pipeline in ./logic.ts.
 *
 * Nothing here calls a model. precomputedClient stands where production
 * creates its OpenAI client and answers each call with the JSON written for
 * this morning, or throws when a switch says the call fails. Everything after
 * the answer (parsing it, the fallbacks, the duplicates) is production's code
 * path in ./logic.ts.
 */

import { build, history, MAX_ITEMS, TRIAGE_FACTOR } from "./logic";
import type { CallState, Digest, Item, ModelClient, SaveResult } from "./logic";
import {
  ANSWERS,
  FEED_SOURCES,
  MARKET_SOURCES,
  NOW,
  PAGES,
  QUIET_SOURCES,
  RANK_ORDER,
  SAME_EVENT,
  STORED_ROWS,
  TODAY,
  TRIAGE_KEEP,
} from "./data";

export interface Settings {
  /** MAX_ITEMS: how many stories the email carries */
  readonly maxItems: number;
  /** TRIAGE_FACTOR: triage keeps this many times MAX_ITEMS */
  readonly triageFactor: number;
  readonly triageFails: boolean;
  readonly rankFails: boolean;
  /** swap in a morning with nothing from the last 24 hours */
  readonly quietDay: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  maxItems: MAX_ITEMS,
  triageFactor: TRIAGE_FACTOR,
  triageFails: false,
  rankFails: false,
  quietDay: false,
};

/** One real production run, as the project page reports it. The token meter uses its per-story rates. */
export const MEASURED = {
  seconds: 76.3,
  calls: 18,
  tokensIn: 22_375,
  tokensOut: 4_017,
  inWindow: 68,
  triaged: 18,
  published: 12,
  /** about what one story costs to triage: its headline and 200 characters */
  triagePerStory: 55,
  /** about what one story costs to summarise: up to 7,000 characters of article, and the answer */
  summaryPerStory: 1_270,
} as const;

const rankOf = (id: string): number => {
  const i = RANK_ORDER.indexOf(id);
  return i < 0 ? RANK_ORDER.length : i;
};

/** Stands in for the OpenAI client, answering with this morning's precomputed JSON. */
export function precomputedClient({ triageFails, rankFails }: Pick<Settings, "triageFails" | "rankFails">): ModelClient {
  return {
    triage(items, n) {
      if (triageFails) throw new Error("the triage call timed out");
      const index = new Map(items.map((it, i) => [it.id, i]));
      return JSON.stringify({ keep: TRIAGE_KEEP.flatMap((id) => index.get(id) ?? []).slice(0, n) });
    },

    summarise(item) {
      const answer = ANSWERS[item.id];
      if (!answer) throw new Error(`no answer written for ${item.id}`);
      return JSON.stringify(answer);
    },

    // The best story of each event is picked; the event's other stories are listed as its duplicates.
    rank(items, n) {
      if (rankFails) throw new Error("the rank call timed out");
      const index = new Map(items.map((it, i) => [it.id, i]));
      const order = items.map((it, i) => ({ id: it.id, i })).sort((a, b) => rankOf(a.id) - rankOf(b.id));
      const listed = new Set<number>();
      const picks: { id: number; duplicates: number[] }[] = [];
      for (const { id, i } of order) {
        if (picks.length >= n) break;
        if (listed.has(i)) continue;
        const event = SAME_EVENT.find((g) => g.includes(id)) ?? [];
        const duplicates = event.filter((other) => other !== id).flatMap((other) => index.get(other) ?? []);
        [i, ...duplicates].forEach((d) => listed.add(d));
        picks.push({ id: i, duplicates });
      }
      return JSON.stringify({ picks });
    },
  };
}

export interface Cost {
  /** model calls made, failed ones included */
  readonly calls: number;
  readonly triageCalls: number;
  readonly summaryCalls: number;
  readonly rankCalls: number;
  /** Estimated from the measured per-story rates. A failed call is counted as billing nothing; rank is left out. */
  readonly triageTokens: number;
  readonly summaryTokens: number;
  readonly tokens: number;
}

const made = (call: CallState | undefined): boolean => call !== undefined && call !== "skipped";

export function costOf(d: Digest): Cost {
  const triageCalls = made(d.triage?.call) ? 1 : 0;
  const rankCalls = made(d.rank?.call) ? 1 : 0;
  const summaryCalls = d.summaries.filter((s) => s.called).length;
  const answered = d.triage?.call === "ok" || d.triage?.call === "empty";
  const triageTokens = answered ? d.fetched.items.length * MEASURED.triagePerStory : 0;
  const summaryTokens = d.summaries.filter((s) => s.called && !s.failed).length * MEASURED.summaryPerStory;
  return {
    calls: triageCalls + summaryCalls + rankCalls,
    triageCalls,
    summaryCalls,
    rankCalls,
    triageTokens,
    summaryTokens,
    tokens: triageTokens + summaryTokens,
  };
}

export interface Morning {
  readonly settings: Settings;
  readonly digest: Digest;
  readonly cost: Cost;
  /** the same morning with no triage, so every story in the window is summarised */
  readonly withoutTriage: Cost;
  /** what history.save would write to its branch after an accepted send */
  readonly saved: SaveResult;
}

export function runMorning(settings: Settings): Morning {
  const input = {
    now: NOW,
    feeds: settings.quietDay ? QUIET_SOURCES : FEED_SOURCES,
    fetchPage: (item: Item) => PAGES[item.id],
    client: precomputedClient(settings),
    markets: MARKET_SOURCES,
    stored: STORED_ROWS,
    maxItems: settings.maxItems,
    triageFactor: settings.triageFactor,
  };
  const digest = build(input);
  // Production's own skip rule does the work: with no limit, triage makes no call and keeps everything.
  const withoutTriage = costOf(build({ ...input, triageFactor: Infinity }));
  return { settings, digest, cost: costOf(digest), withoutTriage, saved: history.save(digest.markets, STORED_ROWS, TODAY) };
}
