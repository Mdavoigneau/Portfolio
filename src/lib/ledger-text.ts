import {
  DATE_VERB,
  LANE_TOTALS,
  LANES,
  LEDGER,
  PROVENANCE_LABEL,
  STATUS_LABEL,
  formatProjectMonth,
  type DatedProject,
} from "./projects";
import { METRICS, SITE } from "./site";
import { API_DOCS_PATH, AUTH_MD_PATH, OPENAPI_PATH } from "./api-description";
import { MCP_PATH, SERVER_CARD_PATH } from "./mcp";
import { ABOUT, ABOUT_LEAD, CAPABILITIES, DEGREES, EDUCATION_NOTE, FACTS, HEADLINE, LEAD, WORK_NOTE } from "./about";
import { DEMO_INFO, DEMO_PAGES, hasAnyDemo } from "./demos";

/**
 * The site as plain text. One set of renderers feeds the Markdown twins (/index.md,
 * /work/<id>.md), /llms.txt and the corpus the agent reads, so a crawler, an agent and
 * a person are all told the same thing.
 */

const laneTitle = (p: DatedProject) => LANES.find((l) => l.id === p.lane)?.title ?? p.lane;
/** The ledger joins some labels with a middle dot; in plain text a comma reads better. */
const plain = (s: string) => s.replaceAll(" · ", ", ");
const url = (path: string) => `${SITE.url}${path}`;

export const entryPath = (id: string) => `/work/${id}/`;
export const entryMarkdownPath = (id: string) => `/work/${id}.md`;

function metricLines(p: DatedProject): string[] {
  return p.metrics.map((m) => `- ${m.label} (${PROVENANCE_LABEL[m.provenance].toLowerCase()})`);
}

function demoLine(p: DatedProject): string | null {
  const page = DEMO_PAGES[p.id];
  if (page) return `- Working copy on synthetic data: ${url(page.href)}`;
  return DEMO_INFO[p.id] ? `- Working miniature on synthetic data: ${url(entryPath(p.id))}#miniature` : null;
}

