import { LEDGER, STATUS_LABEL, formatProjectMonth, getProject, type Provenance } from "./projects";
import { DEMO_INFO, DEMO_PAGES } from "./demos";
import { evidenceSegments, validEvidence, type Segment } from "./brief";
import { LIMITS, type BriefAnswer } from "./agent-contract";

/**
 * A brief, resolved against the ledger into exactly what the sheet prints. Built on the
 * server for the general brief and in the browser for every answer, by the same code.
 */

export interface EvidenceView {
  id: string;
  href: string;
  title: string;
  /** the entry's own sentences, quotes marked */
  segments: Segment[];
  status: string;
  shipped: string;
  /** the entry's headline figure and where it came from */
  metric: string | null;
  provenance: Provenance | null;
  source: string | null;
  miniature: boolean;
}

export interface BriefView {
  onTopic: boolean;
  reader: string;
  headline: string;
  evidence: EvidenceView[];
  gaps: string[];
  followups: string[];
  /** entries in the ledger, for "drawn from 3 of 25" */
  total: number;
}

const SOURCE: Record<Provenance, string | null> = {
  team: "reported by the team using it",
  self: "my own estimate",
  fact: "measured",
  qual: null,
};

/** Cut at a word boundary when there is one in the second half; otherwise cut hard. */
const clip = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const space = t.lastIndexOf(" ", max);
  return `${t.slice(0, space > max / 2 ? space : max)}…`;
};

export function buildBriefView(a: BriefAnswer): BriefView {
  const evidence = validEvidence(a.evidence).flatMap((e): EvidenceView[] => {
    const p = getProject(e.id);
    if (!p) return [];
    const head = p.metrics[0];
    return [
      {
        id: p.id,
        href: `/work/${p.id}/`,
        title: p.title,
        segments: evidenceSegments(p, e.quotes),
        status: STATUS_LABEL[p.status],
        shipped: formatProjectMonth(p.date),
        metric: head?.label ?? null,
        provenance: head?.provenance ?? null,
        source: head ? SOURCE[head.provenance] : null,
        miniature: p.id in DEMO_INFO || p.id in DEMO_PAGES,
      },
    ];
  });
  return {
    onTopic: a.onTopic,
    reader: clip(a.reader, LIMITS.readerChars),
    headline: clip(a.headline, LIMITS.headlineChars),
    evidence: a.onTopic ? evidence : [],
    gaps: a.onTopic ? a.gaps.slice(0, LIMITS.maxGaps).map((g) => clip(g, LIMITS.gapChars)) : [],
    followups: a.onTopic ? a.followups.slice(0, LIMITS.maxFollowups).map((f) => clip(f, LIMITS.followupChars)) : [],
    total: LEDGER.length,
  };
}
