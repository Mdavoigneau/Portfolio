import { LIMITS, type BriefAnswer, type Evidence, type ProjectAnswer, type ToolCall } from "../src/lib/agent-contract";
import { validEvidence, validQuotes } from "../src/lib/brief";
import { getProject } from "../src/lib/projects";
import { TOOLSETS } from "../src/lib/toolsets";
import { isRecord } from "./http";
import { MAX_ARG_CHARS, MAX_FOLLOWUPS, MAX_GAPS, MAX_RELATED } from "./prompt";
import { EM_DASH, INVISIBLE } from "./text";

/**
 * Step 7 of /api/ask: nothing the model wrote leaves as it came. Ids and quotes that are
 * not in the ledger are dropped, every string is plain text cut to its cap, and a tool call
 * is reduced to what the page's toolset declares. A result of null means the output did not
 * have the shape that was asked for, and the caller falls back to the keyword matcher.
 */

/** Markdown links and images, keeping their text: [text](target) and ![alt](target). */
const MD_LINK = /!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g;
const MD_REF_LINK = /!?\[([^\]]*)\]\[[^\]]*\]/g;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const HTML_TAG = /<\/?[a-zA-Z!?][^<>]*>/g;
const URL_LIKE = /\b(?:[a-z][a-z0-9+.-]{1,15}:\/\/|www\.)[^\s]+/gi;
const SCRIPT_SCHEME = /\b(?:javascript|data|vbscript|mailto):[^\s]+/gi;

/** Cut to at most `max` characters, at a word boundary where there is one. */
export function cut(s: string, max: number): string {
  if (s.length <= max) return s;
  let end = s.lastIndexOf(" ", max);
  if (end < max * 0.6) {
    end = max;
    const last = s.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end -= 1; // never split a surrogate pair
  }
  return s.slice(0, end).replace(/[\s,;:(\-]+$/, "");
}

/**
 * Plain text only: no control characters, no HTML, no Markdown link or emphasis syntax, no
 * URLs. Also no em dash (a hard style rule of the site) and no exclamation mark. Names
 * such as ".NET" and "C#" pass through untouched.
 */
export function plain(s: string, max: number): string {
  const t = s
    .replace(INVISIBLE, " ")
    .replace(HTML_COMMENT, " ")
    .replace(MD_LINK, "$1")
    .replace(MD_REF_LINK, "$1")
    .replace(HTML_TAG, " ")
    .replace(/[<>]/g, " ") // whatever is left of a tag cannot reassemble into one
    .replace(URL_LIKE, " ")
    .replace(SCRIPT_SCHEME, " ")
    .replace(/\*\*|`/g, "")
    .replace(EM_DASH, ", ")
    .replace(/!+/g, ".")
    .replace(/\s+/g, " ")
    .replace(/ ([,.;:])(?=\s|$)/g, "$1") // the gap a removed link leaves before punctuation
    .replace(/^[\s,;:]+/, "")
    .trim();
  return cut(t, max);
}

const strings = (x: unknown): string[] | null => (Array.isArray(x) && x.every((i) => typeof i === "string") ? (x as string[]) : null);

function lines(items: readonly string[], max: number, count: number): string[] {
  const out: string[] = [];
  for (const item of items) {
    const t = plain(item, max);
    if (t !== "" && !out.includes(t)) out.push(t);
    if (out.length === count) break;
  }
  return out;
}

function evidenceOf(x: unknown): Evidence[] | null {
  if (!Array.isArray(x)) return null;
  const out: Evidence[] = [];
  for (const item of x) {
    if (!isRecord(item) || typeof item.id !== "string") return null;
    const quotes = strings(item.quotes);
    if (!quotes) return null;
    out.push({ id: item.id, quotes });
  }
  return out;
}

export function cleanBrief(raw: unknown): BriefAnswer | null {
  if (!isRecord(raw)) return null;
  const { onTopic, reader, headline } = raw;
  const evidence = evidenceOf(raw.evidence);
  const gaps = strings(raw.gaps);
  const followups = strings(raw.followups);
  if (typeof onTopic !== "boolean" || typeof reader !== "string" || typeof headline !== "string" || !evidence || !gaps || !followups) return null;

  const head = plain(headline, LIMITS.headlineChars);
  if (head === "") return null;
  if (!onTopic) return { kind: "brief", onTopic: false, reader: "", headline: head, evidence: [], gaps: [], followups: [] };

  return {
    kind: "brief",
    onTopic: true,
    reader: plain(reader, LIMITS.readerChars),
    headline: head,
    evidence: validEvidence(evidence),
    gaps: lines(gaps, LIMITS.gapChars, MAX_GAPS),
    followups: lines(followups, LIMITS.followupChars, MAX_FOLLOWUPS),
  };
}

/**
 * A call is kept only if its tool is one the page declares. Its arguments are reduced to
 * that tool's own names; null means "not given" and is left out. Anything else that is not
 * a short string drops the whole call. Whether the call makes sense is the page's decision.
 */
function cleanCall(raw: unknown, projectId: string): ToolCall | undefined {
  const toolset = TOOLSETS[projectId];
  if (!toolset || !isRecord(raw) || typeof raw.tool !== "string" || !isRecord(raw.args)) return undefined;
  const spec = toolset.tools.find((t) => t.name === raw.tool);
  if (!spec) return undefined;

  const args: Record<string, string> = {};
  for (const name of [...spec.args, ...(spec.optional ?? [])]) {
    const v = raw.args[name];
    if (v === null || v === undefined) continue;
    if (typeof v !== "string" || v.length > MAX_ARG_CHARS) return undefined;
    const t = plain(v, MAX_ARG_CHARS);
    if (t !== "") args[name] = t;
  }
  return { tool: spec.name, args };
}

export function cleanProject(raw: unknown, projectId: string): ProjectAnswer | null {
  const project = getProject(projectId);
  if (!project || !isRecord(raw)) return null;
  const { onTopic, answer } = raw;
  const quotes = strings(raw.quotes);
  const related = strings(raw.related);
  if (typeof onTopic !== "boolean" || typeof answer !== "string" || !quotes || !related) return null;

  const said = plain(answer, LIMITS.answerChars);
  if (said === "") return null;
  if (!onTopic) return { kind: "project", onTopic: false, answer: said, quotes: [], related: [] };

  const others: string[] = [];
  for (const id of related) {
    if (id !== project.id && getProject(id) && !others.includes(id)) others.push(id);
    if (others.length === MAX_RELATED) break;
  }
  const call = cleanCall(raw.call, project.id);
  return {
    kind: "project",
    onTopic: true,
    answer: said,
    quotes: validQuotes(project, quotes),
    related: others,
    ...(call ? { call } : {}),
  };
}