/** /work/<id>.md */
export function entryMarkdown(p: DatedProject): string {
  return [
    `# ${p.title}`,
    "",
    p.summary,
    "",
    `- Context: ${plain(p.context)}`,
    `- Status: ${plain(STATUS_LABEL[p.status])}`,
    `- ${DATE_VERB[p.status]}: ${formatProjectMonth(p.date)}`,
    `- Kind of work: ${laneTitle(p)}`,
    `- Page: ${url(entryPath(p.id))}`,
    p.website ? `- Website: ${p.website.href}` : null,
    demoLine(p),
    "",
    "## What it does",
    "",
    p.detail,
    "",
    "## Why it was hard",
    "",
    p.note,
    "",
    "## Evidence",
    "",
    ...metricLines(p),
    "",
    "## Built with",
    "",
    p.stack.join(", "),
    "",
    `Part of the ledger at ${url("/work/")}. Built by ${SITE.name}, ${SITE.role}, ${SITE.location}.`,
    "",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

/** An entry's headline figure and where it came from, as a sentence to follow its summary. */
function headline(p: DatedProject): string {
  const head = p.metrics[0];
  return head ? ` ${head.label}, ${PROVENANCE_LABEL[head.provenance].toLowerCase()}.` : "";
}

function ledgerList(link: (p: DatedProject) => string): string[] {
  const out: string[] = [];
  for (const lane of LANE_TOTALS) {
    out.push(`### ${lane.title}`, "");
    for (const p of lane.entries) out.push(`- [${p.title}](${link(p)}): ${p.summary}${headline(p)}`);
    out.push("");
  }
  return out;
}

/** What the headline numbers count, said wherever they are listed. */
export const NUMBERS_NOTE = "The hours count only what the teams using the tools reported. Every figure in the ledger says where it came from.";

/** /index.md */
export function siteMarkdown(): string {
  return [
    `# ${SITE.name}`,
    "",
    `${SITE.role}, ${SITE.location}.`,
    "",
    HEADLINE,
    "",
    LEAD,
    "",
    "## The numbers",
    "",
    ...METRICS.map((m) => `- ${m.value} ${m.label}`),
    "",
    NUMBERS_NOTE,
    "",
    "## About",
    "",
    ABOUT_LEAD,
    "",
    ...ABOUT.flatMap((p) => [p, ""]),
    "## Education",
    "",
    ...DEGREES.map((d) => `- ${d.qualification}. ${d.detail}`),
    "",
    EDUCATION_NOTE,
    "",
    "## At a glance",
    "",
    ...FACTS.map((f) => `- ${f.label}: ${f.value}`),
    "",
    "## How I work",
    "",
    ...CAPABILITIES.map((c) => `- ${c.title}. ${c.body}`),
    "",
    `## The ledger: ${LEDGER.length} systems`,
    "",
    ...ledgerList((p) => url(entryMarkdownPath(p.id))),
    "## Contact",
    "",
    `- Email: ${SITE.email}`,
    `- LinkedIn: ${SITE.linkedin}`,
    `- GitHub: ${SITE.github}`,
    `- Résumé: ${url("/resume")} (Markdown: ${url("/resume.md")}, PDF: ${url("/Matteo-Davoigneau-Resume.pdf")})`,
    "",
    `A note on the work: ${WORK_NOTE}`,
    "",
  ].join("\n");
}

/** /work.md: the register, lane by lane, with what its page shows for each system. */
export function registerMarkdown(): string {
  const inProduction = LEDGER.filter((p) => p.status === "prod").length;
  const hours = (n: number) => Math.round(n).toLocaleString("en-AU");
  const out = [
    `# All ${LEDGER.length} systems, by what they do`,
    "",
    `Built end to end, ${inProduction} of them in production. Each figure says where it came from.`,
    "",
  ];
  for (const lane of LANE_TOTALS) {
    const totals = [
      `${lane.entries.length} systems`,
      lane.teamHours > 0 ? `${hours(lane.teamHours)} hrs a month reported by the teams` : null,
      lane.selfHours > 0 ? `${hours(lane.selfHours)} hrs a month by my own estimate` : null,
    ].filter((s): s is string => s !== null);
    out.push(`## ${lane.title}`, "", `${lane.blurb.charAt(0).toUpperCase()}${lane.blurb.slice(1)}. ${totals.join(", ")}.`, "");
    for (const p of lane.entries) {
      const when = `${plain(STATUS_LABEL[p.status])}, ${DATE_VERB[p.status].toLowerCase()} ${formatProjectMonth(p.date)}.`;
      const miniature = hasAnyDemo(p.id) ? " Has a working miniature." : "";
      out.push(`- [${p.title}](${url(entryMarkdownPath(p.id))}): ${p.summary}${headline(p)} ${when}${miniature}`);
    }
    out.push("");
  }
  out.push(`The whole site in one file: ${url("/index.md")}. The ledger as JSON: ${url("/ledger.json")}.`, "");
  return out.join("\n");
}

/** /llms.txt, in the llmstxt.org shape: a title, a summary, then sections of links. */
export function llmsTxt(): string {
  return [
    `# ${SITE.name}`,
    "",
    `> ${SITE.role} in ${SITE.location}. ${HEADLINE} This site is a ledger of ${LEDGER.length} systems, each with its own page; every impact figure says whether the team using the tool reported it or it is the author's own estimate.`,
    "",
    "Every page has a Markdown twin: add `.md` to its URL without the trailing slash (the home page's is /index.md). Any page also answers in Markdown when asked with `Accept: text/markdown`. The employer behind most entries is deliberately unnamed, and no client data appears anywhere.",
    "",
    "## Start here",
    "",
    `- [The whole site as one Markdown file](${url("/index.md")}): who I am, the headline numbers, and every system with a one-line summary`,
    `- [The ledger as JSON](${url("/ledger.json")}): every entry with status, dates, metrics and their provenance`,
    `- [Résumé as Markdown](${url("/resume.md")}): experience, education, projects and skills; also as a [web page](${url("/resume")}) and a [PDF](${url("/Matteo-Davoigneau-Resume.pdf")})`,
    "",
    "## Systems",
    "",
    ...LEDGER.map((p) => `- [${p.title}](${url(entryMarkdownPath(p.id))}): ${p.summary}`),
    "",
    "## Optional",
    "",
    `- [The register, grouped by kind of work](${url("/work.md")})`,
    `- [The site's API](${url(API_DOCS_PATH)}): the ledger as JSON, and the agent behind the ask boxes, in plain words; the same in OpenAPI 3.1 at ${url(OPENAPI_PATH)}`,
    `- [MCP server card](${url(SERVER_CARD_PATH)}): the ledger as read-only MCP tools at ${url(MCP_PATH)}; add that URL to Claude or another MCP client as a connector, no sign-in needed (in ChatGPT, a Business or Enterprise workspace admin adds it)`,
    `- [auth.md](${url(AUTH_MD_PATH)}): nothing here needs registration or credentials; what is open to agents, and what is not`,
    `- [Source of this site](${SITE.github})`,
    "",
  ].join("\n");
}

/** One entry as data: what ledger.json lists, and what the MCP server's get_system starts from. */
export function entryRecord(p: DatedProject) {
  return {
    id: p.id,
    url: url(entryPath(p.id)),
    markdown: url(entryMarkdownPath(p.id)),
    title: p.title,
    context: p.context,
    lane: p.lane,
    status: p.status,
    statusLabel: plain(STATUS_LABEL[p.status]),
    shipped: p.date,
    summary: p.summary,
    detail: p.detail,
    note: p.note,
    stack: p.stack,
    metrics: p.metrics,
    tags: p.tags ?? [],
    miniature: Boolean(DEMO_INFO[p.id] ?? DEMO_PAGES[p.id]),
    website: p.website?.href ?? null,
  };
}

/** /ledger.json */
export function ledgerJson(): unknown {
  return {
    person: { name: SITE.name, role: SITE.role, location: SITE.location, site: SITE.url, email: SITE.email, linkedin: SITE.linkedin, github: SITE.github },
    headline: HEADLINE,
    numbers: METRICS,
    provenance: PROVENANCE_LABEL,
    lanes: LANES,
    entries: LEDGER.map(entryRecord),
  };
}

/**
 * What the agent reads: who I am, then every entry in a compact, labelled form. The ids are
 * the only ones it may cite, and the summary, detail and note are the only text it may quote
 * (a brief, the summary alone).
 */
export function corpus(): string {
  const who = [
    `NAME: ${SITE.name}`,
    `ROLE: ${SITE.role}, ${SITE.location}`,
    `HEADLINE: ${HEADLINE}`,
    `NUMBERS: ${METRICS.map((m) => `${m.value} ${m.label}`).join("; ")}`,
    `ABOUT: ${ABOUT.join(" ")}`,
    `EDUCATION: ${DEGREES.map((d) => `${d.qualification}, ${d.detail}`).join(" ")} ${EDUCATION_NOTE}`,
    `AT A GLANCE: ${FACTS.map((f) => `${f.label}: ${f.value}`).join(" ")}`,
    `HOW I WORK: ${CAPABILITIES.map((c) => `${c.title}. ${c.body}`).join(" ")}`,
    `CONTACT: Email is the quickest way to reach me: ${SITE.email}. The contact section of the home page also has a phone number, and the footer links LinkedIn and GitHub.`,
    `CONFIDENTIALITY: ${WORK_NOTE}`,
  ].join("\n");

  const entries = LEDGER.map((p) =>
    [
      `## ${p.id}`,
      `title: ${p.title}`,
      `context: ${plain(p.context)}`,
      `kind of work: ${laneTitle(p)}`,
      `status: ${plain(STATUS_LABEL[p.status])}`,
      `${DATE_VERB[p.status].toLowerCase()}: ${formatProjectMonth(p.date)}`,
      ...(p.website ? ["website: its own public site, linked from its page"] : []),
      `metrics: ${p.metrics.map((m) => `${m.label} (${PROVENANCE_LABEL[m.provenance].toLowerCase()})`).join("; ")}`,
      `stack: ${p.stack.join(", ")}`,
      `summary: ${p.summary}`,
      `detail: ${p.detail}`,
      `note: ${p.note}`,
    ].join("\n")
  ).join("\n\n");

  return `${who}\n\n# THE LEDGER (${LEDGER.length} entries)\n\n${entries}\n`;
}
