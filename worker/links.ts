import { API_CATALOG_PATH, API_DOCS_PATH, OPENAPI_PATH } from "../src/lib/api-description";

/**
 * Link headers on the home page (RFC 8288): where an agent finds the site's machine-readable
 * files without reading the HTML. The API catalog comes first (RFC 9727, section 3), then the
 * APIs' description and docs, llms.txt, and the page in Markdown and as data, as the page's
 * <head> also lists them. Both the HTML and the Markdown answer carry them, a 304 included
 * (worker/markdown.ts, servePage).
 */
export const HOME_LINKS = [
  `<${API_CATALOG_PATH}>; rel="api-catalog"`,
  `<${OPENAPI_PATH}>; rel="service-desc"; type="application/json"`,
  `<${API_DOCS_PATH}>; rel="service-doc"; type="text/markdown"`,
  `</llms.txt>; rel="describedby"; type="text/plain"`,
  `</index.md>; rel="alternate"; type="text/markdown"`,
  `</ledger.json>; rel="alternate"; type="application/json"`,
].join(", ");
