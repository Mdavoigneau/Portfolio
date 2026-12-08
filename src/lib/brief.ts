import { FEATURED, entryText, getProject, type Project } from "./projects";
import { LIMITS, type BriefAnswer, type Evidence } from "./agent-contract";
import { HEADLINE } from "./about";

/**
 * A brief is a short answer plus evidence, and the evidence is always the ledger's own
 * sentences: each entry's summary, written for a reader who does not know the work. The
 * technical detail stays on the entry's own page. This file turns "entry + quotes" into the
 * text the page shows, and holds the briefs that need no model: the general one and the
 * three starters.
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

/** What a brief prints for an entry, and so the only text a brief may quote: its summary. */
export const briefText = (p: Project): string => norm(p.summary);

/**
 * Keep only the quotes that really are in the entry's own words, in its own casing. An
 * answer about one entry may quote its summary, detail or note; a brief passes briefText.
 */
export function validQuotes(
  p: Project,
  quotes: readonly string[],
  max: number = LIMITS.maxQuotes,
  text: string = entryText(p)
): string[] {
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

/** Drop evidence that names no real entry; keep each entry once; trim its quotes to real ones from its summary. */
export function validEvidence(evidence: readonly Evidence[], max: number = LIMITS.maxEvidence): Evidence[] {
  const out: Evidence[] = [];
  for (const e of evidence) {
    const p = getProject(e.id);
    if (!p || out.some((o) => o.id === e.id)) continue;
    out.push({ id: p.id, quotes: validQuotes(p, e.quotes, LIMITS.maxQuotes, briefText(p)) });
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
 * The entry's summary, whole, with each quote marked; quotes that overlap make one mark.
 * Nothing here is written by a model.
 */
export function evidenceSegments(p: Project, quotes: readonly string[]): Segment[] {
  const text = briefText(p);
  const ranges = quotes
    .map((q) => ({ a: findQuote(text, q), len: norm(q).length }))
    .filter((h) => h.a >= 0)
    .map((h) => ({ a: h.a, b: h.a + h.len }))
    .sort((x, y) => x.a - y.a);

  const out: Segment[] = [];
  let cur = 0;
  for (const r of ranges) {
    const a = Math.max(r.a, cur);
    if (r.b <= a) continue;
    if (a > cur) out.push({ text: text.slice(cur, a), mark: false });
    const last = out[out.length - 1];
    if (last?.mark && a === cur) last.text += text.slice(a, r.b);
    else out.push({ text: text.slice(a, r.b), mark: true });
    cur = r.b;
  }
  if (cur < text.length) out.push({ text: text.slice(cur), mark: false });
  return out;
}

/* ── Briefs that need no model ─────────────────────────────────────────────── */

/**
 * The passages the general brief highlights, per entry, all from summaries. An entry without
 * any still shows its summary.
 */
const GENERAL_QUOTES: Record<string, string[]> = {
  "unit-trust": ["Runs the back office for six wholesale investment funds", "The compliance rules are built into the records themselves"],
  "claude-rollout": ["I sat with each team and set it up around their own work", "training for technical and non-technical staff alike"],
  "smsf-intake": ["so advisers and staff stop chasing information", "can be re-branded for a new client in days"],
  "smsf-agent": ["Answers questions about a super fund's documents in seconds", "none of the data ever leaves the firm's own machines"],
  "proposal-engine": ["replacing spreadsheets and decks assembled by hand"],
  "compliance-reviewer": ["Replaces the email chains behind marketing approvals", "only a person can approve it"],
  "irep-claim": ["Cut each government repair-incentive claim from minutes to seconds"],
  "team-planner": ["lets anyone book a desk or a room by asking Claude in plain English"],
  "mp-email": ["answer constituents faster", "drafts each reply in the office's own voice"],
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
  followups: [],
};

export interface Preset {
  id: string;
  /** the chip, and the text put in the box */
  label: string;
  brief: BriefAnswer;
}

/**
 * The three starters under the box. Hand-written, so they cost no tokens and never drift.
 * Like every brief, they say what the work achieved in everyday words and quote summaries only.
 */
export const PRESETS: Preset[] = [
  {
    id: "agents",
    label: "We're hiring an AI engineer to build agents for a finance team.",
    brief: {
      kind: "brief",
      onTopic: true,
      reader: "someone hiring an AI engineer to build agents for a finance team",
      headline:
        "Yes. I have built AI agents for a financial firm's teams: one answers questions from a fund's documents, one books desks and rooms from plain English, and one checks marketing before a person approves it.",
      evidence: [
        {
          id: "smsf-agent",
          quotes: ["Answers questions about a super fund's documents in seconds", "with a source for every answer", "none of the data ever leaves the firm's own machines"],
        },
        {
          id: "team-planner",
          quotes: ["lets anyone book a desk or a room by asking Claude in plain English"],
        },
        {
          id: "compliance-reviewer",
          quotes: ["Staff can have Claude check it against the firm's rules first", "only a person can approve it"],
        },
      ],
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
        "Yes. Most of my work for a financial firm was full-stack: I built each system end to end, from the screens people use to the database and the server it runs on.",
      evidence: [
        {
          id: "unit-trust",
          quotes: ["Runs the back office for six wholesale investment funds", "The compliance rules are built into the records themselves"],
        },
        {
          id: "proposal-engine",
          quotes: ["export it as a finished report and slide deck", "replacing spreadsheets and decks assembled by hand"],
        },
        {
          id: "sma-dashboard",
          quotes: ["how each client portfolio is performing", "whether it has strayed outside its agreed limits"],
        },
        {
          id: "smsf-intake",
          quotes: ["filling in their own details online", "can be re-branded for a new client in days"],
        },
      ],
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
        "Yes. The pattern across my work is the same each time: sit with the team, find what eats the week, automate it, and count what it gave back.",
      evidence: [
        {
          id: "irep-claim",
          quotes: ["Cut each government repair-incentive claim from minutes to seconds", "submits a compliant claim"],
        },
        {
          id: "smsf-intake",
          quotes: ["so advisers and staff stop chasing information"],
        },
        {
          id: "landing-platform",
          quotes: ["put a new campaign page live in about an hour"],
        },
        {
          id: "mp-email",
          quotes: ["answer constituents faster", "drafts each reply in the office's own voice"],
        },
      ],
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
