/**
 * What can be tried on the site, as plain data (no React here, so the agent Worker and the
 * Markdown twins can read it too). The components themselves are in src/components/demos.
 *
 * Miniatures are interactive rebuilds of real production tools on 100% synthetic data,
 * keyed by project id (src/lib/projects.ts).
 */
export interface DemoInfo {
  /** one calm line under the miniature's header explaining what to try */
  caption: string;
  /** optional override for the section label (defaults to "Working miniature") */
  eyebrow?: string;
}

export const DEMO_INFO: Record<string, DemoInfo> = {
  "invoice-payments": {
    caption:
      "Pay a batch on an invented group: tick what the sites approved, ask a manager, stamp the run and mark it paid. Each click shows the JSON the one write flow receives.",
  },
  "invoice-filer": {
    caption:
      "Run one night's 2 am check on an invented inbox, then edit a resent copy or let the files arrive a day later, once October has closed, and run it again.",
  },
  "feedlot-margins": {
    caption:
      "Convert a period on invented consignments: switch between kill dates and move dates to see which sales change files, then convert April, which the month-end allocation has not reached. The folder shows what each run writes, replaces and warns about.",
  },
  "ag-news-digest": {
    caption:
      "Run one weekday morning's digest on an invented feed, then change the story limit or the triage factor, make a model call fail, or switch to a quiet day. The step counts, the token bill and the email follow every change.",
  },
  "docket-reader": {
    caption:
      "Fix the amber cells on invented harvest dockets, each with the production checks' own reason, then Confirm to write the row into the farm's Hectare Log. Confirm one twice, or write one without a Confirm, to see it refused.",
  },
  "fuel-map": {
    caption:
      "Pick a start and a destination on an invented region: the stops within 15 km of the route are ranked by pump price plus the cost of the detour. Drag the fill size or the driver's hourly cost to find where the cheapest pump, 9 km off the route, starts to beat a closer stop.",
  },
  "pasture-biomass": {
    caption:
      "Scrub a season of satellite passes over an invented station, watch the signal weaken under cloud, then budget a paddock's feed.",
  },
  "team-planner": {
    caption:
      "A working miniature of the planner: three days, hot desks and resources, every change (typed form or plain English) validated through the same action schema before it can touch state.",
  },
  "refurb-price": {
    caption:
      "The real two-screen tool on synthetic data: live-ranked top movers, a smart-filtered model workspace, least-squares momentum and the dual-VAT margin calculator.",
  },
  "mp-email": {
    caption:
      "Step through the backend pipeline an email travels: triage, retrieval over historic replies, drafting, diary extraction.",
  },
  "smsf-agent": {
    caption:
      "Ask a synthetic fund's documents a question and watch the on-device agent run: plan, tool calls, corroboration, a cited answer, with the real NDJSON event stream alongside.",
  },
  "compliance-reviewer": {
    caption:
      "Take an invented launch email and social tile through review: pre-check them in Claude, hand them over, then decide as Design and Compliance until the last approval locks the files. Claude reads, checks and proposes; only your click approves, sends back or hands over.",
  },
  "asx-scanner": {
    caption:
      "A real yfinance snapshot of 20 ASX large caps, ranked the production way; connect the (simulated) IBKR feed to overlay live ticks on the movers that matter and watch them re-rank.",
  },
  "smsf-intake": {
    caption:
      "Both intake channels, driven end to end by one typed questions config: member templates expand live, validation bites, and a white-label switch re-skins everything.",
  },
  "trend-following": {
    caption:
      "Three lenses on the research: the Clenow momentum score and its filters computed live on four archetype stocks, the walk-forward ML regime classifier (its features, its no-leakage training, the probability scaling exposure), and the 36-year track record vs SPY with an honest log of what did not beat the baseline.",
  },
  "irep-claim": {
    eyebrow: "Where it started: the terminal tool",
    caption:
      "Before it was a web app, the government repair-incentive claims ran in this Python terminal tool, built fast under an emergency. Replay one Ecologic case end to end: the ticket review, the Drive document pick, the IMEI prompt, the brand / product / IRIS picker, then CreateClaim and submit.",
  },
  "unit-trust": {
    caption:
      "One month-end on a synthetic fund, run by the production rules: declare the distribution, strike the price, settle each application at the price its receipt date resolves to, then pay by reinvestment and bank file and attribute the tax. Exact decimals throughout, a ledger that always balances, and a history that refuses to be rewritten. Try the steps out of order too.",
  },
};

/**
 * Full-page copies. Where a miniature would not do the tool justice, the original app is
 * static-exported under public/ and opens on its own page.
 */
export interface DemoPage {
  /** path to the standalone page */
  href: string;
  /** one calm line explaining what the page is */
  caption: string;
  /** label on the call-to-action */
  cta: string;
  /** optional override for the section label */
  eyebrow?: string;
}

export const DEMO_PAGES: Record<string, DemoPage> = {
  "orange-analytics": {
    href: "/orange-analytics/",
    caption:
      "The original internal tool, rebuilt from its own source: a Next.js + shadcn/ui dashboard with an amCharts world map and Recharts breakdowns, on synthetic delivery events. Three sections (Dashboard KPIs by channel with the country heatmap, SMS/Mail analytics, and Utilities: address tracker, invalid-address analyzer and a period comparator), light and dark. The Elasticsearch backend is retired, so a built-in shim feeds it in the browser.",
    cta: "Open the dashboard",
  },
  "irep-claim": {
    href: "/irep-claim/",
    eyebrow: "What it became: the web app",
    caption:
      "What the terminal tool grew into: the real Next.js web app, rebuilt from its own source. Work a queue of pending cases, read the device nameplate and the signed customer validation from Drive, let OCR lift the IMEI off the photo, confirm the Ecologic IRIS or Ecosystem repair type, then submit the compliant claim while a live job runs the stages. The Google / RepairShopr / Ecologic backend is retired, so a built-in shim feeds it in the browser.",
    cta: "Open the web app",
  },
};

export const hasDemo = (id: string): boolean => id in DEMO_INFO;
export const hasDemoPage = (id: string): boolean => id in DEMO_PAGES;
/** Either kind: a miniature on the project's page, or a standalone copy. */
export const hasAnyDemo = (id: string): boolean => hasDemo(id) || hasDemoPage(id);
