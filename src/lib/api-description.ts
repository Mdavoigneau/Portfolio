import { ASK_ENDPOINT, ASK_ERRORS, HEALTH_ENDPOINT, LIMITS, OFFLINE_REASONS } from "./agent-contract";
import {
  MCP_PATH,
  MCP_PROTOCOL_VERSIONS,
  MCP_REQUESTS_PER_MINUTE,
  MCP_TOOLS,
  SERVER_CARD_PATH,
  SERVER_CARD_TYPE,
  WELL_KNOWN_SERVER_CARD_PATH,
} from "./mcp";
import { LANES, LEDGER, PROVENANCE_LABEL, STATUS_LABEL } from "./projects";
import { CONTENT_SIGNAL, SITE } from "./site";

/**
 * The site's APIs, described three ways from this file and the contract (agent-contract.ts), so
 * no description can disagree with another or with what the Worker accepts:
 *
 *   /.well-known/api-catalog   the RFC 9727 catalog: each API, with links to its description
 *                              and its docs. The Worker serves it (worker/catalog.ts).
 *   /openapi.json              OpenAPI 3.1, for machines (src/pages/openapi.json.ts)
 *   /api.md                    the same in plain words (src/pages/api.md.ts)
 *
 * The MCP server (/mcp) is described by its server card instead, which the Worker writes from
 * src/lib/mcp.ts (worker/card.ts); the catalog links to it and /api.md describes it.
 *
 * And /auth.md (src/pages/auth.md.ts), which tells an agent that nothing here needs
 * registration or credentials, and that /api/ask is not for agents.
 *
 * The build stops when the description no longer matches ledger.json or wrangler.toml
 * (descriptionProblems, at the end).
 */

export const API_CATALOG_PATH = "/.well-known/api-catalog";
/** RFC 9727, section 4.2: a Linkset, with the profile that marks it as an API catalog. */
export const API_CATALOG_TYPE = 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"';
export const OPENAPI_PATH = "/openapi.json";
export const API_DOCS_PATH = "/api.md";
export const AUTH_MD_PATH = "/auth.md";
const LEDGER_JSON_PATH = "/ledger.json";
/** Per client address, on /api/ask and, counted apart, on /api/health. [[ratelimits]] in wrangler.toml sets it. */
const REQUESTS_PER_MINUTE = 8;

const url = (path: string) => `${SITE.url}${path}`;

const LEDGER_WHAT =
  "The whole ledger in one JSON file: who I am, the headline numbers, and every system with what it does, its status, its figures and where each figure came from.";
const AGENT_WHAT =
  "The agent behind the ask boxes on this site. It picks ledger entries and quotes passages from them, and the page checks each quote against the entry before showing it, so the model never writes the evidence.";
const AGENT_LIMITS = `It serves this site's own pages: a request needs a Cloudflare Turnstile token from the widget on a ${SITE.site} page, a browser on another site is refused, and each client may send ${REQUESTS_PER_MINUTE} requests a minute. Once the day's token budget is spent, keyword matching answers until 00:00 UTC.`;
const HEALTH_WHAT =
  "Whether a question would reach the model right now, and if not, why; whether /api/ask wants a Turnstile token; and the tokens spent today against the daily budget, which resets at 00:00 UTC.";

/* ── the catalog ─────────────────────────────────────────────────────────── */

/**
 * /.well-known/api-catalog: one Linkset entry per API, each with its description and docs, and
 * the agent with its status. The MCP server's description is its server card.
 */
export function apiCatalog() {
  const docs = { "service-doc": [{ href: url(API_DOCS_PATH), type: "text/markdown" }] };
  const described = { "service-desc": [{ href: url(OPENAPI_PATH), type: "application/json" }], ...docs };
  return {
    linkset: [
      { anchor: url(LEDGER_JSON_PATH), ...described },
      { anchor: url(MCP_PATH), "service-desc": [{ href: url(SERVER_CARD_PATH), type: SERVER_CARD_TYPE }], ...docs },
      { anchor: url(ASK_ENDPOINT), ...described, status: [{ href: url(HEALTH_ENDPOINT), type: "application/json" }] },
    ],
  };
}

