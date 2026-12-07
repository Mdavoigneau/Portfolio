import type { APIRoute, GetStaticPaths } from "astro";
import { LEDGER, getProject } from "@/lib/projects";
import { entryMarkdown } from "@/lib/ledger-text";

export const getStaticPaths: GetStaticPaths = () => LEDGER.map((p) => ({ params: { id: p.id } }));

/** Each system's page as Markdown: /work/<id>.md */
export const GET: APIRoute = ({ params }) => {
  const p = getProject(params.id ?? "");
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(entryMarkdown(p), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
};
