import type { APIRoute } from "astro";
import { siteMarkdown } from "@/lib/ledger-text";

/** The home page as Markdown, for agents and anything else that reads faster without HTML. */
export const GET: APIRoute = () =>
  new Response(siteMarkdown(), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
