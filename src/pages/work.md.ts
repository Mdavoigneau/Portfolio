import type { APIRoute } from "astro";
import { registerMarkdown } from "@/lib/ledger-text";

/** The register (/work/) as Markdown: /work.md */
export const GET: APIRoute = () =>
  new Response(registerMarkdown(), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