/* ── OpenAPI ─────────────────────────────────────────────────────────────── */

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object) => ({ "application/json": { schema } });
const text = (description: string, more: object = {}) => ({ type: "string", description, ...more });
const list = (items: object, description: string) => ({ type: "array", description, items });
const count = (description: string) => ({ type: "integer", minimum: 0, description });
const flag = (description: string) => ({ type: "boolean", description });
const mode = (description: string) => ({ type: "string", enum: ["model", "offline"], description });
/** Two shapes that the field "kind" tells apart. */
const either = (brief: string, project: string) => ({
  oneOf: [ref(brief), ref(project)],
  discriminator: { propertyName: "kind", mapping: { brief: ref(brief).$ref, project: ref(project).$ref } },
});
/** "code: label; code: label", for a field whose values are codes */
const codes = (labels: Record<string, string>) =>
  Object.entries(labels)
    .map(([code, label]) => `${code}: ${label.replaceAll(" · ", ", ").toLowerCase()}`)
    .join("; ");

/** An object whose properties are all required, except the ones named optional. */
function object<P extends Record<string, object>>(properties: P, { description, optional = [] }: { description?: string; optional?: string[] } = {}) {
  return {
    type: "object",
    ...(description ? { description } : {}),
    required: Object.keys(properties).filter((k) => !optional.includes(k)),
    properties,
  };
}

const TOKEN = text(`A Cloudflare Turnstile token from the widget on a ${SITE.site} page. Required while /api/health says challenge is true.`, {
  maxLength: LIMITS.tokenChars,
});
const RESETS_AT = text("The next 00:00 UTC, when the count starts again", { format: "date-time" });

