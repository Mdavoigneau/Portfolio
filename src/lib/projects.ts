/**
 * The project ledger.
 *
 * Every system, built end-to-end and genericised. The employers are "a financial
 * institution" and "an agricultural group", never named; no client identifiers,
 * holdings or credentials appear anywhere. Each impact figure carries its provenance so a reader knows
 * whether the number was reported by the team using the tool or estimated by me.
 */

export type Provenance = "team" | "self" | "fact" | "qual";
export type Status = "prod" | "ready" | "dev";

export interface Metric {
  label: string;
  provenance: Provenance;
}

export interface Project {
  id: string;
  title: string;
  context: string;
  status: Status;
  featured: boolean;
  /** short line for the ledger row and the card */
  summary: string;
  /** fuller description, shown in the details dialog */
  detail: string;
  /** the first-principles / "why it's hard" note, shown in the details dialog */
  note: string;
  stack: string[];
  /** metrics[0] is the headline; the rest show in the dialog */
  metrics: Metric[];
  /** JD-pillar tags, shown on featured cards */
  tags?: string[];
  /** "program" marks work that isn't a system (a rollout), so system counts skip it */
  kind?: "program";
  /** its own public website, linked from its page */
  website?: { href: string; label: string };
  /** an earlier version ran in production, so it counts as put into production whatever its status now */
  wentLive?: true;
}

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  team: "Reported by the team using it",
  self: "My own estimate",
  fact: "Measured",
  qual: "Qualitative",
};

/** The verb before an entry's month: when it shipped, when it was built, or when work began. */
export const DATE_VERB: Record<Status, string> = {
  prod: "Shipped",
  ready: "Built",
  dev: "Started",
};

export const STATUS_LABEL: Record<Status, string> = {
  prod: "In production",
  ready: "Ready · awaiting sign-off",
  dev: "In development",
};

