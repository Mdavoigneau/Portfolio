import { env as bindings } from "cloudflare:workers";
import { McpServer, createMcpHandler, isJsonContentType, type CallToolResult } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { ABOUT, ABOUT_LEAD, CAPABILITIES, DEGREES, EDUCATION_NOTE, FACTS, HEADLINE, LEAD, WORK_NOTE } from "../src/lib/about";
import { NUMBERS_NOTE, entryMarkdown, entryMarkdownPath, entryPath, entryRecord, siteMarkdown } from "../src/lib/ledger-text";
import {
  LANE_FILTER,
  MCP_CAPABILITIES,
  MCP_INSTRUCTIONS,
  MCP_PROTOCOL_VERSIONS,
  MCP_SERVER,
  MCP_TOOLS,
  STATUS_FILTER,
  type McpToolName,
} from "../src/lib/mcp";
import { searchLedger, termHits } from "../src/lib/offline-agent";
import { LANES, LEDGER, PROVENANCE_LABEL, STATUS_LABEL, getProject, type Lane, type Metric, type Status } from "../src/lib/projects";
import { METRICS, SITE } from "../src/lib/site";
import { clientKey, type AppEnv } from "./env";
import { isRecord, log, parseJson, readCapped, underLimit } from "./http";

/**
 * POST /mcp: the site's MCP server (src/lib/mcp.ts says what it is). Public, read-only and
 * stateless: no sign-in, no sessions, no model calls. Every tool reads the ledger that is built
 * into this Worker, and the résumé, which is /resume.md from the site's own files.
 *
 * Built on the official MCP TypeScript SDK (@modelcontextprotocol/server). Its handler speaks
 * the 2026-07-28 revision, where every request stands alone, and answers 2025-era clients (the
 * initialize handshake) statelessly too, with a fresh server per request. Around it this file
 * adds what the SDK leaves to the host: CORS open to any origin, a rate limit per client, a
 * cap on the body, and one log line per request.
 *
 * The SDK suggests checking Origin and Host in front of the handler. That guards a server on
 * localhost from pages the user happens to visit (DNS rebinding). This one is on the public
 * internet, holds nothing private and changes nothing, and is open to every origin on purpose,
 * so it checks neither.
 */

/** A JSON-RPC message is small; anything bigger is refused before it is parsed. */
const MAX_BODY_BYTES = 64 * 1024;
/** tools/list and server/discover change only with a deploy: a client may keep them for an hour. */
const HOUR = { ttlMs: 3_600_000, cacheScope: "public" } as const;
/** Every tool reads and nothing else. */
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const url = (path: string) => `${SITE.url}${path}`;
/** The ledger joins some labels with a middle dot; in data a comma reads better. */
const plain = (s: string) => s.replaceAll(" · ", ", ");

/* ── what the tools return ───────────────────────────────────────────────── */

/** A figure with where it came from, in words as well as in code. */
const figure = (m: Metric) => ({ label: m.label, provenance: m.provenance, source: PROVENANCE_LABEL[m.provenance] });

function profile() {
  return {
    name: SITE.name,
    role: SITE.role,
    location: SITE.location,
    headline: HEADLINE,
    lead: LEAD,
    numbers: METRICS,
    numbersNote: NUMBERS_NOTE,
    about: [ABOUT_LEAD, ...ABOUT],
    education: { degrees: DEGREES, note: EDUCATION_NOTE },
    atAGlance: FACTS,
    howHeWorks: CAPABILITIES,
    ledger: {
      systems: LEDGER.length,
      inProduction: LEDGER.filter((p) => p.status === "prod").length,
      lanes: LANES.map((l) => ({ id: l.id, title: l.title, systems: LEDGER.filter((p) => p.lane === l.id).length })),
    },
    contact: { email: SITE.email, linkedin: SITE.linkedin, github: SITE.github, website: SITE.url },
    resume: { page: url("/resume"), markdown: url("/resume.md"), pdf: url("/Matteo-Davoigneau-Resume.pdf") },
    workNote: WORK_NOTE,
  };
}

function listSystems(lane: Lane | undefined, status: Status | undefined) {
  const systems = LEDGER.filter((p) => (lane === undefined || p.lane === lane) && (status === undefined || p.status === status));
  return {
    count: systems.length,
    filters: { lane: lane ?? null, status: status ?? null },
    systems: systems.map((p) => {
      const head = p.metrics[0];
      return {
        id: p.id,
        title: p.title,
        url: url(entryPath(p.id)),
        context: plain(p.context),
        lane: p.lane,
        status: p.status,
        statusLabel: plain(STATUS_LABEL[p.status]),
        shipped: p.date,
        summary: p.summary,
        headline: head ? figure(head) : null,
      };
    }),
  };
}

