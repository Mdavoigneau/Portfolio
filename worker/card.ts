import { API_DOCS_PATH } from "../src/lib/api-description";
import { MCP_CAPABILITIES, MCP_PATH, MCP_PROTOCOL_VERSIONS, MCP_SERVER, SERVER_CARD_TYPE } from "../src/lib/mcp";
import { SITE } from "../src/lib/site";
import { clientKey, type AppEnv } from "./env";
import { fail, underLimit } from "./http";

/**
 * The MCP server's card: what a client can know about /mcp before connecting to it. Served at
 * /mcp/server-card, where the final spec (SEP-2127) puts it, and at
 * /.well-known/mcp/server-card.json, where its first draft did and where isitagentready.com
 * still looks.
 *
 * One document serves both. It carries every field the final schema requires, and beside them
 * the ones the first draft required (serverInfo, transport, capabilities, protocolVersion). The
 * final schema leaves its objects open, so the extra fields break neither reading.
 */

const SCHEMA = "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json";

export function serverCard() {
  return {
    $schema: SCHEMA,
    name: MCP_SERVER.name,
    version: MCP_SERVER.version,
    title: MCP_SERVER.title,
    description: MCP_SERVER.description,
    websiteUrl: MCP_SERVER.websiteUrl,
    repository: { url: SITE.github, source: "github", subfolder: "worker" },
    icons: MCP_SERVER.icons,
    remotes: [{ type: "streamable-http", url: `${SITE.url}${MCP_PATH}`, supportedProtocolVersions: MCP_PROTOCOL_VERSIONS }],
    // The first draft's fields. Its protocolVersion holds one revision: the newest 2025-era
    // one, which a client written to that draft can speak. remotes lists them all.
    serverInfo: { name: MCP_SERVER.name, title: MCP_SERVER.title, version: MCP_SERVER.version },
    protocolVersion: MCP_PROTOCOL_VERSIONS.find((v) => v.startsWith("2025-")) ?? MCP_PROTOCOL_VERSIONS[0],
    documentationUrl: `${SITE.url}${API_DOCS_PATH}`,
    transport: { type: "streamable-http", endpoint: MCP_PATH },
    capabilities: MCP_CAPABILITIES,
  };
}

const BODY = JSON.stringify(serverCard(), null, 2);

/** FNV-1a over the body: the card changes only with a deploy, so a short hash tells versions apart. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const ETAG = `"${fnv1a(BODY)}"`;

const matches = (ifNoneMatch: string | null): boolean =>
  ifNoneMatch !== null && ifNoneMatch.split(",").some((tag) => {
    const t = tag.trim();
    return t === "*" || t === ETAG || t === `W/${ETAG}`;
  });

/** CORS preflight for the card: a browser that revalidates sends If-None-Match, which needs one. */
function preflight(): Response {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD",
      "Access-Control-Allow-Headers": "Content-Type, If-None-Match",
      "Access-Control-Max-Age": "86400",
    },
  });
}

/**
 * GET or HEAD. The first draft requires application/json at the .well-known address; the final
 * spec's address answers in the card's own media type. Both may be cached for an hour and
 * revalidated with the ETag.
 */
function serve(request: Request, wellKnown: boolean): Response {
  const headers = {
    "Content-Type": wellKnown ? "application/json" : SERVER_CARD_TYPE,
    "Cache-Control": "public, max-age=3600",
    ETag: ETAG,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": "ETag",
    "X-Content-Type-Options": "nosniff",
  };
  if (matches(request.headers.get("If-None-Match"))) return new Response(null, { status: 304, headers });
  return new Response(request.method === "HEAD" ? null : BODY, { headers });
}

const OPEN = { "Access-Control-Allow-Origin": "*" };

/** The card, at either address: GET and HEAD, under the same per-client limit as /mcp, counted apart. */
export async function handleServerCard(request: Request, env: AppEnv, wellKnown: boolean): Promise<Response> {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET" && request.method !== "HEAD") {
    return fail(405, "bad_request", "Use GET or HEAD for the server card.", { ...OPEN, Allow: "GET, HEAD" });
  }
  if (!(await underLimit(env.MCP_LIMITER, `card:${clientKey(request.headers.get("CF-Connecting-IP"))}`))) {
    return fail(429, "rate_limited", "Too many requests. Wait a minute and try again.", { ...OPEN, "Retry-After": "60" });
  }
  return serve(request, wellKnown);
}