export const PROJECTS: Project[] = [
  // ── Own business ──────────────────────────────────────────────────────────
  {
    id: "refurb-price",
    title: "Refurbished-market price intelligence",
    context: "Own business",
    status: "prod",
    featured: false,
    summary:
      "Tracks market prices every day for my own low-margin refurbished-phone business and shows what each deal would really earn. It lifted my margins, and other repair shops bought it too.",
    detail:
      "Built to sharpen pricing in a business I ran myself: a daily crawl of the dominant marketplace feeds a margin calculator and a price-momentum read, so every buy-and-sell decision is grounded in where the market actually is. It lifted my margins, and other repair shops ended up buying it too.",
    note:
      "Price momentum from a hand-rolled least-squares regression over the daily series, not a stats package. The margin calculator toggles between two VAT treatments (tax on the margin versus the full sale price), the distinction that decides profitability. Daily prices upsert idempotently (ON CONFLICT) so a re-run never double-counts, and the whole thing is passkey-only (WebAuthn resident keys).",
    stack: ["Next.js", "React", "TypeScript", "PostgreSQL", "WebAuthn"],
    metrics: [{ label: "Sold to other shops", provenance: "fact" }],
    tags: ["First-principles maths", "Margins / P&L", "Own business"],
  },

  // ── A financial institution ────────────────────────────────────────────────
  {
    id: "claude-rollout",
    title: "Firm-wide Claude rollout",
    context: "A financial institution · Firm-wide",
    status: "prod",
    featured: true,
    kind: "program",
    summary:
      "Brought Claude, an AI assistant, to about 30 staff across the firm: I sat with each team and set it up around their own work, with training for technical and non-technical staff alike.",
    detail:
      "I sat with each team to learn how the work actually gets done, then set Claude up around it: knowledge projects built from a team's own procedures and templates, a starter configuration for anyone building with Claude Code, and the firm's scheduling system exposed as live tools over MCP. Training covered technical and non-technical staff alike.",
    note:
      "Adoption needs guardrails people can live with. Client data stays out of the knowledge projects (placeholders only), every client-facing draft keeps a human in the loop, and a staff member who wants to change a live system works on a branch that IT reviews, with a hard-refuse list: auth, schema, dependencies, infrastructure and secrets. A projects register tracks every build's status, hours saved and whether it touches client data.",
    stack: ["Claude Team plan", "Claude Code", "MCP", "Notion"],
    metrics: [{ label: "~30 staff", provenance: "fact" }],
    tags: ["AI adoption", "Governance", "Training"],
  },
  {
    id: "smsf-intake",
    title: "SMSF intake platform",
    context: "A financial institution · SMSF (white-label, adaptable to any enterprise)",
    status: "prod",
    featured: true,
    summary:
      "Lets clients set up a self-managed super fund by filling in their own details online, so advisers and staff stop chasing information. The same platform can be re-branded for a new client in days.",
    detail:
      "Clients fill in their own details, so advisers and SMSF staff stop chasing information. Deliberately architected as a white-label platform: the same engine re-skins for a new client or use-case in days, not weeks.",
    note:
      "AES-256-GCM-encrypted PII with deterministic email hashing for lookup; dual B2B/B2C channels isolated at the schema level with independent CRM routing; everything driven from a single typed questions config so the form, validators, exports and admin views never drift. Shipped with unit + browser test coverage.",
    stack: ["Next.js", "TypeScript (strict)", "SQLite", "AES-256-GCM", "Zod"],
    metrics: [{ label: "~200 hrs/mo", provenance: "team" }],
    tags: ["White-label", "Security", "Typed contracts"],
  },
  {
    id: "unit-trust",
    title: "Wholesale unit-trust administration",
    context: "A financial institution · Funds administration",
    status: "prod",
    featured: true,
    summary:
      "Runs the back office for six wholesale investment funds: the register of who owns what, the unit price, and the payouts to investors. The compliance rules are built into the records themselves, so no shortcut can skip them.",
    detail:
      "The firm's first fund-administration system, now live on AWS with six funds on its register, and reachable only from the firm's office network. It carries an application from intake through AML/KYC and wholesale checks to settlement at a forward price, strikes each fund's unit price under FSC Standard 17, and runs distributions end to end, down to reinvested units and the bank payment file. Holding statements, personalised application forms, a mandate-drift dashboard and a due-diligence register grew around that core. Every application, redemption and distribution posts a balanced double-entry journal, and settled history is append-only: a correction can only be a new entry, never an edit.",
    note:
      "Compliance lives in the schema. CHECK constraints hold application ≥ NAV ≥ redemption, priced in Decimal to four places (six internal); 31 SQLite triggers keep the audit log, the ledger and every struck price append-only, and refuse settlement without AML/KYC and wholesale evidence, whatever code path asks. Forward pricing keys off the receipt date: an application waits, unpriced, for the first strike on or after it, rather than taking a stale price that could dilute existing holders. A declared distribution is booked as a liability, so the unit price falls from the ex-date by construction (NAV = assets − liabilities) and no published price is ever restated. AMIT attribution runs in whole cents (largest remainder per tax character, then single-cent transfers between members), so every character and every member reconciles exactly. Covered by 1,471 tests and 112 browser flows, with the guards sabotage-tested: broken on purpose to confirm the right test fails.",
    stack: ["Python", "Flask", "SQLAlchemy", "SQLite", "WeasyPrint", "Playwright", "AWS"],
    metrics: [
      { label: "~150 hrs/mo", provenance: "team" },
      { label: "6 funds on one register", provenance: "fact" },
      { label: "1,500+ tests", provenance: "fact" },
      { label: "First of its kind", provenance: "qual" },
    ],
    tags: ["Reconciliation", "Financial maths", "Audit / governance", "Regulatory workflow"],
  },
  {
    id: "sma-dashboard",
    title: "Separately Managed Accounts portfolio & risk dashboard",
    context: "A financial institution · Wealth advisory",
    status: "prod",
    featured: false,
    summary:
      "Shows the investment committee how each client portfolio is performing, how much risk it carries and whether it has strayed outside its agreed limits, with a shared space for minutes and actions.",
    detail:
      "The analytics an investment committee actually needs: per-portfolio performance and risk, mandate-compliance checks against allocation bands, holdings-snapshot reconciliation, and an IC workspace for minutes and action items. Earns time on oversight and keeps everyone across what is happening.",
    note:
      "Sharpe, Sortino, beta and Jensen's alpha computed by hand and annualised against the real historical monthly risk-free rate (synced live from the RBA) rather than a hard-coded constant. Mandate breaches detected against live allocation bands; snapshot reconciliation prefers dollar-valued holdings over weights-only.",
    stack: ["Next.js", "React", "TypeScript (strict)", "SQLite", "Recharts"],
    metrics: [{ label: "~40 hrs/mo", provenance: "team" }],
    tags: ["Portfolio workflows", "Financial maths", "Reconciliation"],
  },
  {
    id: "proposal-engine",
    title: "Private-wealth proposal engine",
    context: "A financial institution · Private wealth",
    status: "prod",
    featured: true,
    summary:
      "Lets private-wealth advisers build a client's investment proposal in one place and export it as a finished report and slide deck, replacing spreadsheets and decks assembled by hand.",
    detail:
      "Replaced a legacy spreadsheet workflow and decks previously assembled by hand. Builds multi-asset proposals, blends private-credit sub-funds, and exports board-ready PDF and PPTX.",
    note:
      "Geometric-mean annualisation and three-year compounding from monthly product returns; private-credit sleeves blended as margin + RBA cash rate − fees. Database encrypted at rest (SQLCipher); SSO with per-request session revalidation, so a revoked session dies within one TTL window. The encryption and revalidation are there for security: the proposals hold sensitive client financials.",
    stack: ["Node", "Express", "SQLCipher", "SSO", "PPTX / PDF"],
    metrics: [
      { label: "~120 hrs/mo", provenance: "team" },
    ],
    tags: ["Capital-ready output", "Financial maths", "Security"],
  },
  {
    id: "smsf-agent",
    title: "On-device SMSF document agent",
    context: "A financial institution · SMSF",
    status: "prod",
    featured: true,
    summary:
      "Answers questions about a super fund's documents in seconds, with a source for every answer, and none of the data ever leaves the firm's own machines.",
    detail:
      "Sensitive data never leaves the building; every answer is grounded in the source and cited as it goes. Used across the SMSF team.",
    note:
      "Hand-rolled PDF text extraction in Rust (AcroForm fields + manual BT/ET content-stream parsing), with a local vision-LLM OCR fallback for scanned documents, cached by content hash. A tool-scoped agent loop is NDJSON-streamed to the browser within ~1s of each step: streaming, grounding and a human reading citations, the way AI belongs in a serious tool.",
    stack: ["Rust", "Python", "Ollama", "FastAPI", "SQLite"],
    metrics: [{ label: "~120 hrs/mo", provenance: "self" }],
    tags: ["AI UX · streaming / grounding", "Privacy by design"],
  },
  {
    id: "compliance-reviewer",
    title: "Marketing-compliance register and Claude connector",
    context: "A financial institution · Compliance",
    status: "ready",
    // the first version, a server-side AI review, ran in production from June 2026
    wentLive: true,
    featured: true,
    summary:
      "Replaces the email chains behind marketing approvals: each piece moves team by team to a final compliance sign-off. Staff can have Claude check it against the firm's rules first, but only a person can approve it.",
    detail:
      "Staff check material in their own Claude against an ASIC-based rulebook that Compliance owns. The model proposes, a human always approves: Claude reads the files and saves numbered Minor / Critical findings with citations, but only a person's click approves, sends back or hands over. Replaced a manual email chain with versioned submissions, an append-only history that builds the status sheet, and per-team deadlines and reminders. Each submission has its own review order of up to six teams, always ending with Compliance. On the production server since November 2026, in a test setup until it goes live.",
    note:
      "An MCP server inside the Next.js app, with its own OAuth 2.1 server, gives each person's Claude 12 tools that act as them and draws the register and a submission as MCP Apps cards. Decisions, hand-overs and uploads go through tools only the cards can call, never the model, so material under review cannot talk Claude into approving it. One workflow module owns every state change: files frozen at hand-over, no sign-off by whoever supplied a version, each new version reviewed again from the first team, and SQLite triggers that keep the history, findings and rulebook versions append-only. It began as a server-side review of extracted text, which could not judge layout or prominence; the rebuild hands Claude the files themselves, as images, rendered PDF pages, Office text or HTML source.",
    stack: ["Next.js", "TypeScript (strict)", "SQLite", "MCP and MCP Apps", "OAuth 2.1", "WebAuthn passkeys", "SES"],
    metrics: [
      { label: "Approvals only a person can make", provenance: "qual" },
      { label: "133 tests", provenance: "fact" },
      { label: "~40 hrs/mo", provenance: "self" },
    ],
    tags: ["MCP tools and apps", "Human-in-the-loop by design"],
  },
  {
    id: "team-planner",
    title: "Team planner + natural-language tools",
    context: "A financial institution · Operations",
    status: "prod",
    featured: true,
    summary:
      "Shows who is in, on leave or at which desk across the firm, and lets anyone book a desk or a room by asking Claude in plain English.",
    detail:
      "Firm-wide scheduling (leave, hot-desking, rooms, intraday events), exposed to Claude as live tools over MCP. Anyone can check availability and book in plain English from Claude. Also feeds HR's time-reporting, saving the back-office a few hours a month.",
    note:
      "Daily snapshots give a per-day record of team state; the intraday timeline is rendered from computed segments in pure CSS, with no charting library. Every model-driven mutation is validated before it can touch the database: Zod guards the tool arguments, a hand-rolled validator enforces the booking rules, and validation errors are handed back for correction.",
    stack: ["Next.js", "React", "TypeScript (strict)", "MCP SDK", "SQLite"],
    metrics: [
      { label: "40+ users", provenance: "fact" },
      { label: "~10 hrs/mo (HR time reports)", provenance: "self" },
    ],
    tags: ["AI UX · agent tools", "Typed contracts", "Scale"],
  },
  {
    id: "landing-platform",
    title: "Campaign landing platform",
    context: "A financial institution · Marketing",
    status: "prod",
    featured: false,
    summary:
      "Lets the marketing team put a new campaign page live in about an hour, with its sign-up form sending leads straight to the sales system. Marketing now ships about two a week.",
    detail:
      "A full-stack engine for marketing pages: per-campaign copy, theme, forms, CRM sync, E2E tests and auto-deploy. Immutable slug-as-route URLs, three-channel lead delivery and per-campaign tests mean a new page goes live in about an hour. Marketing ships roughly two a week.",
    note:
      "Three-channel lead delivery (SQLite first, then SES + CRM in parallel via Promise.allSettled) returns success if any channel survives. Honeypot bot-traps are verified by E2E; visitor analytics use weekly-rotated IP hashing for accurate counts without keeping a privacy liability. No page ships without its Playwright suite passing.",
    stack: ["Next.js", "React", "TypeScript (strict)", "Zod", "CI/CD"],
    metrics: [
      { label: "~50 hrs/mo", provenance: "team" },
      { label: "12 live pages", provenance: "fact" },
    ],
    tags: ["Ship fast + governed", "Cost discipline"],
  },
  {
    id: "asx-scanner",
    title: "Hybrid live ASX scanner",
    context: "A financial institution · Trading",
    status: "prod",
    featured: false,
    summary:
      "Shows a trader which Australian shares are moving most right now, by ranking the whole market on free data and fetching live prices only for the few that matter.",
    detail:
      "Real-time gainers / losers / volume movers for a trader, degrading gracefully to delayed quotes if the live connection drops.",
    note:
      "Ranks on free delayed data (sufficient for ranking, no scanner subscription needed), then overlays live IBKR ticks only for the top candidates, recovering accuracy exactly where it matters and staying under the broker's 100-line market-data cap. Thread-safe dual loops behind a lock; graceful fallback to delayed quotes when TWS/Gateway is unavailable.",
    stack: ["Python", "Interactive Brokers API", "yfinance", "Flask"],
    metrics: [{ label: "Real-time", provenance: "qual" }],
    tags: ["Market data", "Reliability"],
  },
  {
    id: "fact-find",
    title: "Client fact-find questionnaire",
    context: "A financial institution · Wealth advisory",
    status: "prod",
    featured: false,
    summary:
      "Replaces paper forms and email back-and-forth: clients fill in their financial details online, in their own time, and the advisers receive a finished PDF.",
    detail:
      "A tiered fact-find (insurance, comprehensive or investment), filled in by clients and captured straight. Advisers share a link; clients complete in their own time with save-and-resume; submission generates a branded PDF and notifies the team. Replaces paper forms and email back-and-forth.",
    note:
      "Sensitive answers (TFNs, health, asset structures) encrypted at rest with AES-256-GCM; public questionnaire endpoints guarded by per-draft bearer tokens with constant-time comparison; admin gated by SSO + OTP; PDFs generated in-memory and never written to disk.",
    stack: ["Next.js", "React", "TypeScript (strict)", "SQLite", "AES-256-GCM"],
    metrics: [{ label: "~60 hrs/mo", provenance: "team" }],
    tags: ["Client workflow", "Security"],
  },
  {
    id: "strategy-papers",
    title: "Strategy-paper generator",
    context: "A financial institution · Wealth advisory",
    status: "prod",
    featured: false,
    summary:
      "Walks advisers through writing a client's strategy paper step by step, instead of piecing it together in Word, and produces the finished PDF for them to sign off.",
    detail:
      "Guided drafting across three advisory types, with saved drafts and PDF export. Gives every adviser one structured workflow per paper type instead of re-assembling documents by hand in Word. The app drafts, the adviser signs off.",
    note:
      "Per-adviser draft persistence with AES-256-GCM-encrypted PII columns (unique nonces, tamper detection); two-stage SSO MFA; per-request CSP with nonce + strict-dynamic in production; Vitest coverage for the crypto round-trip and rate limiting.",
    stack: ["Next.js", "React", "TypeScript (strict)", "SQLite", "jsPDF"],
    metrics: [{ label: "~24 hrs/mo", provenance: "team" }],
    tags: ["Document workflow", "Security"],
  },
  {
    id: "advice-management",
    title: "Advice-management client records",
    context: "A financial institution · Wealth advisory",
    status: "prod",
    featured: false,
    summary:
      "Gives the firm's financial advisers one place for everything about a client, from goals, assets and fees to every piece of advice given, built to replace an off-the-shelf system that did not fit how they work.",
    detail:
      "The advisory team's system of record: client details, assets, goals, fees, estate planning and the full advice and review trail. Built to replace a commercial advice CRM with one shaped around how the firm's advisers and paraplanners actually work. It is a record system, deliberately not a modelling engine, and is in production with a first group of advisers' client books.",
    note:
      "Access control fails closed at three layers (page, server action and SQL scoping), so a row outside a user's scope is never even read. Sensitive fields and attachments are encrypted with AES-256-GCM, and sign-in runs through the firm's SSO with MFA, plus passkeys. The server never builds anything: CI builds, tests and publishes, then a systemd timer pulls the release, takes a backup if the schema version moved, migrates, health-checks and rolls itself back on failure.",
    stack: ["Next.js", "React", "TypeScript (strict)", "SQLite", "AES-256-GCM", "WebAuthn"],
    metrics: [{ label: "Replacing a commercial CRM", provenance: "qual" }],
    tags: ["System of record", "Security", "Zero-touch deploys"],
  },
  {
    id: "share-registry",
    title: "Shareholder registry portal",
    context: "A financial institution · Management",
    status: "prod",
    featured: false,
    summary:
      "Replaced a spreadsheet register of the firm's shareholders: staff manage holdings and dividends in one place, and shareholders look up their own statements.",
    detail:
      "Replaced a manual, spreadsheet-based registry. Non-admins get a read-only portal scoped to their own holdings, dividend statements and loan statements.",
    note:
      "SHIN-scoped JWT sessions; NextAuth credentials with rate-limited login and scrypt hashing (legacy-to-modern rehash on first login); all mutations via server actions; SQLite bound to localhost only; encrypted S3 backups four times daily.",
    stack: ["Next.js", "React", "TypeScript (strict)", "SQLite", "NextAuth"],
    metrics: [{ label: "~120 hrs/yr", provenance: "team" }],
    tags: ["Self-serve portal", "RBAC"],
  },
  {
    id: "csat",
    title: "Client-satisfaction survey platform",
    context: "A financial institution · SMSF",
    status: "prod",
    featured: false,
    summary:
      "Asks clients how the service went at each key moment, from setting up their self-managed super fund to winding it up, so advisers no longer call around to collect feedback.",
    detail:
      "Clients answer a short survey at key touchpoints (setup, takeover, annual review, wind-up); staff generate per-client links and export responses. Advisers stop calling around to gather feedback.",
    note:
      "Cryptographically-secure per-survey bearer tokens with constant-time comparison; conditional questions driven by parent answers; server-side autosave every 3s; hot-safe SQLite .backup streamed to S3 with a 6-month lifecycle.",
    stack: ["Next.js", "React", "TypeScript", "SQLite", "AWS SES"],
    metrics: [{ label: "~20 hrs/mo", provenance: "team" }],
    tags: ["Client workflow", "Reporting"],
  },
  {
    id: "ai-mds",
    title: "AI-delivery knowledge base",
    context: "A financial institution · Internal AI infrastructure",
    status: "prod",
    featured: false,
    summary:
      "The firm's playbook for building software with AI: the setups, security rules and checklists I wrote down so every new project starts from something proven, not a blank page.",
    detail:
      "Centralises every pattern I built (Next.js + SQLite on a $5–7 instance, security hardening, SSO flows, project governance), so the whole estate is consistent and a new build starts from a known-good baseline rather than a blank page.",
    note:
      "Distils the production architecture into a repeatable template: App Router + SQLite WAL (zero external deps), Caddy auto-TLS, systemd. The security guide runs to 2,000+ lines (IAM scoping, S3 lifecycle, KMS, SES verification, audit logging); a non-technical 'iterate on a live project' guide lets staff request changes without touching git, behind a mandatory review gate.",
    stack: ["Markdown", "Next.js patterns", "AWS", "Notion API"],
    metrics: [{ label: "~10 days saved / new project", provenance: "team" }],
    tags: ["AI delivery governance", "Internal infra"],
  },
  {
    id: "transcription",
    title: "On-device meeting transcription",
    context: "A financial institution · Firm-wide",
    status: "ready",
    featured: false,
    summary:
      "Turns meeting recordings into written transcripts that show who said what, without the audio ever leaving the office, and flags the passages most likely to be wrong.",
    detail:
      "Turns recordings into timestamped, speaker-labelled transcripts entirely offline, recognising the same speakers across meetings and flagging likely errors for review. Built and working; held from rollout until the on-prem inference hardware is provisioned.",
    note:
      "Speaker diarization via pyannote.audio with real-time voiceprint embeddings to match speakers across jobs; hallucination detection (repeat loops, number runs); a local LLM checks the transcript against a domain glossary to fix terminology. Server-sent-event (SSE) progress with a single-worker GPU executor to avoid contention.",
    stack: ["Python", "MLX-Whisper", "pyannote.audio", "FastAPI", "Svelte"],
    metrics: [{ label: "~10–20 hrs/mo", provenance: "self" }],
    tags: ["On-device AI", "Audio"],
  },
  {
    id: "phishing-sim",
    title: "Phishing-awareness simulation",
    context: "A financial institution · IT & security",
    status: "prod",
    featured: false,
    summary:
      "Tests whether staff would fall for a fake email, measures the results team by team without naming anyone, and turns them into training. The fake page teaches on the spot and collects nothing.",
    detail:
      "Built, deployed and run. Lures are segmented by team (advisers, finance, operations, HR), clicks are measured, and the debrief turns the results into training. Results are reported in aggregate: numbers, not names.",
    note:
      "The landing page teaches on the spot and captures nothing, with no credentials and no passwords, so the exercise can never become a data risk itself. GoPhish runs behind a Caddy TLS front in Docker Compose on a small VPS, sending through an authenticated SMTP relay, with scripted deploys.",
    stack: ["GoPhish", "Docker Compose", "Caddy", "Bash"],
    metrics: [{ label: "Captures no credentials", provenance: "qual" }],
    tags: ["Security awareness", "Privacy by design"],
  },

  // ── An agricultural group ────────────────────────────────────────────────────
  {
    id: "invoice-payments",
    title: "Invoice payments app",
    context: "An agricultural group · Accounts",
    status: "prod",
    featured: false,
    summary:
      "Lets the accounts team pay suppliers for every business in the group from one place: approved invoices go into a payment batch and are marked paid, and every change is recorded against the person who made it.",
    detail:
      "The accounts team works the whole payment cycle in one Power Apps app: the invoices a site has approved, an optional manager approval answered in Outlook or Teams, the batch and its run reference, then paid or rejected. The invoice file never moves. The app changes five columns on it, through one write flow that runs as the person who clicked, so every change stays attributed to them. Live since September 2026 and on all 17 business units since October, each on its own SharePoint site. There is no AI in it.",
    note:
      "The speed came from traces, not guesses. Power Apps Monitor showed that the number of sites was not the cost, since their 70 requests ran in parallel, and that one query, head office's paid history, was 94% of the start, so it now waits until the Paid tab is first opened. Measured on the same traces, the start went from 3.45 s to about 0.8 s, requests from 70 to 14 and the payload from 18.9 MB to 5 MB. Approval state lives as bracket tags in an existing comment column that the app and two flows share, so 17 libraries needed no schema change, and one parameterised write flow replaced about 65 per-site Patch blocks. SharePoint's 2,000-row and 5,000-item limits are handled by splitting queries and, on a library of some 37,000 files, by a six-month window. The Power Fx is generated from one source, and every export from Studio is diffed against it.",
    stack: ["Power Apps (Power Fx)", "Power Automate", "SharePoint Online", "Approvals in Outlook and Teams", "Python"],
    metrics: [
      { label: "Live on 17 business units", provenance: "fact" },
      { label: "Start 3.45 s to 0.8 s", provenance: "fact" },
      { label: "Requests 70 to 14", provenance: "fact" },
    ],
    tags: ["Power Platform", "Performance from traces"],
  },
  {
    id: "invoice-filer",
    title: "Invoice filer and field PO app",
    context: "An agricultural group · Accounts",
    status: "dev",
    featured: false,
    summary:
      "Sorts the group's supplier invoices overnight: it reads what came in by email, sets aside duplicates, and files an invoice only when its purchase order shows where it belongs. Anything unclear waits for a person, and field staff raise purchase orders from a phone app.",
    detail:
      "Every night it reads each PDF sent to the accounts mailbox, sets aside copies and non-invoices, and files an invoice to its site's month folder when its purchase order proves where it belongs. Azure Document Intelligence reads each invoice; the rules decide. An invoice files itself only when its PO number sits in a PO book confirmed for a site. Anything else waits for the accounts team with its reason (no PO, a guessed site, a shared book, paper or digital), and a suggested site is only ever a suggestion. It has read the live mail every night since October 2026 in shadow mode: while testing, nothing moves, and the app shows where each invoice would have landed. Alongside it, a phone app lets field staff raise numbered purchase orders offline, live in pilot since October.",
    note:
      "Copies are the hard part. A study of one month's mail, 819 PDFs, found 96 copies: 87 with identical text and 9 resent under the same supplier and number. So each file gets two fingerprints, a hash of its letters and digits and its supplier with a normalised invoice number. A resent copy replaces an earlier one that is still waiting, but once the first has gone through it takes its place only when the PO, the total or the date changed. A statement is set aside when that night's invoices from the same supplier add up to its total within half a cent. All of it runs in a stateless Office Script fed the newest 5,000 rows, with 103 unit tests against Excel mocks, and the supplier matcher scored 272 of 287 right on sample invoices, with 14 left blank and one wrong. Offline PO numbering never hands out the same number on two phones, checked over 10,000 simulated runs.",
    stack: ["Power Apps", "Power Automate", "Azure AI Document Intelligence", "Office Scripts (TypeScript)", "SharePoint", "Deno"],
    metrics: [
      { label: "Supplier right on 272 of 287", provenance: "fact" },
      { label: "103 rule tests", provenance: "fact" },
    ],
    tags: ["Document AI", "Duplicate detection"],
  },
  {
    id: "feedlot-margins",
    title: "Feedlot gross-margin converter",
    context: "An agricultural group · Feedlot",
    status: "prod",
    featured: false,
    summary:
      "Works out what the feedlot made on each sale of cattle, straight from its own records, replacing a chain of PDFs and spreadsheets put together by hand. Every run checks its own numbers and flags anything that does not add up.",
    detail:
      "It writes the gross-margin file the livestock-sales report runs on, replacing a hand-built chain of PDF, spreadsheet and workbook. The feedlot's commercial management package holds every cattle movement since 2019, and its month-end allocation spreads cattle, feed and yardage cost across the head. The converter reads it read-only for a chosen window (last month, last quarter, the financial year or a custom range) and writes one CSV row per sale line: the 34 columns of the vendor's gross-margin report plus a cattle class, ready for Power BI. Each run ends in a green, amber or red status line, the details behind it and a separate file of anomalies. In use on the feedlot's reporting PC since November 2026, run on demand.",
    note:
      "It reproduces a vendor's printed report from an Access database, developed on a Mac with neither Windows nor Access, and the Windows output came out byte-identical to the Mac replay. All arithmetic stays out of the database engine, which fails on a divide by zero, and a quarter of the reference month's rows had no carcase weight. The column arithmetic reproduces the report's own export for that month cell for cell, 3,740 of 3,740 including every blank. When the feedlot manager's 24-page annotated review left rows unmatched, I traced them to two report bases and rebuilt the selection on the report's real rule: a sale counts on its kill date, deads and transfers on their move date, and over nine months the two bases now bridge to the cent. The guards are for output that is wrong but still adds up: a month with unallocated moves stops the run unless it is marked provisional, a month edited after the fact is graded changed rather than failed, and there is one file per period, so the report can never count a month twice. One variance against the printed totals, in cattle cost, is still open.",
    stack: ["PowerShell", "ODBC (Access, read-only)", "Python", "Tkinter", "PyInstaller", "Power BI"],
    metrics: [
      { label: "3,740 of 3,740 cells reproduced", provenance: "fact" },
      { label: "Two date bases bridge to the cent", provenance: "fact" },
    ],
    tags: ["Data lineage", "Reconciliation"],
  },
  {
    id: "ag-news-digest",
    title: "Agriculture news digest",
    context: "An agricultural group · Market news",
    status: "dev",
    featured: false,
    summary:
      "A weekday morning email with the Australian farming news worth reading, picked and summarised by AI, alongside the latest cattle, cotton, fuel and dollar prices.",
    detail:
      "It reads 23 feeds from trade press, industry bodies and general news, keeps the last 24 hours, and lets a model triage the stories, summarise each in 20 to 30 words and rank the top 12, Australian stories first. A policy section flags only government decisions that change rules or money, and a markets table carries cattle, cotton, fuel and the Australian dollar with a 14-day trend. A pilot: it runs every weekday morning as a scheduled cloud routine and sends to one test inbox, and the move to the group's own Azure is waiting on a subscription.",
    note:
      "Spending is shaped by design. Triaging a story costs about 55 tokens against about 1,270 to summarise one, so a cheap first pass keeps one and a half times the stories needed, keeps a story when unsure, and keeps everything if the call fails. One measured run took 68 stories down to 18 and published 12, in 18 model calls and about 26,000 tokens. It is built to run unattended from a fresh clone: the exit code is the contract, silence means failure, and each feed, price board or chart can fail on its own without stopping the email. It keeps its price history with no server, on a git branch written with low-level git commands, and only after the email has been accepted for delivery.",
    stack: ["Python", "OpenAI API", "feedparser", "trafilatura", "Resend", "Claude Code routines"],
    metrics: [
      { label: "68 stories to 12", provenance: "fact" },
      { label: "About 26k tokens a run", provenance: "fact" },
    ],
    tags: ["LLM cost control", "Unattended jobs"],
  },

  {
    id: "docket-reader",
    title: "Harvest docket reader",
    context: "An agricultural group · Harvest",
    status: "dev",
    featured: false,
    summary:
      "Saves the office from typing up handwritten harvest records: it reads a photo of each docket, checks the figures against the farm's own log, and asks a person only about the few it is unsure of.",
    detail:
      "A harvest docket records a harvester's day: the machine, paddock and operator, and its rotor, engine and area meters. A photo dropped into a farm's folder is read in the cloud, its names are matched to that farm's lists, and its numbers are checked against the farm's Excel hectare log. The person who keeps the logs fixes only the cells marked amber, with the photo beside them, and only their Confirm writes a row. In pilot use since 10 November 2026, the start of harvest. It reads better than the local model it replaced, but on the newest docket books it still asks about four cells a docket against the office's bar of one or two, so it is not done.",
    note:
      "The farm's own log is the second reader. A rotor or area start must equal that machine's last finish in the log, finish minus start must match the total, rotor hours cannot exceed engine hours, a date within 14 days of the last docket fixes the year, and an unreadable machine number is worked out from its meter reading. Each rule is trusted only as far as it was measured to hold on 133 real dockets. Fields are placed by the printed labels on the page itself, with no training, which survived a new docket book and folded scans. On the 20 sheets the old engine read worst, cell accuracy rose from 71.7% to 92.3%, and errors that slipped through unflagged fell from 38 to 3. The first engine was a local vision model packaged for an office PC: Qwen3-VL-4B reached 78.65% on 3,345 hand-labelled cells, chosen over a model that scored slightly higher because that one's licence was non-commercial, and retired because a cloud flow cannot call a PC. About 2,500 lines of Office Script are tested against the Python version's outputs.",
    stack: ["Azure AI Document Intelligence", "Power Automate", "Office Scripts (TypeScript)", "Power Apps", "Python", "Qwen3-VL (first engine)"],
    metrics: [
      { label: "Unflagged errors 38 to 3", provenance: "fact" },
      { label: "95.4% on 57 unseen sheets", provenance: "fact" },
    ],
    tags: ["Document AI", "Human-in-the-loop"],
  },
  {
    id: "fuel-map",
    title: "Diesel price map for truck drivers",
    context: "An agricultural group · Freight",
    status: "prod",
    featured: false,
    summary:
      "Saves the group money on diesel: a map on the drivers' phones shows which fuel stop on their route is really the cheapest once the group's discount and the detour are counted.",
    detail:
      "Every contract and fuel-card diesel station is on the map with today's price after the group's discount, next to the driver's own position. Given a destination, it ranks the stops within 15 km of the route by price plus the cost of getting there, and hands off to Google Maps, Apple Maps or Waze. The office uploads the suppliers' weekly price files through a link sent by email, and fuel-card prices refresh every 15 minutes from public price feeds. On the group's own Cloudflare account since November 2026.",
    note:
      "The ranking is one number per stop: the pump price plus the detour, costed as the fuel burnt getting there and back and the driver's time, spread over an 800-litre fill. Keeping about 1,250 fuel-card sites priced every 15 minutes inside the free plan's CPU budget meant skipping unchanged downloads by ETag and checksum, one big download a run, and a fallback per state when a source goes stale; the NSW API turned out to reject Cloudflare's shared addresses, so its public feed does the work. The security is built for an office that is not technical: a password of four words and a number that changes itself every Monday, only once the email carrying it has gone out; upload links that allow three opens and log who opened them; and checks that refuse a file dated too far ahead, implausible prices or duplicate sites, and ask before an older file replaces a newer one.",
    stack: ["Cloudflare Workers", "Durable Objects", "KV", "TypeScript", "MapLibre GL", "Resend"],
    metrics: [
      { label: "~1,250 sites priced every 15 min", provenance: "fact" },
      { label: "Requests under 15 ms of CPU", provenance: "fact" },
    ],
    tags: ["Edge computing", "Routing maths"],
  },
  {
    id: "pasture-biomass",
    title: "Pasture biomass from satellite",
    context: "An agricultural group · Grazing",
    status: "dev",
    featured: false,
    summary:
      "Estimates how much feed each paddock holds from free satellite images, so a station manager can plan how many days a herd can graze it and how many head it can carry.",
    detail:
      "Each clear Sentinel-2 pass becomes a ground-cover split, bare, green and dead, then an estimate of dry matter per hectare for each paddock, shown on a map with a date timeline for station managers setting stocking rates. A forage budget turns the estimate into grazing days and carrying capacity for a herd. Built from public sources: open satellite data, an open fractional-cover model, and public rainfall and fire records. A prototype: the biomass figures are an uncalibrated stand-in until field samples are taken, and the forage budget is the verified part.",
    note:
      "The fractional-cover network, published as Keras weights, runs in plain numpy, with each Sentinel-2 band first adjusted to its Landsat equivalent. Cloud gaps are handled in the open rather than hidden: likely cloud is masked, a cell counts only when all 16 of its sub-pixels are clear, a pass counts for a paddock only when at least a tenth of it was seen, and every estimate carries a signal label, good, low or poor. Between passes, a line fitted with fading weights carries the estimate, held within the range actually observed. One cattle station of 35 paddocks and 21 clear passes ran in about seven minutes at 80 m. The forage budget reproduces JavaScript's toFixed rounding with exact decimals, and matched the reference calculator to the last digit on all 91 paddocks of another station, totals included.",
    stack: ["Python", "numpy", "rasterio", "Sentinel-2 (Digital Earth Australia)", "PyTorch", "Leaflet"],
    metrics: [
      { label: "91 of 91 paddocks matched", provenance: "fact" },
      { label: "Biomass not yet calibrated", provenance: "qual" },
    ],
    tags: ["Remote sensing", "Honest uncertainty"],
  },

  // ── Personal project · a state MP's office ─────────────────────────────────────
  {
    id: "mp-email",
    title: "AI email triage & reply-drafting",
    context: "Personal project · A state MP's office",
    status: "prod",
    featured: true,
    summary:
      "Helps a state MP's office answer constituents faster: AI drafts each reply in the office's own voice, learning from thousands of past replies, and pulls events out of incoming mail for the diary.",
    detail:
      "A retrieval-augmented drafter that turns thousands of historic replies into exemplars, so the office answers constituents faster, plus a diary summariser that pulls structured events out of incoming mail.",
    note:
      "RAG over 2,300+ historic reply pairs with Voyage embeddings (1024-dim, K=6 retrieval) paired with Claude for exemplar-informed drafting. Gmail access via domain-wide delegation with service-account JWT signing (no downloadable keys); MIME-aware attachment extraction; runs on Cloud Functions polled every minute.",
    stack: ["Python", "Claude API", "Voyage embeddings", "Google Cloud", "Gmail API"],
    metrics: [
      { label: "~80 hrs/mo", provenance: "team" },
      { label: "~500 emails/mo", provenance: "fact" },
    ],
    tags: ["AI UX · RAG / grounding", "Production automation"],
  },

  // ── iRep, France ─────────────────────────────────────────────────────────────
  {
    id: "irep-claim",
    title: "Government-incentive claim automation",
    context: "iRep · France",
    status: "prod",
    featured: true,
    summary:
      "Cut each government repair-incentive claim from minutes to seconds: the tool gathers the data, reads the device's serial number from a photo, checks eligibility and the payout, and submits a compliant claim.",
    detail:
      "Aggregates data from spreadsheets, the CRM and government APIs, pre-fills claims, extracts device identifiers from photos via OCR, and submits compliant files in seconds instead of minutes per case.",
    note:
      "OCR serial/IMEI extraction with multi-format barcode fallback; eligibility and payout rules computed to the cent; idempotent submission so a re-run never double-files.",
    stack: ["Python", "Next.js", "PostgreSQL", "OCR"],
    metrics: [
      { label: "~€200k/yr (A$330k)", provenance: "team" },
      { label: "~80% less processing time", provenance: "team" },
    ],
    tags: ["Process automation", "OCR"],
  },
  {
    id: "irep-quote",
    title: "Repair-quote engine",
    context: "iRep · France",
    status: "prod",
    featured: false,
    summary:
      "Lets customers get a repair price and book online without phone tag, while the shop keeps its brands, repairs and prices up to date in one place.",
    detail:
      "Customers get a personalised quote and book without phone tag; the back-office manages brands, models, repairs and prices. Replaced phone-and-email coordination with a self-serve flow.",
    note:
      "Server-side price recalculation with a to-the-cent (±0.01) tolerance inside a transaction; immutable devis snapshots (a JSON blob frozen at creation) for an audit trail; an hourly Google-Sheets catalogue sync with longest-prefix series inference; a hand-rolled CSS reservation timeline, no charting library.",
    stack: ["Next.js", "React", "TypeScript", "PostgreSQL", "Recharts"],
    metrics: [{ label: "~20 hrs/wk admin saved", provenance: "self" }],
    tags: ["Self-serve workflow", "Transactional integrity"],
  },

  // ── Orange, telecoms ─────────────────────────────────────────────────────────
  {
    id: "orange-analytics",
    title: "Behavioural-analytics dashboard",
    context: "Orange · Telecoms",
    status: "ready",
    featured: false,
    summary:
      "Shows a telecoms operator's team why messages fail to arrive and where, across billions of texts, emails, calls and faxes, replacing searches through raw logs and spreadsheets.",
    detail:
      "Multi-channel delivery diagnostics (SMS, email, voice and fax) over an Elasticsearch cluster: delivery-failure causes, geographic distribution by destination country, and per-channel quality, reconciling billing records against message events. Replaced manual log-grepping and spreadsheets. Built as a proof of concept during my apprenticeship; management never formally shipped it, but the team adopted it and kept using it.",
    note:
      "Sits on an Elasticsearch cluster holding billions of delivery events (indexed by the upstream pipeline, not the dashboard); month-partitioned index selection by date range (monthly message-v7.* and edr-v3.* indices) keeps each query to just the months it needs. Nested deliveryStatus, cause and description aggregations drive the breakdown charts; the board reconciles two independent sources per channel (EDR billing records against CEO message events); libphonenumber normalises numbers to geolocate failures onto an amCharts world map. Built on Next.js and shadcn/ui (Recharts charts, a TanStack tracker table, a period comparator), with light and dark themes.",
    stack: ["Next.js", "React", "TypeScript", "Elasticsearch", "Recharts", "amCharts"],
    metrics: [{ label: "Queries billions of events", provenance: "fact" }],
    tags: ["Data at scale", "Diagnostics"],
  },

  // ── Personal · iPhone apps ───────────────────────────────────────────────
  {
    id: "unreeled",
    title: "Unreeled: Instagram without Reels",
    context: "Personal · iPhone app",
    status: "dev",
    featured: false,
    website: { href: "https://unreeled.app", label: "Visit unreeled.app" },
    summary:
      "An iPhone app for Instagram that shows the people you follow and nothing else: no Reels, no Explore, no suggestions, no ads.",
    detail:
      "Their posts newest first, their stories, your messages and your activity, in a native SwiftUI app. It talks to Instagram the way instagram.com does, from the phone, with the session kept in WebKit on the device. Reels are left out at every level: the app asks for the website's following feed, drops ads from each page and reels unless you switch them back on, and has no Reels or Explore screen at all; the few web screens it shows get a filter that hides the Reels tab and redirects Reels and Explore away. Free software under GPL-3.0, with its own site and privacy policy, in internal TestFlight testing.",
    note:
      "The website's queries are addressed by IDs that Instagram changes, and an app that ships them in its binary breaks until its next release. Unreeled downloads the current list from its own site instead, with GitHub as a fallback, and accepts a list only when it is signed and newer than the one it has, so an old list cannot be replayed. Notifications are optional and end-to-end encrypted: Instagram's web push goes through Mozilla to a small relay on a Cloudflare Worker and on to Apple, and a notification extension decrypts each one on the phone, which holds the keys.",
    stack: ["Swift", "SwiftUI", "WebKit", "GraphQL", "Cloudflare Workers", "Web Push"],
    metrics: [
      { label: "Open source, GPL-3.0", provenance: "qual" },
      { label: "No analytics, no tracking", provenance: "qual" },
    ],
    tags: ["iOS", "Privacy by design"],
  },
  {
    id: "unshorted",
    title: "Unshorted: YouTube without Shorts",
    context: "Personal · iPhone app",
    status: "dev",
    featured: false,
    website: { href: "https://unshorted.davoigneau.com", label: "Visit unshorted.davoigneau.com" },
    summary:
      "An iPhone app for YouTube that keeps the videos and drops the rest: no Shorts, no ads, nothing that plays by itself.",
    detail:
      "Subscriptions newest first, search, channels, playlists and your library, with each video in YouTube's own player inside a native page. Background play, Picture in Picture and downloads are built in, and signing in is optional. It calls YouTube's own API from a hidden web view on the phone, so there is no server in between and the app collects nothing. Sibling of Unreeled, built the same way, in internal TestFlight testing.",
    note:
      "YouTube's answers mix the videos with dozens of kinds of ad and Shorts blocks. The parser walks the whole answer and keeps only videos, channels and playlists, never reading inside some 31 kinds of ad block or any Shorts block, and it catches Shorts dressed as ordinary videos. In the player, a script that runs before YouTube's own deletes the ad data before the player reads it, and WebKit refuses requests to Google's ad servers. One YouTube page stays loaded out of sight and each video is switched onto it, so playback starts in under a second. Downloads run yt-dlp in a Python interpreter embedded in the app, with picture and sound joined by AVFoundation.",
    stack: ["Swift", "SwiftUI", "WebKit", "JavaScript", "Python (embedded)", "yt-dlp", "AVFoundation"],
    metrics: [
      { label: "No Shorts, no ads, no autoplay", provenance: "qual" },
      { label: "No analytics, no tracking", provenance: "qual" },
    ],
    tags: ["iOS", "Parsing at scale"],
  },

  // ── Personal · quant research ────────────────────────────────────────────────
  {
    id: "trend-following",
    title: "Trend-following research system",
    context: "Personal · Quant research",
    status: "prod",
    featured: false,
    summary:
      "An investment strategy that follows shares already rising, tested over 36 years of markets, crashes included, and now running live with a monthly rebalance.",
    detail:
      "Honest about survivorship bias and look-ahead leakage. Beats the benchmark on CAGR, drawdown, Sharpe and Calmar across dot-com, GFC, COVID and 2022.",
    note:
      "The momentum score is a Clenow-style annualised log-price regression slope × R², derived by hand (scipy.linregress) rather than pulled from a package. A walk-forward ML regime classifier (trained with a 60-day embargo to prevent label leakage) scales exposure probabilistically instead of a binary 200-day filter. An append-only JSON ledger is the source of truth, independent of the broker.",
    stack: ["Python", "pandas", "scikit-learn", "Ollama"],
    metrics: [
      { label: "13.1% CAGR vs 10.8%", provenance: "fact" },
      { label: "26% maxDD vs 55%", provenance: "fact" },
    ],
    tags: ["First-principles maths", "Walk-forward validation"],
  },
  {
    id: "finance-alerts",
    title: "Algorithmic trading alert engine",
    context: "Personal · Quant research",
    status: "prod",
    featured: false,
    summary:
      "Watches over a thousand shares and hundreds of crypto pairs and sends a phone alert when one looks ready to break out, using signals tested on past prices first.",
    detail:
      "Backtested with proper entry/exit mechanics (50/30/20 take-profit pyramid, break-even trailing), deployed on Cloud Run with push notifications and state deduplication across runs.",
    note:
      "Zero-lag DEMA-based MACD for signal freshness; Bollinger-width contraction scoring; multi-timeframe resampling aligned to each exchange's local market hours; charts rendered from matplotlib primitives, not a wrapper.",
    stack: ["Python", "pandas", "GCP Cloud Run", "matplotlib"],
    metrics: [{ label: "1,000+ equities · 444 crypto", provenance: "fact" }],
    tags: ["Quant signals", "Production deploy"],
  },
];