const SCHEMAS = {
  Ledger: object(
    {
      person: object(
        {
          name: text("Full name"),
          role: text("What I do"),
          location: text("City and country"),
          site: text("This site", { format: "uri" }),
          email: text("Email address", { format: "email" }),
          linkedin: text("LinkedIn profile", { format: "uri" }),
          github: text("This site's source code", { format: "uri" }),
        },
        { description: "Who I am and where to reach me" }
      ),
      headline: text("The one-line pitch"),
      numbers: list(object({ value: text("The figure"), label: text("What it counts") }), "The headline numbers, computed from the entries"),
      provenance: { type: "object", description: "What each provenance code means", additionalProperties: { type: "string" } },
      lanes: list(object({ id: ref("Lane"), title: text("The kind of work"), blurb: text("What it takes in") }), "The kinds of work, in the register's order"),
      entries: list(ref("Entry"), "Every system, one entry each"),
    },
    { description: "Who I am, the headline numbers, the kinds of work, and every system" }
  ),
  Entry: object({
    id: { ...ref("LedgerId"), description: "Its id: its page is /work/<id>/, and /api/ask takes it as projectId" },
    url: text("Its page", { format: "uri" }),
    markdown: text("Its page as Markdown", { format: "uri" }),
    title: text("Its name"),
    context: text("Who it was for, unnamed, and which team"),
    lane: { ...ref("Lane"), description: "The kind of work" },
    status: { type: "string", enum: Object.keys(STATUS_LABEL), description: codes(STATUS_LABEL) },
    statusLabel: text("The status in words"),
    shipped: text("YYYY-MM: the month it shipped (prod), was built (ready) or was started (dev)"),
    summary: text("What it does, in everyday words"),
    detail: text("What it does, in full"),
    note: text("How it is built, and what made it hard"),
    stack: list({ type: "string" }, "What it is built with"),
    metrics: list(ref("Metric"), "Its figures, the headline first"),
    tags: list({ type: "string" }, "The skills it shows, as short labels"),
    miniature: flag("Whether its page has a working miniature, on made-up data"),
    website: { type: ["string", "null"], format: "uri", description: "Its own website, if it has one" },
  }),
  Metric: object({
    label: text("The figure, in words"),
    provenance: { type: "string", enum: Object.keys(PROVENANCE_LABEL), description: `Where the figure came from. ${codes(PROVENANCE_LABEL)}` },
  }),
  LedgerId: { type: "string", enum: LEDGER.map((p) => p.id), description: "An entry's id in the ledger" },
  Lane: { type: "string", enum: LANES.map((l) => l.id), description: "A kind of work" },

  AskRequest: either("BriefRequest", "ProjectRequest"),
  BriefRequest: object(
    {
      kind: { const: "brief" },
      text: text("Who is reading, in their own words: a role, a team or a pasted job ad", { minLength: 1, maxLength: LIMITS.briefChars }),
      token: TOKEN,
    },
    { description: "Ask for a brief written for whoever is reading", optional: ["token"] }
  ),
  ProjectRequest: object(
    {
      kind: { const: "project" },
      projectId: { ...ref("LedgerId"), description: "The system the question is about" },
      text: text("The question", { minLength: 1, maxLength: LIMITS.questionChars }),
      token: TOKEN,
    },
    { description: "Ask a question about one system", optional: ["token"] }
  ),
  AskAnswer: object({ ok: { const: true }, answer: either("BriefAnswer", "ProjectAnswer"), meta: ref("AskMeta") }),
  BriefAnswer: object({
    kind: { const: "brief" },
    onTopic: flag("False when the text is not about hiring, my work or my skills"),
    reader: text("Who the brief is for, restated in a few words"),
    headline: text("One or two sentences in the first person"),
    evidence: list(ref("Evidence"), "The entries that back the headline"),
    followups: list({ type: "string" }, "Questions worth asking next"),
  }),
  Evidence: object({
    id: ref("LedgerId"),
    quotes: list({ type: "string" }, "Passages copied word for word from the entry's summary, detail or note"),
  }),
  ProjectAnswer: object(
    {
      kind: { const: "project" },
      onTopic: flag("False when the question is not about this system"),
      answer: text("The answer, from this entry alone"),
      quotes: list({ type: "string" }, "Passages from the entry that back the answer"),
      related: list(ref("LedgerId"), "Other entries worth opening"),
      call: ref("ToolCall"),
    },
    { optional: ["call"] }
  ),
  ToolCall: object(
    { tool: text("The tool's name"), args: { type: "object", description: "Its arguments, by name", additionalProperties: { type: "string" } } },
    { description: "An action on the page's working miniature, only when the visitor asked for one there. The page checks it before anything changes." }
  ),
  AskMeta: object(
    {
      mode: mode("model: the model wrote the answer; offline: keyword matching or a hand-written starter did"),
      reason: { type: "string", enum: [...OFFLINE_REASONS], description: "Why the model was not used, when it was not" },
      model: { type: ["string", "null"], description: "The model that wrote the answer, or null" },
      tokens: count("Tokens this answer cost"),
      usedToday: count("Tokens spent since 00:00 UTC"),
      budget: count("The daily token ceiling"),
      resetsAt: RESETS_AT,
    },
    { optional: ["reason"] }
  ),
  AskError: object({ ok: { const: false }, error: { type: "string", enum: [...ASK_ERRORS] }, message: text("What went wrong, in a sentence") }),
  Health: object(
    {
      ok: { const: true },
      mode: mode("model: a question would reach the model; offline: keyword matching would answer it"),
      reason: { type: "string", enum: OFFLINE_REASONS.filter((r) => r !== "upstream_failed"), description: "Why a question would not reach the model" },
      model: text("The model a question would go to"),
      challenge: flag("Whether /api/ask wants a Turnstile token"),
      usedToday: count("Tokens spent since 00:00 UTC"),
      budget: count("The daily token ceiling"),
      resetsAt: RESETS_AT,
    },
    { optional: ["reason"] }
  ),
};

