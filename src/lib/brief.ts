import { FEATURED, entryText, getProject, type Project } from "./projects";
import { LIMITS, type BriefAnswer, type Evidence } from "./agent-contract";
import { HEADLINE } from "./about";

/**
 * A brief is a short answer plus evidence, and the evidence is always the ledger's own
 * sentences. This file turns "entry + quotes" into the text the page shows, and holds the
 * briefs that need no model: the general one and the three starters.
 */

export interface Segment {
  text: string;
  mark: boolean;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** Where a quote sits in a text: exact first, then ignoring case. -1 when it is not there. */
export function findQuote(text: string, quote: string): number {
  const q = norm(quote);
  if (q.length === 0) return -1;
  const exact = text.indexOf(q);
  return exact >= 0 ? exact : text.toLowerCase().indexOf(q.toLowerCase());
}

/** Keep only the quotes that really are in the entry's own words, in its own casing. */
export function validQuotes(p: Project, quotes: readonly string[], max: number = LIMITS.maxQuotes): string[] {
  const text = entryText(p);
  const out: string[] = [];
  for (const raw of quotes) {
    const q = norm(raw);
    if (q.length < LIMITS.quoteMin || q.length > LIMITS.quoteMax) continue;
    const at = findQuote(text, q);
    if (at < 0) continue;
    const own = text.slice(at, at + q.length);
    if (!out.includes(own)) out.push(own);
    if (out.length === max) break;
  }
  return out;
}

/** Drop evidence that names no real entry; keep each entry once; trim its quotes to real ones. */
export function validEvidence(evidence: readonly Evidence[], max: number = LIMITS.maxEvidence): Evidence[] {
  const out: Evidence[] = [];
  for (const e of evidence) {
    const p = getProject(e.id);
    if (!p || out.some((o) => o.id === e.id)) continue;
    out.push({ id: p.id, quotes: validQuotes(p, e.quotes) });
    if (out.length === max) break;
  }
  return out;
}

interface Span {
  start: number;
  end: number;
}

/** Sentence spans: a full stop, question or exclamation mark followed by a space and a capital, digit or bracket. */
export function sentenceSpans(text: string): Span[] {
  const spans: Span[] = [];
  const re = /[.!?](?=\s+[A-Z0-9("'])/g;
  let start = 0;
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    spans.push({ start, end: m.index + 1 });
    start = m.index + 1;
    while (text[start] === " ") start += 1;
  }
  if (start < text.length) spans.push({ start, end: text.length });
  return spans;
}

/**
 * The entry's summary, then the sentences that carry the quotes (three sentences at most),
 * with each quote marked. Nothing here is written by a model.
 */
export function evidenceSegments(p: Project, quotes: readonly string[]): Segment[] {
  const text = entryText(p);
  const spans = sentenceSpans(text);
  const hits = quotes
    .map((q) => ({ at: findQuote(text, q), len: norm(q).length }))
    .filter((h) => h.at >= 0);
  const carries = (s: Span) => hits.some((h) => h.at < s.end && h.at + h.len > s.start);
  const chosen = spans.filter((s, i) => i === 0 || carries(s)).slice(0, 3);

  const out: Segment[] = [];
  chosen.forEach((s, i) => {
    const ranges = hits
      .map((h) => ({ a: Math.max(h.at, s.start), b: Math.min(h.at + h.len, s.end) }))
      .filter((r) => r.b > r.a)
      .sort((x, y) => x.a - y.a);
    let cur = s.start;
    for (const r of ranges) {
      if (r.a < cur) continue;
      if (r.a > cur) out.push({ text: text.slice(cur, r.a), mark: false });
      out.push({ text: text.slice(r.a, r.b), mark: true });
      cur = r.b;
    }
    if (cur < s.end) out.push({ text: text.slice(cur, s.end), mark: false });
    if (i < chosen.length - 1) out.push({ text: " ", mark: false });
  });
  return out;
}

/* ── Briefs that need no model ─────────────────────────────────────────────── */

/** The passages the general brief highlights, per entry. An entry without any still shows its summary. */
const GENERAL_QUOTES: Record<string, string[]> = {
  "unit-trust": ["compliance enforced by the database itself", "settled history is append-only", "Covered by 1,471 tests and 112 browser flows"],
  "claude-rollout": ["each team's setup built around its own work", "live tools over MCP", "every client-facing draft keeps a human in the loop"],
  "smsf-intake": ["advisers and SMSF staff stop chasing information", "re-skins for a new client or use-case in days, not weeks"],
  "smsf-agent": ["entirely on-device", "every answer is grounded in the source and cited as it goes", "A tool-scoped agent loop"],
  "proposal-engine": ["Replaced a legacy spreadsheet workflow", "SSO with per-request session revalidation"],
  "compliance-reviewer": ["The model proposes, a human always approves", "with citations"],
  "irep-claim": ["submits compliant files in seconds instead of minutes per case", "idempotent submission so a re-run never double-files"],
  "team-planner": ["live tools over MCP", "Every model-driven mutation is validated before it can touch the database"],
  "mp-email": ["RAG over 2,300+ historic reply pairs", "runs on Cloud Functions polled every minute"],
};

/**
 * What the page shows before anyone asks anything, and what crawlers read: the first four
 * entries of the ledger's featured order (FEATURED_ORDER in projects.ts decides which).
 */
export const DEFAULT_BRIEF: BriefAnswer = {
  kind: "brief",
  onTopic: true,
  reader: "",
  headline: HEADLINE,
  evidence: FEATURED.slice(0, LIMITS.maxEvidence).map((p) => ({ id: p.id, quotes: GENERAL_QUOTES[p.id] ?? [] })),
  gaps: [],
  followups: [],
};

export interface Preset {
  id: string;
  /** the chip, and the text put in the box */
  label: string;
  brief: BriefAnswer;
}

/** The three starters under the box. Hand-written, so they cost no tokens and never drift. */
export const PRESETS: Preset[] = [
  {
    id: "agents",
    label: "We're hiring an AI engineer to build agents for a finance team.",
    brief: {
      kind: "brief",
      onTopic: true,
      reader: "someone hiring an AI engineer to build agents for a finance team",
      headline:
        "Yes. I have shipped agents with scoped tools into production at a regulated firm. Three entries show it best.",
      evidence: [
        {
          id: "smsf-agent",
          quotes: ["entirely on-device", "every answer is grounded in the source and cited as it goes", "A tool-scoped agent loop"],
        },
        {
          id: "team-planner",
          quotes: ["live tools over MCP", "Every model-driven mutation is validated before it can touch the database"],
        },
        {
          id: "compliance-reviewer",
          quotes: ["The model proposes, a human always approves", "with citations"],
        },
      ],
      gaps: ["n8n or other low-code automation. Everything here was built by hand, in code."],
      followups: [],
    },
  },
  {
    id: "fullstack",
    label: "A full-stack role at a fintech.",
    brief: {
      kind: "brief",
      onTopic: true,
      reader: "someone hiring a full-stack engineer at a fintech",
      headline:
        "Yes. Most of the ledger is full-stack work for a financial firm: a typed front-end, the schema behind it, and the box it runs on.",
      evidence: [
        {
          id: "unit-trust",
          quotes: ["compliance enforced by the database itself", "Covered by 1,471 tests and 112 browser flows"],
        },
        {
          id: "proposal-engine",
          quotes: ["Replaced a legacy spreadsheet workflow", "SSO with per-request session revalidation"],
        },
        {
          id: "sma-dashboard",
          quotes: ["Sharpe, Sortino, beta and Jensen's alpha computed by hand", "Mandate breaches detected against live allocation bands"],
        },
        {
          id: "smsf-intake",
          quotes: ["a single typed questions config", "AES-256-GCM-encrypted PII"],
        },
      ],
      gaps: [],
      followups: [],
    },
  },
  {
    id: "automation",
    label: "Automation for an operations team.",
    brief: {
      kind: "brief",
      onTopic: true,
      reader: "someone who needs automation for an operations team",
      headline:
        "Yes. The pattern across the ledger is the same each time: sit with the team, find what eats the week, automate it, and count what it gave back.",
      evidence: [
        {
          id: "irep-claim",
          quotes: ["submits compliant files in seconds instead of minutes per case", "idempotent submission so a re-run never double-files"],
        },
        {
          id: "smsf-intake",
          quotes: ["advisers and SMSF staff stop chasing information"],
        },
        {
          id: "landing-platform",
          quotes: ["a new page goes live in about an hour", "No page ships without its Playwright suite passing"],
        },
        {
          id: "mp-email",
          quotes: ["RAG over 2,300+ historic reply pairs", "runs on Cloud Functions polled every minute"],
        },
      ],
      gaps: ["n8n or other low-code automation. Everything here was built by hand, in code."],
      followups: [],
    },
  },
];

const key = (s: string) => norm(s).toLowerCase().replace(/[.!?]+$/, "");

/** A starter typed or clicked verbatim gets its hand-written brief. */
export function presetFor(text: string): Preset | undefined {
  const k = key(text);
  return PRESETS.find((p) => key(p.label) === k);
}