/** What a system does, for grouping the register. Every project sits in exactly one lane. */
export type Lane = "ai" | "records" | "workflows" | "automation" | "platform" | "apps" | "research";

export const LANES: readonly { id: Lane; title: string; blurb: string }[] = [
  { id: "ai", title: "AI agents and LLM systems", blurb: "agents, retrieval, on-device and document models, the Claude rollout" },
  { id: "records", title: "Financial systems of record", blurb: "fund registry and unit pricing, proposals, risk, registries" },
  { id: "workflows", title: "Client-facing workflows", blurb: "intake, fact-find, strategy papers, surveys, campaign pages" },
  { id: "automation", title: "Automation and data", blurb: "invoices, claims, feedlot margins, fuel prices, satellite pasture, telecom analytics" },
  { id: "platform", title: "Platform and security", blurb: "the delivery playbook and a phishing exercise" },
  { id: "apps", title: "Apps of my own", blurb: "two iPhone apps: Instagram without Reels, YouTube without Shorts" },
  { id: "research", title: "Quant research", blurb: "a validated momentum strategy and a signal engine" },
];

const LANE_OF: Record<string, Lane> = {
  "claude-rollout": "ai",
  "smsf-agent": "ai",
  "compliance-reviewer": "ai",
  "mp-email": "ai",
  "team-planner": "ai",
  "transcription": "ai",
  "ag-news-digest": "ai",
  "docket-reader": "ai",
  "unit-trust": "records",
  "proposal-engine": "records",
  "sma-dashboard": "records",
  "share-registry": "records",
  "advice-management": "records",
  "smsf-intake": "workflows",
  "fact-find": "workflows",
  "strategy-papers": "workflows",
  "csat": "workflows",
  "landing-platform": "workflows",
  "irep-claim": "automation",
  "irep-quote": "automation",
  "orange-analytics": "automation",
  "refurb-price": "automation",
  "asx-scanner": "automation",
  "invoice-payments": "automation",
  "invoice-filer": "automation",
  "feedlot-margins": "automation",
  "fuel-map": "automation",
  "pasture-biomass": "automation",
  "ai-mds": "platform",
  "phishing-sim": "platform",
  "unreeled": "apps",
  "unshorted": "apps",
  "trend-following": "research",
  "finance-alerts": "research",
};

