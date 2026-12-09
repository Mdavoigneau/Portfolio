import type { APIRoute } from "astro";
import { SITE } from "@/lib/site";

// Everything on the site is meant to be read, by people, search engines and agents alike.
// Only the agent endpoint is off limits: it costs tokens and answers nothing a page does not.
//
// Content-Signal (https://contentsignals.org/, IETF draft-romm-aipref-contentsignals) says what
// the pages may be used for once fetched: a search index (search), AI answers that read a page
// when someone asks a question (ai-input), and training models (ai-train). Search and AI answers
// are yes: the site exists to be found, by AI tools as much as by search engines. Training is
// no: a trained model gives no credit or link back, and keeps old details after a page changes.
// The line states a preference and blocks nothing. It only counts inside a User-agent group,
// so keep it under "User-agent: *".
//
// Disallow comes before Allow: crawlers that follow RFC 9309 take the longest matching rule,
// but some take the first, and with "Allow: /" first those would walk into /api/.
export const GET: APIRoute = () =>
  new Response(
    [
      "User-agent: *",
      "Content-Signal: ai-train=no, search=yes, ai-input=yes",
      "Disallow: /api/",
      "Allow: /",
      "",
      `Sitemap: ${SITE.url}/sitemap.xml`,
      `# Agents: ${SITE.url}/llms.txt lists a Markdown twin of every page.`,
      "",
    ].join("\n"),
    { headers: { "Content-Type": "text/plain; charset=utf-8" } }
  );