/** /openapi.json */
export function openApi() {
  const refused = (description: string) => ({ description, content: json(ref("AskError")) });
  const limited = {
    ...refused(`More than ${REQUESTS_PER_MINUTE} requests in a minute from this client (rate_limited)`),
    headers: { "Retry-After": { description: "Seconds to wait", schema: { type: "integer" } } },
  };
  const failed = refused("Something failed on the server (upstream_error)");
  return {
    openapi: "3.1.0",
    info: {
      title: `${SITE.site} API`,
      version: "1.0.0",
      summary: "The ledger of systems I have built, and the agent that answers questions about it",
      description: [`GET ${LEDGER_JSON_PATH}: ${LEDGER_WHAT}`, `POST ${ASK_ENDPOINT}: ${AGENT_WHAT} ${AGENT_LIMITS}`, `GET ${HEALTH_ENDPOINT}: ${HEALTH_WHAT}`].join("\n\n"),
      contact: { name: SITE.name, url: SITE.url },
    },
    servers: [{ url: SITE.url }],
    externalDocs: { description: "The same, in plain words", url: url(API_DOCS_PATH) },
    paths: {
      [LEDGER_JSON_PATH]: {
        get: {
          operationId: "getLedger",
          summary: "Every system I have built",
          description: `${LEDGER_WHAT} A static file: no key, open to any origin, cached for an hour.`,
          responses: { "200": { description: "The ledger", content: json(ref("Ledger")) } },
        },
      },
      [ASK_ENDPOINT]: {
        post: {
          operationId: "ask",
          summary: "Ask the agent about the ledger",
          description: `${AGENT_WHAT}\n\n${AGENT_LIMITS}`,
          requestBody: { required: true, content: json(ref("AskRequest")) },
          responses: {
            "200": { description: "An answer. meta.mode says whether the model wrote it or keyword matching did.", content: json(ref("AskAnswer")) },
            "400": refused("The body is not a valid request (bad_request)"),
            "403": refused("Sent from another site's page (bad_request), or without a valid Turnstile token (challenge_failed)"),
            "413": refused("The body, or its text, is over the limit (bad_request)"),
            "415": refused("Not sent as application/json (bad_request)"),
            "429": limited,
            "500": failed,
          },
        },
      },
      [HEALTH_ENDPOINT]: {
        get: {
          operationId: "getHealth",
          summary: "The agent's mode and today's token count",
          description: HEALTH_WHAT,
          responses: { "200": { description: "The agent's state", content: json(ref("Health")) }, "429": limited, "500": failed },
        },
      },
    },
    components: { schemas: SCHEMAS },
  };
}

/* ── the same in plain words ─────────────────────────────────────────────── */

const MCP_WHAT = `The ledger as read-only tools for Claude or any other MCP client. Add ${url(MCP_PATH)} to one as a custom connector (a remote MCP server, no authentication) and ask it about the work. In ChatGPT, a Business or Enterprise workspace admin adds it: OpenAI offers custom MCP servers only on those plans. The server never calls a model: the assistant you connect it to does the reasoning, and the server only reads the ledger.`;
const MCP_LIMITS = `No sign-in, no key, open to any origin, and ${MCP_REQUESTS_PER_MINUTE} requests a minute per client.`;
/** "a, b and c" */
const and = (items: readonly string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`);

/** The MCP section of /api.md: what it is, its tools, how it talks, and an example. */
function mcpMarkdown(): string[] {
  const [modern = "", ...legacy] = MCP_PROTOCOL_VERSIONS;
  const meta = { "io.modelcontextprotocol/protocolVersion": modern, "io.modelcontextprotocol/clientCapabilities": {} };
  const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_work", arguments: { query: "OCR" }, _meta: meta } };
  return [
    `## The MCP server: POST ${MCP_PATH}`,
    "",
    MCP_WHAT,
    "",
    MCP_LIMITS,
    "",
    "Its tools:",
    "",
    ...MCP_TOOLS.map((t) => `- \`${t.name}\`: ${t.description}`),
    "",
    `It speaks Streamable HTTP and keeps no sessions: protocol ${modern}, where a client needs no handshake (start with \`server/discover\`, or call a tool), and ${and(legacy)} through the initialize handshake. Its server card is at ${url(SERVER_CARD_PATH)}, and at ${url(WELL_KNOWN_SERVER_CARD_PATH)}, where a first draft of the spec put it.`,
    "",
    "```sh",
    `curl ${url(MCP_PATH)} \\`,
    "  -H 'Content-Type: application/json' \\",
    "  -H 'Accept: application/json, text/event-stream' \\",
    `  -H 'MCP-Protocol-Version: ${modern}' \\`,
    "  -H 'Mcp-Method: tools/call' -H 'Mcp-Name: search_work' \\",
    `  -d '${JSON.stringify(call)}'`,
    "```",
    "",
  ];
}