function searchWork(query: string, limit: number) {
  const results = searchLedger(query, limit).map(({ project: p, quotes }) => ({
    id: p.id,
    title: p.title,
    url: url(entryPath(p.id)),
    statusLabel: plain(STATUS_LABEL[p.status]),
    summary: p.summary,
    matched: quotes,
  }));
  return {
    query,
    count: results.length,
    results,
    ...(results.length === 0 && { note: "Nothing in the ledger matches those words. Try other words, or list_systems to browse." }),
  };
}

/** The result of a tool that returns data: the data itself, and the same as JSON text for older clients. */
function structured(data: Record<string, unknown>): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
}

const failed = (text: string): CallToolResult => ({ content: [{ type: "text", text }], isError: true });

/** /resume.md, read from the site's own files rather than over the network; null if it cannot be read. */
async function resumeText(): Promise<string | null> {
  try {
    const res = await bindings.ASSETS.fetch(url("/resume.md"));
    if (res.ok) return await res.text();
  } catch {
    // null below
  }
  return null;
}

const NO_RESUME = `The résumé could not be read just now. It is at ${url("/resume.md")}.`;

async function resume(): Promise<CallToolResult> {
  const text = await resumeText();
  return text === null ? failed(NO_RESUME) : { content: [{ type: "text", text }] };
}

/* ── search and fetch, in the shape ChatGPT expects ──────────────────────── */

/*
 * OpenAI documents two read-only tools for ChatGPT's deep research and company knowledge:
 * search (a query in; { results: [{ id, title, url }] } out) and fetch (an id in; { id, title,
 * text, url, metadata } out), each returned as structuredContent and as the same JSON in a text
 * item, with an output schema. The url is what ChatGPT cites, so it is the public page.
 *
 * The documents: every system in the ledger (fetch gives its Markdown twin, /work/<id>.md),
 * his profile (the home page's twin, /index.md) and his résumé (/resume.md).
 */

/** The two documents that are not systems. No ledger id may take these ids; a test checks. */
const PAGES = {
  profile: { title: `${SITE.name}, ${SITE.role}`, url: url("/") },
  resume: { title: `${SITE.name}'s résumé`, url: url("/resume") },
} as const;

/** What finds his profile: the home page without its list of systems, and the words a reader asks it with. */
const PROFILE_WORDS = [
  "profile about bio background contact email linkedin github education degrees languages",
  SITE.name,
  SITE.role,
  SITE.location,
  HEADLINE,
  LEAD,
  ABOUT_LEAD,
  ...ABOUT,
  ...DEGREES.map((d) => `${d.qualification} ${d.detail}`),
  EDUCATION_NOTE,
  ...FACTS.map((f) => `${f.label} ${f.value}`),
  ...CAPABILITIES.map((c) => `${c.title} ${c.body}`),
  WORK_NOTE,
].join(" ");
/** And what finds the résumé, besides its own text. */
const RESUME_WORDS = "resume cv curriculum vitae career employment history education skills";

/** search: up to 10 systems by the ledger's keyword match, then the profile and the résumé if they match too. */
async function searchDocuments(query: string) {
  const q = query.trim().slice(0, 200);
  if (q === "") return { results: [] };
  const results: { id: string; title: string; url: string }[] = searchLedger(q, 10).map(({ project: p }) => ({
    id: p.id,
    title: p.title,
    url: url(entryPath(p.id)),
  }));
  if (termHits(q, PROFILE_WORDS) > 0) results.push({ id: "profile", ...PAGES.profile });
  const cv = await resumeText();
  if (cv !== null && termHits(q, `${RESUME_WORDS} ${cv}`) > 0) results.push({ id: "resume", ...PAGES.resume });
  return { results };
}

/** fetch: one document whole, by an id from search. */
async function fetchDocument(id: string): Promise<CallToolResult> {
  const p = getProject(id);
  if (p) {
    const metadata = { kind: "system", lane: p.lane, status: plain(STATUS_LABEL[p.status]), shipped: p.date, markdown: url(entryMarkdownPath(p.id)) };
    return structured({ id: p.id, title: p.title, text: entryMarkdown(p), url: url(entryPath(p.id)), metadata });
  }
  if (id === "profile") {
    const { title, url: page } = PAGES.profile;
    return structured({ id, title, text: siteMarkdown(), url: page, metadata: { kind: "profile", markdown: url("/index.md") } });
  }
  if (id === "resume") {
    const text = await resumeText();
    if (text === null) return failed(NO_RESUME);
    const { title, url: page } = PAGES.resume;
    return structured({ id, title, text, url: page, metadata: { kind: "resume", markdown: url("/resume.md"), pdf: url("/Matteo-Davoigneau-Resume.pdf") } });
  }
  return failed(`Nothing has the id "${id.slice(0, 80)}". search gives the ids: a system's id, "profile" or "resume".`);
}

