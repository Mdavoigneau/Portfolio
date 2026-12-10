import { API_CATALOG_PATH, API_CATALOG_TYPE, apiCatalog } from "../src/lib/api-description";
import { SITE } from "../src/lib/site";

/**
 * /.well-known/api-catalog (RFC 9727): where the site's APIs are, with links to their
 * description (/openapi.json), their docs (/api.md) and the agent's status (/api/health).
 * What it lists is in src/lib/api-description.ts.
 *
 * GET answers with the catalog, HEAD with its headers alone. The RFC asks that HEAD carry a
 * Link to the catalog with the api-catalog relation; GET carries it too.
 */

const BODY = JSON.stringify(apiCatalog(), null, 2);

export function serveCatalog(request: Request): Response {
  return new Response(request.method === "HEAD" ? null : BODY, {
    headers: {
      "Content-Type": API_CATALOG_TYPE,
      Link: `<${SITE.url}${API_CATALOG_PATH}>; rel="api-catalog"`,
      // As public/_headers gives the site's other machine-readable files: the Worker writes
      // this one, so those rules never reach it.
      "Cache-Control": "public, max-age=3600",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