/** /api.md */
export function apiMarkdown(): string {
  const sample = LEDGER.some((p) => p.id === "team-planner") ? "team-planner" : (LEDGER[0]?.id ?? "");
  return [
    `# The ${SITE.site} API`,
    "",
    `A public JSON file, an MCP server any AI assistant can connect to, and the agent behind this site's ask boxes with its status. The file and the agent are described in OpenAPI 3.1 at ${url(OPENAPI_PATH)}, the MCP server by its server card, and the API catalog at ${url(API_CATALOG_PATH)} (RFC 9727) links to all of them. Nothing here needs a key or registration: ${url(AUTH_MD_PATH)} says what is open to agents.`,
    "",
    `## The ledger: GET ${LEDGER_JSON_PATH}`,
    "",
    `${LEDGER_WHAT} A static file: no key, open to any origin, cached for an hour.`,
    "",
    "```sh",
    `curl ${url(LEDGER_JSON_PATH)}`,
    "```",
    "",
    `Every page reads as Markdown too: add \`.md\` to its URL without the trailing slash, or ask for \`Accept: text/markdown\`. ${url("/llms.txt")} lists them all.`,
    "",
    ...mcpMarkdown(),
    `## The agent: POST ${ASK_ENDPOINT}`,
    "",
    AGENT_WHAT,
    "",
    AGENT_LIMITS,
    "",
    "Send JSON, one of:",
    "",
    `- \`{"kind": "brief", "text": "...", "token": "..."}\`: who is reading, in up to ${LIMITS.briefChars} characters. The answer is a brief: a headline and the entries that back it.`,
    `- \`{"kind": "project", "projectId": "${sample}", "text": "...", "token": "..."}\`: a question about one system, in up to ${LIMITS.questionChars} characters. projectId is an entry's id in the ledger.`,
    "",
    `The reply is \`{"ok": true, "answer": {...}, "meta": {...}}\`. \`meta.mode\` says whether the model wrote the answer (\`model\`) or keyword matching did (\`offline\`), and \`meta.reason\` says why the model was not used, when it was not. A refusal is \`{"ok": false, "error": "...", "message": "..."}\`, with status 400, 403, 413, 415, 429 or 500.`,
    "",
    `## The agent's status: GET ${HEALTH_ENDPOINT}`,
    "",
    HEALTH_WHAT,
    "",
    "```sh",
    `curl ${url(HEALTH_ENDPOINT)}`,
    "```",
    "",
  ].join("\n");
}

/**
 * /auth.md (https://workos.com/auth-md): how an agent registers here, which it never needs to.
 * Nothing on the site sits behind a sign-in, so there is no OAuth server or protected resource
 * metadata to point to. The page is self-contained instead: who it is for, that there is no
 * registration, what is open, what is not for agents, and that no credential is used.
 */
export function authMarkdown(): string {
  return [
    `# ${SITE.site} auth.md`,
    "",
    "You are an agent. This site needs no registration and issues no credentials. Everything an agent can use here is public and read-only, so read it without signing in.",
    "",
    "## Who this is for",
    "",
    `Any agent reading ${SITE.site}, the portfolio of ${SITE.name}, ${SITE.role} in ${SITE.location}, whether it works for a person or on its own.`,
    "",
    "## Registration",
    "",
    "None. There is no account to create, no identity to assert and no token to exchange: this site has no OAuth authorization server, no protected resource metadata and no registration endpoint. Don't try to register.",
    "",
    "## What you can read without credentials",
    "",
    `- ${url("/llms.txt")}: every page, with a line on each`,
    `- ${url(LEDGER_JSON_PATH)}: every system as data, with its figures and where each figure came from`,
    "- Any page as Markdown: add `.md` to its URL without the trailing slash, or ask for it with `Accept: text/markdown`",
    `- ${url(MCP_PATH)}: the MCP server, read-only tools over the ledger for any MCP client; connect with no authentication, ${MCP_REQUESTS_PER_MINUTE} requests a minute per client. Its server card is ${url(SERVER_CARD_PATH)}`,
    `- ${url(API_CATALOG_PATH)}, ${url(OPENAPI_PATH)} and ${url(API_DOCS_PATH)}: the APIs, described for machines and in plain words`,
    `- ${url(HEALTH_ENDPOINT)}: the agent's status, ${REQUESTS_PER_MINUTE} requests a minute per client`,
    "",
    "## What is not for agents",
    "",
    `POST ${url(ASK_ENDPOINT)} is the agent behind the ask boxes. ${AGENT_LIMITS} No credential opens it to an agent. Read ${url(LEDGER_JSON_PATH)} or the Markdown pages instead: they hold everything it answers from.`,
    "",
    "## Credentials",
    "",
    "None are issued and none are needed. Don't send keys or tokens: an Authorization header is ignored.",
    "",
    "## Using what you read",
    "",
    `Answering a question with these pages, or finding them in search, is welcome. Training a model on them is not: robots.txt says \`Content-Signal: ${CONTENT_SIGNAL}\`. When you quote a figure, say where it came from: the ledger gives the source of each one.`,
    "",
  ].join("\n");
}