/* ── the server ──────────────────────────────────────────────────────────── */

const LANE_IDS = LANES.map((l) => l.id) as [Lane, ...Lane[]];
const STATUSES = Object.keys(STATUS_LABEL) as [Status, ...Status[]];
const IDS = LEDGER.map((p) => p.id) as [string, ...string[]];

const LIST_INPUT = z.object({
  lane: z.enum(LANE_IDS).optional().describe(LANE_FILTER),
  status: z.enum(STATUSES).optional().describe(STATUS_FILTER),
});
const SYSTEM_INPUT = z.object({
  id: z.enum(IDS).describe("The system's id, as list_systems or search_work gives it."),
});
const SEARCH_INPUT = z.object({
  query: z.string().min(1).max(200).describe('Words to look for, for example "document OCR" or "unit pricing".'),
  limit: z.number().int().min(1).max(10).optional().describe("How many systems to return, from 1 to 10. 5 if left out."),
});

/** search and fetch take exactly the inputs OpenAI documents, and declare what they return. */
const QUERY_INPUT = z.object({
  query: z.string().describe('Words to look for, for example "document OCR", "unit pricing" or "education".'),
});
const RESULTS_OUTPUT = z.object({
  results: z.array(z.object({ id: z.string(), title: z.string(), url: z.string() })),
});
const ID_INPUT = z.object({
  id: z.string().min(1).describe('An id from search: a system\'s id, "profile" or "resume".'),
});
const DOCUMENT_OUTPUT = z.object({
  id: z.string(),
  title: z.string(),
  text: z.string(),
  url: z.string(),
  metadata: z.record(z.string(), z.string()).optional(),
});

type Doc = { title: string; description: string; annotations: typeof READ_ONLY };

/** Each tool's schema and what it does; its title and description are in src/lib/mcp.ts. */
const REGISTER: Record<McpToolName, (server: McpServer, doc: Doc) => void> = {
  get_profile: (server, doc) => server.registerTool("get_profile", doc, () => structured(profile())),
  list_systems: (server, doc) =>
    server.registerTool("list_systems", { ...doc, inputSchema: LIST_INPUT }, ({ lane, status }) => structured(listSystems(lane, status))),
  get_system: (server, doc) =>
    server.registerTool("get_system", { ...doc, inputSchema: SYSTEM_INPUT }, ({ id }) => {
      const p = getProject(id);
      if (!p) return failed(`There is no system with the id "${id}". list_systems gives every id.`);
      return structured({ ...entryRecord(p), context: plain(p.context), metrics: p.metrics.map(figure) });
    }),
  search_work: (server, doc) =>
    server.registerTool("search_work", { ...doc, inputSchema: SEARCH_INPUT }, ({ query, limit }) => structured(searchWork(query.trim(), limit ?? 5))),
  get_resume: (server, doc) => server.registerTool("get_resume", doc, resume),
  search: (server, doc) =>
    server.registerTool("search", { ...doc, inputSchema: QUERY_INPUT, outputSchema: RESULTS_OUTPUT }, async ({ query }) => structured(await searchDocuments(query))),
  fetch: (server, doc) => server.registerTool("fetch", { ...doc, inputSchema: ID_INPUT, outputSchema: DOCUMENT_OUTPUT }, ({ id }) => fetchDocument(id)),
};

/** A new server for every request: the SDK serves one exchange per instance. */
function buildServer(): McpServer {
  const server = new McpServer(MCP_SERVER, {
    capabilities: MCP_CAPABILITIES,
    instructions: MCP_INSTRUCTIONS,
    supportedProtocolVersions: MCP_PROTOCOL_VERSIONS,
    cacheHints: { "tools/list": HOUR, "server/discover": HOUR },
    // The SDK's own diagnostics could quote a request; this Worker logs only its own line.
    logger: {},
    maxToolInputElements: 32,
  });
  for (const tool of MCP_TOOLS) REGISTER[tool.name](server, { title: tool.title, description: tool.description, annotations: READ_ONLY });
  return server;
}