/** Approximate ship month per project (YYYY-MM), or the month work began on one still in development. */
const DATES: Record<string, string> = {
  "orange-analytics": "2024-08",
  "refurb-price": "2024-11",
  "irep-quote": "2025-04",
  "irep-claim": "2025-07",
  "finance-alerts": "2026-02",
  "team-planner": "2026-03",
  "proposal-engine": "2026-04",
  "fact-find": "2026-04",
  "share-registry": "2026-04",
  "strategy-papers": "2026-04",
  "transcription": "2026-04",
  "smsf-agent": "2026-04",
  "asx-scanner": "2026-05",
  "sma-dashboard": "2026-05",
  "unit-trust": "2026-07",
  "trend-following": "2026-05",
  "smsf-intake": "2026-05",
  "compliance-reviewer": "2026-12",
  "ai-mds": "2026-06",
  "csat": "2026-06",
  "landing-platform": "2026-06",
  "mp-email": "2026-06",
  "claude-rollout": "2026-06",
  "advice-management": "2026-07",
  "phishing-sim": "2026-07",
  "invoice-payments": "2026-09",
  "ag-news-digest": "2026-08",
  "invoice-filer": "2026-09",
  "feedlot-margins": "2026-11",
  "docket-reader": "2026-08",
  "fuel-map": "2026-11",
  "pasture-biomass": "2026-10",
  "unreeled": "2026-11",
  "unshorted": "2026-11",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Jul 2026", for pages and the machine-readable twins. */
export function formatProjectMonth(ym: string): string {
  const [y, m] = ym.split("-");
  return `${MONTHS[Number(m ?? "1") - 1] ?? ""} ${y ?? ""}`.trim();
}

export interface DatedProject extends Project {
  date: string;
  lane: Lane;
}

/** The order the general brief draws on; a featured project missing from the list goes last. */
const FEATURED_ORDER = [
  "unit-trust",
  "claude-rollout",
  "smsf-intake",
  "smsf-agent",
  "proposal-engine",
  "compliance-reviewer",
  "irep-claim",
  "team-planner",
  "mp-email",
];

const featuredRank = (id: string) => {
  const i = FEATURED_ORDER.indexOf(id);
  return i === -1 ? FEATURED_ORDER.length : i;
};

export const FEATURED = PROJECTS.filter((p) => p.featured).sort(
  (a, b) => featuredRank(a.id) - featuredRank(b.id)
);

/** Systems built at the financial institution. The rollout is work, not a system. */
export const FIRM_SYSTEMS = PROJECTS.filter(
  (p) => p.context.startsWith("A financial institution") && p.kind !== "program"
);

export interface TimeSaved {
  /** hours a month; a range counts at its low end */
  hours: number;
  /** the figure to print, in hours a month ("150", "10–20") */
  display: string;
  provenance: Provenance;
}

/**
 * The time a project saves, read from its first time-saving metric
 * ("~150 hrs/mo", "~10–20 hrs/mo", "~120 hrs/yr", "~20 hrs/wk"), or null.
 */
export function timeSaved(p: Project): TimeSaved | null {
  for (const m of p.metrics) {
    const match = m.label.match(/([\d.]+)(\s*[–-]\s*[\d.]+)?\s*hrs\/(mo|wk|yr)\b/);
    if (!match) continue;
    const n = Number(match[1]);
    if (match[3] === "mo") {
      return { hours: n, display: match[1] + (match[2]?.replace(/\s/g, "") ?? ""), provenance: m.provenance };
    }
    const hours = match[3] === "wk" ? (n * 52) / 12 : n / 12;
    return { hours, display: String(Math.round(hours)), provenance: m.provenance };
  }
  return null;
}

/** Hours a month the firm's teams report the systems save; my estimates are left out. */
export const FIRM_TEAM_HOURS = FIRM_SYSTEMS.reduce((sum, p) => {
  const t = timeSaved(p);
  return t?.provenance === "team" ? sum + t.hours : sum;
}, 0);

/** The full ledger, newest first. */
export const LEDGER: DatedProject[] = PROJECTS.map((p) => ({
  ...p,
  date: DATES[p.id] ?? "2026-01",
  lane: LANE_OF[p.id] ?? "automation",
})).sort((a, b) => b.date.localeCompare(a.date));

export function getProject(id: string): DatedProject | undefined {
  return LEDGER.find((p) => p.id === id);
}

/** An entry's own words: the only text a brief, an answer or a highlight may quote. */
export function entryText(p: Project): string {
  return `${p.summary} ${p.detail} ${p.note}`.replace(/\s+/g, " ").trim();
}

export interface LaneTotal {
  lane: Lane;
  title: string;
  blurb: string;
  entries: DatedProject[];
  /** hours a month, split by who reported them */
  teamHours: number;
  selfHours: number;
}

/** The register's lanes, each with its entries (most hours first) and its subtotals. */
export const LANE_TOTALS: LaneTotal[] = LANES.map((l) => {
  const entries = LEDGER.filter((p) => p.lane === l.id).sort(
    (a, b) => (timeSaved(b)?.hours ?? 0) - (timeSaved(a)?.hours ?? 0) || b.date.localeCompare(a.date)
  );
  const sum = (who: Provenance) =>
    entries.reduce((n, p) => {
      const t = timeSaved(p);
      return t?.provenance === who ? n + t.hours : n;
    }, 0);
  return { lane: l.id, title: l.title, blurb: l.blurb, entries, teamHours: sum("team"), selfHours: sum("self") };
});