/* ── the build's check ───────────────────────────────────────────────────── */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A [[ratelimits]] block's limit and period, found by its binding name. */
function rateLimit(wranglerToml: string, name: string): { limit: string; period: string } | null {
  const block = new RegExp(`\\[\\[ratelimits\\]\\]\\s*name\\s*=\\s*"${name}"[^\\[]*\\[ratelimits\\.simple\\]\\s*limit\\s*=\\s*(\\d+)\\s*period\\s*=\\s*(\\d+)`).exec(wranglerToml);
  return block?.[1] && block[2] ? { limit: block[1], period: block[2] } : null;
}

/**
 * What no longer matches, if anything: a $ref to a schema that is not there, a field of
 * ledger.json the description leaves out (or describes but the file lacks), or a rate limit
 * other than wrangler.toml's. src/pages/openapi.json.ts stops the build on any of them.
 */
export function descriptionProblems(doc: object, ledger: unknown, wranglerToml: string): string[] {
  const problems: string[] = [];

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (isRecord(node)) {
      for (const [key, value] of Object.entries(node)) {
        if (key === "$ref" && !(typeof value === "string" && value.replace("#/components/schemas/", "") in SCHEMAS)) problems.push(`${String(value)} is not a schema`);
        walk(value);
      }
    }
  };
  walk(doc);

  /** The fields found across the samples are the ones described, and a required one is in every sample. */
  const fields = (what: string, samples: unknown[], schema: { properties: object; required: string[] }) => {
    const records = samples.filter(isRecord);
    if (records.length === 0 || records.length !== samples.length) {
      problems.push(`${what} is not an object in ledger.json`);
      return;
    }
    const found = new Set(records.flatMap((r) => Object.keys(r)));
    const described = Object.keys(schema.properties);
    const undescribed = [...found].filter((k) => !described.includes(k));
    const absent = described.filter((k) => !found.has(k));
    const sometimes = schema.required.filter((k) => found.has(k) && records.some((r) => !(k in r)));
    if (undescribed.length > 0) problems.push(`${what}: ${undescribed.join(", ")} not described`);
    if (absent.length > 0) problems.push(`${what}: ${absent.join(", ")} described but not in ledger.json`);
    if (sometimes.length > 0) problems.push(`${what}: ${sometimes.join(", ")} described as required but missing from some`);
  };
  const top = isRecord(ledger) ? ledger : {};
  const entries: unknown[] = Array.isArray(top.entries) ? top.entries : [];
  fields("ledger.json", [top], SCHEMAS.Ledger);
  fields("person", [top.person], SCHEMAS.Ledger.properties.person);
  fields("an entry", entries, SCHEMAS.Entry);
  fields("a metric", entries.flatMap((e) => (isRecord(e) && Array.isArray(e.metrics) ? e.metrics : [])), SCHEMAS.Metric);

  const limits: [string, number, string][] = [
    ["ASK_LIMITER", REQUESTS_PER_MINUTE, ASK_ENDPOINT],
    ["MCP_LIMITER", MCP_REQUESTS_PER_MINUTE, MCP_PATH],
  ];
  for (const [name, perMinute, path] of limits) {
    const set = rateLimit(wranglerToml, name);
    if (set?.limit !== String(perMinute) || set.period !== "60") {
      problems.push(`the text says ${perMinute} requests a minute on ${path}, and wrangler.toml's ${name} does not`);
    }
  }
  return problems;
}
