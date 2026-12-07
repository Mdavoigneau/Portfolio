import type { APIRoute } from "astro";
import { SITE } from "@/lib/site";

// Everything on the site is meant to be read, by people, search engines and agents alike.
// Only the agent endpoint is off limits: it costs tokens and answers nothing a page does not.
export const GET: APIRoute = () =>
  new Response(
    [
      "User-agent: *",
      "Allow: /",
      "Disallow: /api/",
      "",
      `Sitemap: ${SITE.url}/sitemap.xml`,
      `# Agents: ${SITE.url}/llms.txt lists a Markdown twin of every page.`,
      "",
    ].join("\n"),
    { headers: { "Content-Type": "text/plain; charset=utf-8" } }
  );
