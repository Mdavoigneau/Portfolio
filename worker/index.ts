import { ASK_ENDPOINT, HEALTH_ENDPOINT } from "../src/lib/agent-contract";
import { API_CATALOG_PATH } from "../src/lib/api-description";
import { handleAsk, handleHealth } from "./ask";
import { serveCatalog } from "./catalog";
import type { AppEnv } from "./env";
import { fail, log } from "./http";
import { servePage } from "./markdown";

/**
 * The "ask the ledger" agent, Markdown for agents, and the API catalog.
 *
 * The site is static and served from ./dist by Workers Static Assets. This Worker only
 * sees /api/*, the page URLs and the API catalog (all through run_worker_first in
 * wrangler.toml), and requests that matched no file:
 *
 *   POST /api/ask      an AskRequest in, an AskResponse out (src/lib/agent-contract.ts)
 *   GET  /api/health   the mode the endpoint would run in, and the day's token count
 *   GET  /.well-known/api-catalog
 *                      the APIs above and /ledger.json, as an RFC 9727 catalog that links to
 *                      their description and docs (worker/catalog.ts); HEAD too
 *   a page             its Markdown twin when the Accept header asks for text/markdown,
 *                      otherwise the page itself (worker/markdown.ts). The home page also
 *                      names the machine-readable files in Link headers (worker/links.ts).
 *   anything else      handed back to the assets, which serve the site's 404 page
 *
 * Local dev:   npx wrangler dev            (copy .dev.vars.example to .dev.vars first)
 * Tests:       node worker/test/run.mjs
 * Typecheck:   npx tsc -p worker
 * Env types:   npx wrangler types worker/worker-configuration.d.ts --include-runtime=false --strict-vars=false
 */

export { TokenBudget } from "./budget";

const wrongMethod = (allow: string): Response => fail(405, "bad_request", `Use ${allow} for this endpoint.`, { Allow: allow });

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const { pathname } = new URL(request.url);
    try {
      if (pathname === ASK_ENDPOINT) {
        return request.method === "POST" ? await handleAsk(request, env, ctx) : wrongMethod("POST");
      }
      if (pathname === HEALTH_ENDPOINT) {
        return request.method === "GET" ? await handleHealth(request, env) : wrongMethod("GET");
      }
      if (pathname === API_CATALOG_PATH) {
        return request.method === "GET" || request.method === "HEAD" ? serveCatalog(request) : wrongMethod("GET, HEAD");
      }
    } catch (err) {
      // The error's name only: a message can quote the text that caused it.
      log({ event: "error", path: pathname, status: 500, error: err instanceof Error ? err.name : "unknown" });
      return fail(500, "upstream_error", "Something went wrong on my side. Try again shortly.");
    }
    return pathname.startsWith("/api/") ? env.ASSETS.fetch(request) : servePage(request, env);
  },
} satisfies ExportedHandler<AppEnv>;
