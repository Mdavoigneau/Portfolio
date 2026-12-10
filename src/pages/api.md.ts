import type { APIRoute } from "astro";
import { apiMarkdown } from "@/lib/api-description";

/** The site's APIs in plain words: /api.md, the docs the API catalog links to. */
export const GET: APIRoute = () =>
  new Response(apiMarkdown(), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
