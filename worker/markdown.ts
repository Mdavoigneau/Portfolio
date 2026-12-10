import { CONTENT_SIGNAL } from "../src/lib/site";
import type { AppEnv } from "./env";
import { log } from "./http";
import { HOME_LINKS } from "./links";

/**
 * Markdown for agents. Every page has a Markdown twin built beside it (/index.md for the home
 * page, /work.md, /work/<id>.md, /resume.md). A request for a page whose Accept header asks for
 * text/markdown gets the twin at the page's own URL; any other request gets the page. HTML stays
 * the default: browsers never list text/markdown, and a client that sends no Accept header, or
 * only wildcards, gets HTML.
 *
 * Both answers carry Vary: Accept, so a cache keeps them apart. The Markdown one also carries
 * the twin's own address (Content-Location), the site's content signal and a rough token count
 * (x-markdown-tokens), as Cloudflare's Markdown for Agents does on the plans that have it.
 */

interface MediaRange {
  type: string;
  subtype: string;
  q: number;
}

/** The media ranges of an Accept header, with their weights. A malformed weight counts as 0. */
function mediaRanges(accept: string): MediaRange[] {
  const out: MediaRange[] = [];
  for (const part of accept.split(",")) {
    const [range = "", ...params] = part.split(";");
    const [type = "", subtype = ""] = range.trim().toLowerCase().split("/");
    if (type === "" || subtype === "") continue;
    let q = 1;
    for (const param of params) {
      const [key = "", raw = ""] = param.split("=");
      if (key.trim().toLowerCase() !== "q") continue;
      const n = Number(raw.trim());
      q = raw.trim() !== "" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
    }
    out.push({ type, subtype, q });
  }
  return out;
}

/** How much a client wants a type: the weight of the most specific range that covers it (RFC 9110, 12.5.1). */
function weight(ranges: MediaRange[], type: string, subtype: string): { q: number; named: boolean } {
  let rank = -1;
  let q = 0;
  for (const r of ranges) {
    const here = r.type === type && r.subtype === subtype ? 2 : r.type === type && r.subtype === "*" ? 1 : r.type === "*" && r.subtype === "*" ? 0 : -1;
    if (here > rank) {
      rank = here;
      q = r.q;
    }
  }
  return { q, named: rank === 2 };
}

/**
 * Markdown only when the client names text/markdown and wants it at least as much as text/html.
 * A wildcard never counts on its own, so curl's default and every browser get HTML.
 */
export function wantsMarkdown(accept: string | null): boolean {
  if (accept === null) return false;
  const ranges = mediaRanges(accept);
  const markdown = weight(ranges, "text", "markdown");
  return markdown.named && markdown.q > 0 && markdown.q >= weight(ranges, "text", "html").q;
}

/**
 * The twin of a page path: "/" is /index.md, and any other page drops its trailing slash and
 * adds .md (/work/ is /work.md, /work/<id>/ is /work/<id>.md). Null for a path that names a
 * file, such as /index.md or /resume.html.
 */
export function twinPath(pathname: string): string | null {
  if (pathname === "/") return "/index.md";
  const bare = pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const name = bare.slice(bare.lastIndexOf("/") + 1);
  return name === "" || name.includes(".") ? null : `${bare}.md`;
}

/** Adds Accept to a response's Vary header, keeping whatever it already varies on. */
function varyOnAccept(headers: Headers): void {
  const vary = headers.get("Vary")?.trim() ?? "";
  if (vary === "") headers.set("Vary", "Accept");
  else if (!vary.split(",").some((v) => ["accept", "*"].includes(v.trim().toLowerCase()))) headers.set("Vary", `${vary}, Accept`);
}

/** About four characters a token in English text: an estimate, which is all the header promises. */
const tokenEstimate = (text: string): number => Math.ceil(text.length / 4);

/**
 * The twin, answered at the page's URL. Null when the page has none, so the page is served.
 * It is fetched with GET even for HEAD, since the token count needs its text, and with the
 * request's own headers, so If-None-Match still earns a 304. Range and Accept-Encoding are left
 * out: the twin is read whole and as text.
 */
async function markdownTwin(request: Request, env: AppEnv, twin: string): Promise<Response | null> {
  const url = new URL(request.url);
  const page = url.pathname;
  url.pathname = twin;
  url.search = "";
  const ask = new Headers(request.headers);
  ask.delete("Range");
  ask.delete("Accept-Encoding");
  const file = await env.ASSETS.fetch(new Request(url, { method: "GET", headers: ask }));
  if (file.status !== 200 && file.status !== 304) return null;

  const headers = new Headers(file.headers);
  headers.set("Content-Type", "text/markdown; charset=utf-8");
  headers.set("Content-Location", twin);
  headers.set("Content-Signal", CONTENT_SIGNAL);
  varyOnAccept(headers);
  if (file.status === 304) return new Response(null, { status: 304, headers });

  const text = await file.text();
  const tokens = tokenEstimate(text);
  headers.set("x-markdown-tokens", String(tokens));
  headers.delete("Content-Length");
  headers.delete("Content-Encoding");
  log({ event: "markdown", path: page, status: 200, tokens });
  return new Response(request.method === "HEAD" ? null : text, { status: 200, headers });
}

/**
 * A page request: its Markdown twin when the request asks for one, otherwise the page itself.
 * Either answer for the home page also names the machine-readable files in Link headers
 * (worker/links.ts).
 */
export async function servePage(request: Request, env: AppEnv): Promise<Response> {
  const { pathname } = new URL(request.url);
  const twin = request.method === "GET" || request.method === "HEAD" ? twinPath(pathname) : null;
  if (twin === null) return env.ASSETS.fetch(request);
  let out = wantsMarkdown(request.headers.get("Accept")) ? await markdownTwin(request, env, twin) : null;
  if (out === null) {
    const page = await env.ASSETS.fetch(request);
    out = new Response(page.body, { status: page.status, statusText: page.statusText, headers: page.headers });
    varyOnAccept(out.headers);
  }
  if (pathname === "/") out.headers.set("Link", HOME_LINKS);
  return out;
}
