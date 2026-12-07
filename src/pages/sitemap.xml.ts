import type { APIRoute } from "astro";
import { LEDGER } from "@/lib/projects";
import { DEMO_PAGES } from "@/lib/demos";
import { SITE } from "@/lib/site";

/** Every page a person can land on: the brief, the register, one page per system, the résumé, the full-page demos. */
export const GET: APIRoute = () => {
  const today = new Date().toISOString().slice(0, 10);
  const paths = [
    "/",
    "/work/",
    ...LEDGER.map((p) => `/work/${p.id}/`),
    "/resume", // Cloudflare serves resume.html here and redirects the .html form to it
    ...Object.values(DEMO_PAGES).map((d) => d.href),
  ];
  const urls = paths
    .map((p) => `  <url><loc>${SITE.url}${p}</loc><lastmod>${today}</lastmod></url>`)
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
};
