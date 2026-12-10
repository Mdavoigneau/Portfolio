import { ASK_ENDPOINT } from "../src/lib/agent-contract";
import { handleAsk, handleHealth } from "./ask";
import type { AppEnv } from "./env";
import { fail, log } from "./http";
import { servePage } from "./markdown";

/**
 * The "ask the ledger" agent, and Markdown for agents.
 *
 * The site is static and served from ./dist by Workers Static Assets. This Worker only
 * sees /api/*, the page URLs (both through run_worker_first in wrangler.toml) and requests
 * that matched no file:
 *
 *   POST /api/ask      an AskRequest in, an AskResponse out (src/lib/agent-contract.ts)
 *   GET  /api/health   the mode the endpoint would run in, and the day's token count
 *   a page             its Markdown twin when the Accept header asks for text/markdown,
 *                      otherwise the page itself (worker/markdown.ts)
 *   anything else      handed back to the assets, which serve the site's 404 page
 *
 * Local dev:   npx wrangler dev            (copy .dev.vars.example to .dev.vars first)
 * Tests:       node worker/test/run.mjs
 * Typecheck:   npx tsc -p worker
 * Env types:   npx wrangler types worker/worker-configuration.d.ts --include-runtime=false --strict-vars=false
 */

export { TokenBudget } from "./budget";

const HEALTH_ENDPOINT = "/api/health";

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
    } catch (err) {
      // The error's name only: a message can quote the text that caused it.
      log({ event: "error", path: pathname, status: 500, error: err instanceof Error ? err.name : "unknown" });
      return fail(500, "upstream_error", "Something went wrong on my side. Try again shortly.");
    }
    return pathname.startsWith("/api/") ? env.ASSETS.fetch(request) : servePage(request, env);
  },
} satisfies ExportedHandler<AppEnv>;
