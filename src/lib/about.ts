import { FIRM_SYSTEMS } from "./projects";
import { FIRM_IN_PRODUCTION } from "./site";

/**
 * The words about me that are not in the ledger. They live here, not in a component, so the
 * page, its Markdown twin and the agent all read the same text.
 */

export const HEADLINE = "I build AI and automation that teams actually use.";

export const LEAD = `I sit with the people doing the work, find what eats their week, and build the tool that gives it back. At a Sydney financial firm, that meant rolling Claude out to ~30 staff and putting ${FIRM_IN_PRODUCTION} systems into production in six months.`;

export const ABOUT_LEAD = "I care more about why a number is right than which library produced it.";

export const ABOUT: string[] = [
  `I'm a master's-qualified software engineer in Sydney, originally from France. I like building things end-to-end, from the front-end down to the box they run on. Over six months at a Sydney financial institution I built ${FIRM_SYSTEMS.length} systems with its teams, across private wealth, funds administration, SMSF and compliance, and rolled Claude out to its ~30 staff. Back in France I automated a government-incentive claims process, and ran a phone-repair business myself, which taught me more about where real processes break than any course did.`,
  "From August to November 2026 I worked for an agricultural group. I listened to the accounts team, chose Power Apps and Power Automate because they already worked in Microsoft 365, learnt the new stack and delivered their invoice payments app, in use since September. An invoice filer that reads the accounts mailbox each night followed, then a harvest docket reader that reads photos of handwritten dockets so the team logs them faster than by hand, the feedlot's gross-margin reporting, and a diesel map that steers the truck drivers to partner servos to save on fuel. Learning the stack a team already runs is part of the job, and I'll keep doing it: it is what makes a tool they keep using.",
  "I work from first principles and try to stay honest about the edges of what I know. I derive the maths by hand when it matters, put audit logging and human-review gates wherever data is sensitive, and keep things lean. I'm happiest owning a problem end-to-end with room to think, and I'd always rather tell you exactly what I have and haven't done than oversell it.",
  "Off the clock I invest in equities and derivatives, and a fair bit of what I build is for that. During the 2021 crypto cycle a close friend, Gauthier (now a quant in Dubai), and I spent the better part of a year trying to understand the machinery underneath it: order books, derivatives, how settlement actually works. We'd take a thesis, argue it, break it, and start again. Otherwise you'll find me on a cycling tour, training for a half marathon or travelling for the culture.",
];

export interface Degree {
  qualification: string;
  detail: string;
}

export const DEGREES: Degree[] = [
  {
    qualification: "M.Sc. Digital Sciences & Management (MIAGE)",
    detail: "Université de Bordeaux, 2022 to 2024, first-class honours (distinction average).",
  },
  {
    qualification: "B.Sc. Computer Science & IT Systems (MIAGE)",
    detail: "Université de Bordeaux, 2019 to 2022, first-class honours, top of graduating class.",
  },
];

export const EDUCATION_NOTE =
  "MIAGE pairs computer science with quantitative business methods: a systems-and-numbers training. Standout marks in the subjects that matter here: Probability & Statistics, Programming and Finance (16.7, 18.6 and 17 out of 20).";

export interface Fact {
  label: string;
  value: string;
}

export const FACTS: Fact[] = [
  {
    label: "Core stack",
    value: "React, TypeScript (strict), Tailwind, Radix, Node and Python, PostgreSQL and SQLite, AWS and GCP, Claude API and MCP, Power Apps and Power Automate, Azure AI Document Intelligence.",
  },
  {
    label: "Finance",
    value: "Active equities and derivatives investor; I read financial statements for fun and build the tools I wish existed.",
  },
  { label: "Languages", value: "Fluent in English and French; PTE Academic 90 out of 90 overall." },
  { label: "Based", value: "Sydney, Australia." },
];

export interface Capability {
  title: string;
  body: string;
}

export const CAPABILITIES: Capability[] = [
  {
    title: "AI that ships, not demos",
    body: "Retrieval-augmented drafting over thousands of real emails, an on-device document agent, vision OCR, and Claude exposed as live tools over MCP. Streaming, grounded in sources, with a human in the loop.",
  },
  {
    title: "Adoption, one team at a time",
    body: "Tools only matter if people use them. I rolled Claude out across a ~30-person firm by learning each team's work first, then shaping its setup, its training and the guardrails around that work.",
  },
  {
    title: "End-to-end, with the teams",
    body: "I build whole systems: a typed front-end, the API and schema behind it, auth and audit logging, and the box it runs on. The requirements come straight from the people who will use it.",
  },
  {
    title: "Security and compliance by default",
    body: "Encryption at rest (AES-256-GCM, SQLCipher), SSO with per-request revalidation, append-only audit ledgers, and human-review gates. Built for regulated data from the first commit.",
  },
  {
    title: "Finance, spoken natively",
    body: "NAV and FSC-17 unit pricing, double-entry ledgers, risk statistics, geometric annualisation, margin blends. I know the domain well enough to get the numbers right, and I invest in equities and derivatives myself.",
  },
  {
    title: "First principles and honest numbers",
    body: "Maths derived by hand where it matters, costs kept lean (most systems run on a $5 to $7 a month box), and every impact figure on this site marked with where it came from.",
  },
];

export const CONTACT_LEAD =
  "Always happy to talk, whether it's about a role, a project, or just comparing notes. Email or a call is the quickest way to reach me.";

export const WORK_NOTE =
  "Several systems here are live, regulated platforms built for a financial institution, and others run an agricultural group's accounts and operations; neither is named. Client identifiers, holdings, credentials and screenshots are deliberately left out, and the miniatures run on synthetic data. The impact figures are real, each marked with where it came from. Discretion with client data is part of the job.";
