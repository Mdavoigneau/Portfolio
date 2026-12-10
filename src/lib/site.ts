import { FIRM_SYSTEMS, FIRM_TEAM_HOURS } from "./projects";

export const SITE = {
  name: "Matteo Davoigneau",
  role: "AI & software engineer",
  location: "Sydney, Australia",
  email: "matteo.davoigneau@gmail.com",
  phone: "0481 101 988",
  phoneHref: "tel:+61481101988",
  site: "davoigneau.com",
  url: "https://davoigneau.com",
  resume: "/resume.html",
  github: "https://github.com/Mdavoigneau/Portfolio",
  linkedin: "https://www.linkedin.com/in/mdavoigneau",
} as const;

/**
 * The Cloudflare Turnstile site key for davoigneau.com. Public by design: it ships in every
 * page with an ask box. The secret half is the Worker secret TURNSTILE_SECRET_KEY, never here.
 */
export const TURNSTILE_SITE_KEY = "0x4AAAAAAGjsXusOCRDgIcd2";

/**
 * What the pages may be used for once fetched (https://contentsignals.org/): a search index
 * (search), AI answers that read a page when someone asks a question (ai-input), and training
 * models (ai-train). Sent in robots.txt and with every page served as Markdown.
 *
 * Search and AI answers are yes: the site exists to be found, by AI tools as much as by search
 * engines. Training is no: a trained model gives no credit or link back, and keeps old details
 * after a page changes. It states a preference and blocks nothing.
 */
export const CONTENT_SIGNAL = "ai-train=no, search=yes, ai-input=yes";

export interface Metric {
  value: string;
  label: string;
}

/** Systems at the firm that went live, not just built: live now, or live in an earlier version. */
export const FIRM_IN_PRODUCTION = FIRM_SYSTEMS.filter((p) => p.status === "prod" || p.wentLive).length;

/** Headline numbers, computed from the ledger so they can't drift from it. */
export const METRICS: Metric[] = [
  {
    value: String(FIRM_IN_PRODUCTION),
    label: "systems put into production in six months, at one Sydney financial firm",
  },
  { value: "~30", label: "staff onboarded onto Claude, one team at a time" },
  {
    value: `~${Math.round(FIRM_TEAM_HOURS / 10) * 10}`,
    label: "hours a month given back, as reported by the teams",
  },
  { value: "~A$330k", label: "saved a year by one automation (€200k)" },
];
