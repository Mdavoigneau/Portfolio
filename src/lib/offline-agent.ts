import { LEDGER, entryText, getProject, type DatedProject } from "./projects";
import { LIMITS, type BriefAnswer, type ProjectAnswer } from "./agent-contract";
import { briefText, presetFor, sentenceSpans } from "./brief";

/**
 * The agent with the model switched off: a keyword match over the ledger. It runs in the
 * Worker when there is no key or today's token budget is spent, and in the browser when
 * the Worker cannot be reached, so a question always gets an honest answer. It quotes the
 * ledger; it never writes prose about the work.
 */

const STOP = new Set(
  "a an and are as at be been but by can could do does for from has have how i if in into is it its me my of on or our role so that the their them they this to us was we were what when where which who why will with would you your hiring hire looking need needs want team engineer developer someone build building built work working experience".split(
    " "
  )
);

/** A word in the question also counts as these words in an entry. */
const ALSO: Record<string, string[]> = {
  ai: ["claude", "llm", "agent", "model", "rag", "ocr", "mcp", "whisper", "ollama"],
  agent: ["agents", "tool", "tools", "mcp", "loop"],
  agents: ["agent", "tool", "tools", "mcp", "loop"],
  llm: ["claude", "model", "ollama", "rag"],
  mcp: ["tools", "claude"],
  rag: ["retrieval", "embeddings", "exemplars"],
  finance: ["fund", "funds", "nav", "portfolio", "wealth", "ledger", "pricing", "smsf"],
  fintech: ["fund", "funds", "nav", "portfolio", "wealth", "ledger", "pricing", "smsf"],
  fullstack: ["next.js", "react", "typescript", "sqlite", "postgresql"],
  frontend: ["react", "next.js", "typescript"],
  backend: ["python", "flask", "node", "express", "fastapi", "sqlite", "postgresql"],
  automation: ["automation", "pipeline", "ocr", "idempotent", "sync", "pre-fills"],
  operations: ["scheduling", "planner", "back-office", "hr", "admin"],
  security: ["encrypted", "aes-256-gcm", "sso", "audit", "mfa", "passkeys", "phishing"],
  compliance: ["asic", "aml/kyc", "audit", "regulated", "append-only"],
  data: ["elasticsearch", "analytics", "dashboard", "reconciliation"],
  quant: ["momentum", "backtested", "sharpe", "regime", "signals"],
  python: ["flask", "fastapi", "pandas"],
  testing: ["tests", "playwright", "vitest", "e2e"],
};

const WORD = /[a-z0-9][a-z0-9.+#/-]*[a-z0-9+#]|[a-z0-9]/g;
const words = (text: string): string[] => text.toLowerCase().replace(/full[\s-]stack/g, "fullstack").match(WORD) ?? [];

/** Whole words only ("paris" must not match "comparison"); a longer term may match a word's stem. */
const has = (ws: readonly string[], term: string) => ws.some((w) => w === term || (term.length >= 4 && w.startsWith(term)));

function terms(text: string): string[] {
  const out = new Set<string>();
  for (const w of words(text)) {
    if (w.length < 2 || STOP.has(w)) continue;
    out.add(w);
    for (const a of ALSO[w] ?? []) out.add(a);
  }
  return [...out];
}

function score(p: DatedProject, ts: readonly string[]): number {
  const title = words(p.title);
  const tags = words(`${(p.tags ?? []).join(" ")} ${p.stack.join(" ")}`);
  const body = words(entryText(p));
  let n = 0;
  for (const t of ts) n += (has(title, t) ? 3 : 0) + (has(tags, t) ? 2 : 0) + (has(body, t) ? 1 : 0);
  return n;
}

/**
 * The sentences of text (by default the whole entry) that share the most words with the question,
 * cut to the clause that matched when longer than cap (by default, short enough to quote).
 */
function quotesFor(p: DatedProject, ts: readonly string[], max: number, text: string = entryText(p), cap: number = LIMITS.quoteMax): string[] {
  const hits = (part: string) => {
    const ws = words(part);
    return ts.filter((t) => has(ws, t)).length;
  };
  return sentenceSpans(text)
    .map((s) => text.slice(s.start, s.end))
    .map((s) => ({ s, n: hits(s) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => {
      if (x.s.length <= cap) return x.s;
      // too long to quote whole: keep the clause that carries a matching word
      const clause = x.s.split(/[;:]\s/).find((c) => hits(c) > 0) ?? x.s;
      if (clause.length <= cap) return clause;
      const space = clause.lastIndexOf(" ", cap);
      return clause.slice(0, space > 0 ? space : cap);
    });
}

export interface LedgerMatch {
  project: DatedProject;
  /** the entry's sentences that share the most words with the query */
  quotes: string[];
}

/**
 * The entries that best match a query by keyword, best first (ties keep the ledger's order,
 * newest first), each with up to two matching sentences, whole. The MCP server's search_work.
 */
export function searchLedger(query: string, max: number): LedgerMatch[] {
  const ts = terms(query);
  return LEDGER.map((p) => ({ p, n: score(p, ts) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map(({ p }) => ({ project: p, quotes: quotesFor(p, ts, 2, entryText(p), Number.POSITIVE_INFINITY) }));
}

/** How many of a query's words (and the words each also counts as) a text contains. The MCP server's search uses it for pages outside the ledger. */
export function termHits(query: string, text: string): number {
  const ws = words(text);
  return terms(query).filter((t) => has(ws, t)).length;
}

export function offlineBrief(text: string): BriefAnswer {
  const preset = presetFor(text);
  if (preset) return preset.brief;

  const ts = terms(text);
  const ranked = LEDGER.map((p) => ({ p, n: score(p, ts) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3);

  if (ranked.length === 0) {
    return {
      kind: "brief",
      onTopic: false,
      reader: "",
      headline: "I couldn't match that to anything in the ledger by keyword. The general brief is below, and every system has its own page.",
      evidence: [],
      followups: [],
    };
  }
  return {
    kind: "brief",
    onTopic: true,
    reader: "",
    headline: "These are the closest entries in the ledger for that, matched by keyword.",
    evidence: ranked.map(({ p }) => ({ id: p.id, quotes: quotesFor(p, ts, 2, briefText(p)) })),
    followups: [],
  };
}

export function offlineProject(projectId: string, text: string): ProjectAnswer {
  const p = getProject(projectId);
  if (!p) return { kind: "project", onTopic: false, answer: "That entry is not in the ledger.", quotes: [], related: [] };
  const ts = terms(text);
  const quotes = quotesFor(p, ts, 3);
  const related = LEDGER.filter((o) => o.id !== p.id && o.lane === p.lane)
    .map((o) => ({ o, n: score(o, ts) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 2)
    .map((x) => x.o.id);
  return {
    kind: "project",
    onTopic: quotes.length > 0,
    answer:
      quotes.length > 0
        ? "The passages highlighted on this page are the closest match to that, by keyword."
        : "Nothing on this page matches that by keyword. The sections below are everything the ledger holds on this system.",
    quotes,
    related,
  };
}
