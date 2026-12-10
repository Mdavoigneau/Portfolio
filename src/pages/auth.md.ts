import type { APIRoute } from "astro";
import { authMarkdown } from "@/lib/api-description";

/** /auth.md: tells an agent that nothing here needs registration or credentials (src/lib/api-description.ts). */
export const GET: APIRoute = () =>
  new Response(authMarkdown(), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
