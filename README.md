# Matteo Davoigneau

AI and software engineer in Sydney. I build AI and automation that teams actually use,
end-to-end: from the front-end through to the infrastructure it runs on, the typed APIs in
between, and the parts that keep data trustworthy (auth, audit logging, encrypted backups,
human-review gates).

I work from first principles, care about craft and precision, and like owning a product
surface from the design system down to the deploy. Off the clock I invest in equities and
derivatives, and build the tools I wish existed.

- **Site:** https://davoigneau.com
- **Email:** matteo.davoigneau@gmail.com
- **Location:** Sydney, Australia

## This repository

The source of my portfolio site. Everything reads from one typed project ledger
(`src/lib/projects.ts`), so the headline numbers, the register, each system's page, the
Markdown twins and the text the agent reads cannot drift apart. Several projects open a
working miniature on synthetic data.

### How it is put together

- **Static pages** (Astro 7). The brief (`/`), the register (`/work/`) and one page per
  system (`/work/<id>/`) are prerendered to HTML. React is used only for islands: the ask
  boxes, the brief that reprints when someone asks, and the miniatures, each its own lazy chunk.
- **One Worker** (`worker/`). It answers `POST /api/ask` and the MCP server at `/mcp`, hands
  a page's Markdown twin to a request that asks for Markdown, and serves the API catalog and
  the MCP server card; every other request is a static file. See "The agent" and "The MCP
  server" below.
- **Readable without a browser.** Every page has a Markdown twin (`/index.md`, `/work.md`,
  `/work/<id>.md`, `/resume.md`), and every page's own URL answers with it when the `Accept`
  header asks for `text/markdown`. Plus `/llms.txt`, `/ledger.json`, a sitemap and schema.org data. People,
  crawlers and agents are served the same facts in different formats, never different facts.
- **Its APIs described.** `/.well-known/api-catalog` (RFC 9727) lists `/ledger.json`, the MCP
  server and the agent, and links to their description in OpenAPI 3.1 (`/openapi.json`) or
  the MCP server card, their docs in plain words (`/api.md`) and the agent's status
  (`/api/health`). The catalog, the description and the docs are all written from
  `src/lib/api-description.ts`, `src/lib/mcp.ts` and the agent's contract, and the build
  stops if the description no longer matches `ledger.json` or the rate limits in
  `wrangler.toml`. The home page names the catalog, the description, the docs, `/llms.txt`
  and its own Markdown and JSON in `Link` headers (RFC 8288), so an agent finds them without
  reading the HTML. `/auth.md` tells agents that nothing needs registration or credentials,
  what is open to them, and that `/api/ask` is for the site's own pages. There is no sign-in,
  so the site publishes no OAuth metadata.
- **Tailwind CSS v4** (CSS-first `@theme` tokens in `src/styles/global.css`), **Radix**
  primitives, **d3-scale / d3-shape** for the miniatures' chart geometry (raw SVG by hand),
  **lucide-react** for icons. TypeScript is strict, with `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes`.
- **Liquid Glass UI** (MIT, by Bilal Abdullah Gürşen), copied verbatim into
  `src/components/liquid-glass/` with its license and left out of the strict type check. With
  React 19 it draws "Write my brief", the starters, the headline figures and the footer's links
  as WebGL2 glass. A visit on a slow or metered connection, a device short of memory, or
  graphics that cannot run WebGL2 on real hardware gets plain versions instead and never
  downloads the kit (`src/components/glass.tsx`). Add `?glass=off` or `?glass=on` to a page to
  see either.

### The agent, and what keeps it honest

A visitor can say who is reading (on the brief) or ask about one system (on its page).

- **The model never writes the evidence.** It picks ledger entries and quotes passages from
  them. The Worker and the page each check that every quote really is in the entry, then the
  page prints the entry's own sentences with the quote highlighted
  (`src/lib/brief.ts`). Only a few short, length-capped fields are model-written.
- **Starters cost nothing.** The three starter briefs and the per-page starter questions are
  hand-written or answered from the page itself. No model is called.
- **A daily ceiling.** `DAILY_TOKEN_BUDGET` in `wrangler.toml` (5,000,000 to start) is the
  number of tokens the Worker may spend per UTC day. Past it, the model is not called and
  answers come from a keyword match over the ledger (`src/lib/offline-agent.ts`), labelled
  as such. The same fallback runs if the model is slow, unreachable or not configured.
- **A front door.** Requests are rate limited per client, checked by Cloudflare Turnstile,
  size-capped, and accepted from this site's origin only. The visitor's text is never logged.
- **Tools, where the real system has them.** The team planner's production system exposes
  typed tools to Claude over MCP. On its page the agent may answer with one tool call
  (`src/lib/toolsets.ts`); the miniature runs it through the same validator its forms use
  before anything changes, and the rail shows the call, the check and the result.

The contract between pages and Worker is one file: `src/lib/agent-contract.ts`.

### The MCP server

