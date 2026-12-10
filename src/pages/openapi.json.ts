import { readFileSync } from "node:fs";
import type { APIRoute } from "astro";
import { descriptionProblems, openApi } from "@/lib/api-description";
import { ledgerJson } from "@/lib/ledger-text";

/**
 * The site's APIs in OpenAPI 3.1: /openapi.json. The build stops here when the description has
 * drifted from ledger.json or from the rate limit in wrangler.toml (src/lib/api-description.ts).
 */
export const GET: APIRoute = () => {
  const doc = openApi();
  const problems = descriptionProblems(doc, ledgerJson(), readFileSync("wrangler.toml", "utf8"));
  if (problems.length > 0) throw new Error(`/openapi.json no longer matches what it describes:\n- ${problems.join("\n- ")}`);
  return new Response(JSON.stringify(doc, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8" } });
};
