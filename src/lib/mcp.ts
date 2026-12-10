import { LANES, LEDGER, STATUS_LABEL } from "./projects";
import { SITE } from "./site";

/**
 * The site's MCP server: its name, where it answers, what it tells a model, and what its tools
 * are. worker/mcp.ts serves it and worker/card.ts writes its server card from here; /api.md,
 * /auth.md, /llms.txt and the API catalog describe it from here too, so they cannot disagree.
 *
 * It is a public, read-only server with no sign-in: anyone can add https://davoigneau.com/mcp
 * to Claude or another MCP client as a connector and ask about the work. In ChatGPT, a Business
 * or Enterprise workspace admin adds it: OpenAI offers custom MCP servers only on those plans.
 * It never calls a model (the visitor's own model does the reasoning), so it costs nothing to run.
 */

export const MCP_PATH = "/mcp";
/** Where the final server card spec (SEP-2127) puts the card: the endpoint's URL plus /server-card. */
export const SERVER_CARD_PATH = "/mcp/server-card";
/** Where the first draft of the spec put it, and where isitagentready.com looks for it. */
export const WELL_KNOWN_SERVER_CARD_PATH = "/.well-known/mcp/server-card.json";
export const SERVER_CARD_TYPE = "application/mcp-server-card+json";
/** Per client address, on /mcp and, counted apart, on the card. [[ratelimits]] MCP_LIMITER in wrangler.toml sets it. */
export const MCP_REQUESTS_PER_MINUTE = 60;

/**
 * The protocol revisions the server speaks: 2026-07-28 (stateless, no handshake) and the 2025
 * ones that use the initialize handshake, back to the first with Streamable HTTP. Newest first.
 */
export const MCP_PROTOCOL_VERSIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"];

const url = (path: string) => `${SITE.url}${path}`;

/** Who the server says it is, at runtime and on its card. Bump the version when the tools change. */
export const MCP_SERVER = {
  name: "com.davoigneau/portfolio",
  title: `${SITE.name}'s work`,
  version: "1.1.0",
  description: `Read-only tools over the systems ${SITE.name} has built, his profile and his résumé.`,
  websiteUrl: SITE.url,
  icons: [
    { src: url("/icon-192.png"), mimeType: "image/png", sizes: ["192x192"] },
    { src: url("/icon-512.png"), mimeType: "image/png", sizes: ["512x512"] },
  ],
};

/**
 * What the server can do, at runtime and on its card: tools only. The list changes only with a
 * deploy, never while a client is connected, so it sends no list-changed notifications.
 */
export const MCP_CAPABILITIES = { tools: { listChanged: false } };

/** What the server tells the visitor's model before it calls a tool. */
export const MCP_INSTRUCTIONS = [
  `Read-only tools over the portfolio of ${SITE.name}, ${SITE.role} in ${SITE.location}. The ledger holds ${LEDGER.length} systems he built, each with what it does, its status, its stack and its figures.`,
  "Start with get_profile for who he is and his headline numbers. Use list_systems to browse (by kind of work or by status) or search_work to find systems by keyword, then get_system for one in full. get_resume returns his résumé in Markdown.",
  'search and fetch read the same things in the shape ChatGPT\'s deep research and company knowledge expect: search gives ids, titles and page URLs, and fetch gives one document\'s whole text by id (a system\'s id, "profile" or "resume").',
  "Every figure says where it came from: reported by the team using the tool, his own estimate, measured, or qualitative. Say which when you quote one. Quote the ledger rather than filling gaps, and give the system's page (its url) so the reader can check.",
].join("\n\n");

/** "prod (in production), ready (...)" for a field whose values are codes */
const codes = (labels: Record<string, string>) =>
  Object.entries(labels)
    .map(([code, label]) => `${code} (${label.replaceAll(" · ", ", ").toLowerCase()})`)
    .join(", ");

export const LANE_FILTER = `Only systems of this kind of work: ${LANES.map((l) => `${l.id} (${l.title})`).join(", ")}.`;
export const STATUS_FILTER = `Only systems in this state: ${codes(STATUS_LABEL)}.`;

/** The tools, in the order tools/list gives them. */
export const MCP_TOOLS = [
  {
    name: "get_profile",
    title: `About ${SITE.name}`,
    description: `Who ${SITE.name} is: his role, location, headline numbers, background, education, how he works and how to reach him. A good first call.`,
  },
  {
    name: "list_systems",
    title: "List the systems",
    description:
      "The systems in the ledger, newest first: each one's id, title, status, one-line summary and headline figure with where it came from. Filter by kind of work (lane) or by status. Pass an id to get_system for the full entry.",
  },
  {
    name: "get_system",
    title: "Read one system",
    description:
      "One system in full: what it does, why it was hard, what it was built with, every figure with where it came from, and links to its page and its Markdown.",
  },
  {
    name: "search_work",
    title: "Search the work",
    description:
      "Searches every system's summary, detail and notes by keyword and returns the closest entries with the sentences that matched. It matches words, not meaning, so use words a system would contain (for example OCR, MCP, unit pricing, Power Apps).",
  },
  {
    name: "get_resume",
    title: "Read the résumé",
    description: `${SITE.name}'s résumé in Markdown: experience, education, projects and skills. The same text as ${url("/resume.md")}.`,
  },
  // search and fetch: the two tools OpenAI documents for ChatGPT's deep research and company
  // knowledge, in its shape (worker/mcp.ts says what that is).
  {
    name: "search",
    title: "Search the site",
    description:
      "Finds documents by keyword: the systems in the ledger first, then his profile and his résumé when they match. Returns each one's id, title and page URL; pass an id to fetch for the whole text. It matches words, not meaning. The search tool ChatGPT's deep research and company knowledge look for.",
  },
  {
    name: "fetch",
    title: "Read a document",
    description:
      'The whole text of one document, by an id from search: a system\'s id, "profile" or "resume". Returns its title, its page URL and its Markdown (for a system: what it does, why it was hard, every figure with where it came from, and what it was built with). The fetch tool ChatGPT\'s deep research and company knowledge look for.',
  },
] as const;

export type McpToolName = (typeof MCP_TOOLS)[number]["name"];
