import type { APIRoute } from "astro";
import { CONTENT_SIGNAL, SITE } from "@/lib/site";

// Everything on the site is meant to be read, by people, search engines and agents alike.
// Only the agent endpoint is off limits: it costs tokens and answers nothing a page does not.
//
// Content-Signal (https://contentsignals.org/, IETF draft-romm-aipref-contentsignals) says what
// the pages may be used for once fetched. The values, and why, are at CONTENT_SIGNAL in
// site.ts. The line only counts inside a User-agent group, so keep it under "User-agent: *".
//
// Disallow comes before Allow: crawlers that follow RFC 9309 take the longest matching rule,
// but some take the first, and with "Allow: /" first those would walk into /api/.
export const GET: APIRoute = () =>
  new Response(
    [
      "User-agent: *",
      `Content-Signal: ${CONTENT_SIGNAL}`,
      "Disallow: /api/",
      "Allow: /",
      "",
      `Sitemap: ${SITE.url}/sitemap.xml`,
      `# Agents: ${SITE.url}/llms.txt lists a Markdown twin of every page.`,
      "",
    ].join("\n"),
    { headers: { "Content-Type": "text/plain; charset=utf-8" } }
  );