const handler = createMcpHandler(buildServer, {
  legacy: "stateless",
  maxRequestBodySize: MAX_BODY_BYTES,
  logger: {},
  onerror: (err) => log({ event: "mcp_error", error: err.name }),
});

/* ── HTTP around it ──────────────────────────────────────────────────────── */

/** What a browser client may send. Any request header is fine: the server reads only its own. */
const ALLOW_HEADERS = "Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name, Last-Event-ID";
const HEADER_LIST = /^[A-Za-z0-9-]+(?:\s*,\s*[A-Za-z0-9-]+)*$/;

/** CORS preflight. GET and DELETE are allowed through so that a browser client gets a plain 405, not a CORS error. */
function preflight(request: Request): Response {
  const asked = request.headers.get("Access-Control-Request-Headers") ?? "";
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": asked.length <= 512 && HEADER_LIST.test(asked) ? asked : ALLOW_HEADERS,
      "Access-Control-Max-Age": "86400",
      Vary: "Access-Control-Request-Headers",
    },
  });
}

/** A JSON-RPC error that answers no particular request. */
function rpcError(status: number, code: number, message: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code, message } }), {
    status,
    headers: { "Content-Type": "application/json", ...extra },
  });
}

/** Every answer from /mcp: readable from any origin, never cached unless the SDK says otherwise, never sniffed. */
function finish(response: Response): Response {
  const out = new Response(response.body, response);
  out.headers.set("Access-Control-Allow-Origin", "*");
  out.headers.set("Access-Control-Expose-Headers", "Retry-After");
  out.headers.set("X-Content-Type-Options", "nosniff");
  if (!out.headers.has("Cache-Control")) out.headers.set("Cache-Control", "no-store");
  if (out.status === 405) out.headers.set("Allow", "POST, OPTIONS");
  return out;
}

const METHOD = /^[a-z]+(?:\/[a-zA-Z_]+)*$/;
const VERSION = /^\d{4}-\d{2}-\d{2}$/;
const TOOL_NAMES: ReadonlySet<string> = new Set(MCP_TOOLS.map((t) => t.name));

/** What a request was, for the log: the method, the tool and the protocol revision. Never an argument. */
function describe(request: Request, body: unknown) {
  const header = request.headers.get("MCP-Protocol-Version") ?? "";
  const out = { method: "none", tool: null as string | null, version: VERSION.test(header) ? header : null };
  if (Array.isArray(body)) return { ...out, method: "batch" };
  if (!isRecord(body)) return out;
  const method = typeof body.method === "string" && body.method.length <= 64 && METHOD.test(body.method) ? body.method : "other";
  const params = isRecord(body.params) ? body.params : {};
  const name = params.name;
  const tool = method === "tools/call" ? (typeof name === "string" && TOOL_NAMES.has(name) ? name : "unknown") : null;
  const offered = params.protocolVersion;
  const version = out.version ?? (method === "initialize" && typeof offered === "string" && VERSION.test(offered) ? offered : null);
  return { method, tool, version };
}

export async function handleMcp(request: Request, env: AppEnv): Promise<Response> {
  if (request.method === "OPTIONS") return preflight(request);
  const started = Date.now();
  if (!(await underLimit(env.MCP_LIMITER, `mcp:${clientKey(request.headers.get("CF-Connecting-IP"))}`))) {
    log({ event: "mcp", method: null, status: 429 });
    return finish(rpcError(429, 429, "Too many requests. Wait a minute and try again.", { "Retry-After": "60" }));
  }

  // The body is read here, under the cap, so the log can say what was asked; the SDK is handed
  // the parsed message and does not read it again. Anything else (a GET, a body that is not
  // JSON) goes to the SDK as it came, and it answers that itself.
  let body: unknown;
  let response: Response;
  if (request.method === "POST" && isJsonContentType(request.headers.get("Content-Type"))) {
    const bytes = await readCapped(request, MAX_BODY_BYTES);
    body = bytes === null ? undefined : parseJson(bytes);
    if (bytes === null) response = rpcError(413, -32000, `Payload Too Large: Request body must not exceed ${MAX_BODY_BYTES} bytes`);
    else if (body === undefined) response = rpcError(400, -32700, "Parse error: the request body is not valid JSON");
    else response = await handler.fetch(request, { parsedBody: body });
  } else {
    response = await handler.fetch(request);
  }

  log({ event: "mcp", ...describe(request, body), status: response.status, ms: Date.now() - started });
  return finish(response);
}