`/mcp` is a public MCP server: anyone can add `https://davoigneau.com/mcp` to Claude or another
MCP client as a custom connector and ask about the work. In ChatGPT, a Business or Enterprise
workspace admin adds it: OpenAI offers custom MCP servers only on those plans. It is read-only,
needs no sign-in and never calls a model (the visitor's own assistant does the reasoning), so
it costs nothing to run.

- **Five tools over the ledger.** `get_profile`, `list_systems` (by kind of work or status),
  `get_system`, `search_work` (the keyword matcher the agent falls back on) and `get_resume`
  (`/resume.md`). Each figure comes with where it came from. The tools' names and
  descriptions, and the instructions the visitor's model reads, are in `src/lib/mcp.ts`; the
  tools themselves are in `worker/mcp.ts`.
- **Two more for ChatGPT, `search` and `fetch`.** The tools OpenAI documents for ChatGPT's
  deep research and company knowledge, in its shape: `search` takes a query and returns ids,
  titles and page URLs (systems first, then the profile and the résumé when they match), and
  `fetch` takes an id and returns that document's Markdown, the same text as its `.md` twin.
  Both send their result as structured content and as JSON text, and declare an output schema.
- **The official MCP TypeScript SDK** (`@modelcontextprotocol/server`), not Cloudflare's
  Agents SDK: its `createMcpHandler` wraps the same SDK handler, so it would only add weight.
  The server speaks protocol 2026-07-28, where every request stands alone, and serves
  2025-era clients through a stateless initialize: a fresh server per request, no sessions.
- **A front door.** Its own rate limit (`MCP_LIMITER`, 60 requests a minute per client), a
  64 KB cap on the body, CORS open to any origin, and one log line per request with the
  method and the tool, never the arguments.
- **A server card** at `/mcp/server-card` (SEP-2127) and at
  `/.well-known/mcp/server-card.json` (the first draft's address, which isitagentready.com
  checks), written from the same constants as the server (`worker/card.ts`).

### Develop

```bash
npm install
npm run dev        # the pages, http://localhost:5173
npm run dev:agent  # builds, then serves ./dist and the Worker on http://localhost:8787
npm run typecheck  # astro check, then tsc on worker/ (both strict)
npm run test:agent # the Worker's tests, against a local mock of the model and of Turnstile
npm run build      # typecheck, then astro build into dist/
npm run resume     # after editing public/resume.html: rebuilds its PDF and Markdown twin
```

To try the MCP server, run `npm run dev:agent` and connect an MCP client to
`http://localhost:8787/mcp` (Streamable HTTP, no authentication), for example the MCP
Inspector (`npx @modelcontextprotocol/inspector`).

With only `npm run dev`, a typed question is answered by the keyword fallback. Run
`npm run dev:agent` alongside it and the pages reach the Worker (the dev server forwards
`/api/*` to port 8787). To call the model locally, copy `.dev.vars.example` to `.dev.vars`
and put a key in it; `.dev.vars` is gitignored.

### The résumé

`public/resume.html` (served at `/resume`) is the only place the résumé's words live.
`npm run resume` runs `resume/build.py`, which reads the page and writes the two copies
that go with it:

- `public/Matteo-Davoigneau-Resume.pdf`, typeset by XeLaTeX through `resume/resume.tex`
  in one column for applicant-tracking systems: the name as the first line, plain section
  names, whole words and embedded fonts with a Unicode map.
- `public/resume.md`, its Markdown twin.

The script then reads the PDF back as a parser would, and fails if it holds any word the
page doesn't, or misses one, or has letter-spaced text, an unmapped font or an em dash.
It needs Python 3 and XeLaTeX (BasicTeX is enough) plus poppler's `pdftotext`. It runs
locally, not in the Cloudflare build, so commit the PDF and the twin with the page.

`design/directions.html` holds the three first-screen sketches this version grew from. Open
the file directly in a browser.

### Deploy

Hosted on Cloudflare (Workers Static Assets plus the Worker), connected to GitHub. On each
push, `npx wrangler deploy` runs the build (`npm run build`, per `wrangler.toml`), uploads
`./dist` and publishes `worker/`. `public/_headers` sets security and caching headers.

Before the agent can call the model in production it needs:

- two secrets: `npx wrangler secret put OPENAI_API_KEY` and
  `npx wrangler secret put TURNSTILE_SECRET_KEY`;
- nothing else: the Turnstile site key is public and sits in `src/lib/site.ts`, and the
  daily ceiling (`DAILY_TOKEN_BUDGET`), the model id and the allowed origins are plain
  `[vars]` in `wrangler.toml`.

Without the secrets the site works as it is, and the ask boxes answer from the keyword
fallback.

### A note on the work referenced

Some of the projects described on the site are live systems built for regulated firms.
**No client identifiers, holdings, account numbers, credentials or screenshots appear
anywhere in this repository or on the site.** Descriptions are genericised and the
miniatures run on synthetic data. Impact figures are real, and each one carries its
provenance: reported by the team using the tool, or my own estimate.

### Accessibility

Every page works without JavaScript: the brief, the register and each system's page are
plain HTML. There are visible focus states, a skip link, contrast-checked text tokens, and
full `prefers-reduced-motion` support (the halftone holds still, highlights do not sweep).
