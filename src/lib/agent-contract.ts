/**
 * The contract between the pages and the agent Worker (worker/). Both sides import this
 * file, so a change here is a change to both.
 *
 * The model never writes the evidence. It picks ledger entries and quotes passages from
 * them; the page checks each quote is really in the entry and renders the entry's own
 * sentences with the quote highlighted. Only the short fields below are model-written,
 * and each is length-capped.
 */

export const ASK_ENDPOINT = "/api/ask";
export const HEALTH_ENDPOINT = "/api/health";

export const LIMITS = {
  /** "Who's reading?" on the home page; long enough for a pasted job ad */
  briefChars: 6000,
  /** a question on a project page */
  questionChars: 600,
  maxEvidence: 4,
  maxQuotes: 3,
  quoteMin: 8,
  quoteMax: 180,
  readerChars: 120,
  headlineChars: 240,
  answerChars: 600,
  followupChars: 110,
  maxFollowups: 3,
  maxRelated: 3,
  /** one argument of a tool call */
  argChars: 120,
  /** a Turnstile token: the widget's documented maximum */
  tokenChars: 2048,
} as const;

export type AskRequest =
  /** Home: the visitor says who is reading; the agent writes a brief for them. */
  | { kind: "brief"; text: string; token?: string }
  /** Project page: a question about one entry. On a page with a live miniature the agent may also act. */
  | { kind: "project"; projectId: string; text: string; token?: string };

export interface Evidence {
  /** a ledger id */
  id: string;
  /** passages copied from that entry's summary, detail or note */
  quotes: string[];
}

export interface BriefAnswer {
  kind: "brief";
  /** false when the visitor's text is not about hiring, my work or my skills */
  onTopic: boolean;
  /** who the brief is for, restated in a few words ("someone hiring an AI engineer for a finance team") */
  reader: string;
  /** one or two sentences in the first person */
  headline: string;
  evidence: Evidence[];
  followups: string[];
}

/** One call the agent wants made on a page's miniature. The page validates it before anything changes. */
export interface ToolCall {
  tool: string;
  args: Record<string, string>;
}

export interface ProjectAnswer {
  kind: "project";
  onTopic: boolean;
  /** grounded only in this entry */
  answer: string;
  quotes: string[];
  /** other ledger ids worth opening */
  related: string[];
  /** only on a project whose miniature exposes tools, and only when the visitor asked for an action */
  call?: ToolCall;
}

export type Answer = BriefAnswer | ProjectAnswer;

/** Why the model was not used. Listed as values, not only as a type, so /openapi.json can name them. */
export const OFFLINE_REASONS = ["no_key", "no_challenge", "budget_spent", "upstream_failed"] as const;
export type OfflineReason = (typeof OFFLINE_REASONS)[number];

export interface AskMeta {
  /**
   * "offline": the answer is the keyword matcher's (or a hand-written starter), not a model's.
   * Usually no model was called. With reason "upstream_failed" one was, its answer was unusable,
   * and whatever the provider billed for it is in usedToday but not in tokens.
   */
  mode: "model" | "offline";
  /** why the model was not used, when it was not */
  reason?: OfflineReason;
  model: string | null;
  /** tokens this answer cost */
  tokens: number;
  /** tokens spent since 00:00 UTC, and the daily ceiling (DAILY_TOKEN_BUDGET) */
  usedToday: number;
  budget: number;
  /** ISO time of the next reset (00:00 UTC) */
  resetsAt: string;
}

export const ASK_ERRORS = ["bad_request", "rate_limited", "challenge_failed", "upstream_error"] as const;
export type AskError = (typeof ASK_ERRORS)[number];

export type AskResponse =
  | { ok: true; answer: Answer; meta: AskMeta }
  | { ok: false; error: AskError; message: string };
