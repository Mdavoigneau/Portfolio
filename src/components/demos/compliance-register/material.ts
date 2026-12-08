/**
 * The marketing pieces in the miniature's register, and what Claude finds in
 * them. All of it is invented: the advice firm, its two licensed entities,
 * the portfolio, every word on every file.
 *
 * Uploads are precomposed. Each file revision below stands for the bytes
 * production would store; "uploading" one adds its row through addFile, with
 * the same name replacing the same file, as production does.
 *
 * Claude's checks are precomputed. In production Claude reads the rulebook
 * and the files and writes the findings itself, then saves them with
 * save_findings. Here each issue lists the file revisions that carry it, and
 * precomputedCheck() writes up what a check of the current files would find:
 * open where a file still carries the issue, resolved where an earlier check
 * found it and the files no longer do. When an issue was found before, the
 * check passes the earlier finding's id, as Claude is told to; saveFindings
 * then keeps it or numbers it on (numberFindings).
 */

import { currentRulebook, teamById, userById, type Db, type FindingItem, type NewFile, type TeamKind } from "./logic";

/** What a file says, line by line, for the page's preview. */
export type Preview = ReadonlyArray<{ part: string; text: string }>;

export interface Revision extends NewFile {
  /** What a reader sees in it. */
  preview: Preview;
  /** What changed, in the words of whoever uploads this revision. */
  change?: string;
}

const HTML = "text/html";
const PNG = "image/png";

/** A sha256 for a revision: invented, but fixed, so the same revision always has the same one. */
function digest(seed: string): string {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  let out = "";
  for (let i = 0; i < 8; i += 1) {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    out += h.toString(16).padStart(8, "0");
  }
  return out;
}

function revision(path: string, name: string, mime: string, size: number, preview: Preview, change?: string): Revision {
  return { path, name, mime, size, sha256: digest(path), preview, ...(change ? { change } : {}) };
}

const PERIOD = "Our income portfolio returned 9.2% a year from Jan 2022 to Sep 2026, after fees";
const WARNING = "Past performance is not a reliable indicator of future performance. Source: Ferncastle Research.";
const EMAIL_BODY =
  "The Ferncastle Income Model Portfolio brings the income ideas our advisers use most into one portfolio, rebalanced each quarter. Ask your adviser whether it suits you.";
const WEALTH_FOOTER = "Ferncastle Wealth Partners. General information only, not advice about your own situation.";

/** Every file revision, by path. */
export const REVISIONS: Record<string, Revision> = Object.fromEntries(
  [
    // ── The launch: the submission the visitor takes through review ──
    revision("launch-email@1", "launch-email.html", HTML, 18_644, [
      { part: "Subject", text: "Steady income, now in one portfolio" },
      { part: "Headline", text: "Our income portfolio returned 9.2% a year" },
      { part: "Body", text: EMAIL_BODY },
      { part: "Footer", text: WEALTH_FOOTER },
    ]),
    revision(
      "launch-email@2",
      "launch-email.html",
      HTML,
      19_212,
      [
        { part: "Subject", text: "Steady income, now in one portfolio" },
        { part: "Headline", text: PERIOD },
        { part: "Body", text: EMAIL_BODY },
        { part: "Footer", text: `${WARNING} ${WEALTH_FOOTER}` },
      ],
      "Period, source and past performance warning added to the email.",
    ),
    revision(
      "launch-email@3",
      "launch-email.html",
      HTML,
      19_240,
      [
        { part: "Subject", text: "Steady income, now in one portfolio" },
        { part: "Headline", text: PERIOD },
        { part: "Under it", text: WARNING },
        { part: "Body", text: EMAIL_BODY },
        { part: "Footer", text: WEALTH_FOOTER },
      ],
      "The warning now sits on the line under the figure.",
    ),
    revision("social-tile@1", "social-tile.png", PNG, 241_380, [
      { part: "On the image", text: "Income ideas, in one portfolio. Book a free portfolio review." },
      { part: "Footer", text: "Ferncastle Markets. General advice only." },
    ]),
    revision(
      "social-tile@2",
      "social-tile.png",
      PNG,
      244_016,
      [
        { part: "On the image", text: "Income ideas, in one portfolio. Book a portfolio review with your adviser." },
        { part: "Footer", text: "Ferncastle Wealth Partners. A review is personal advice from a licensed adviser." },
      ],
      "The tile speaks as Ferncastle Wealth Partners.",
    ),

    // ── The rest of the register ──
    revision("morning-note@1", "morning-note-template.html", HTML, 12_288, [
      { part: "Headline", text: "The morning note: markets before the open" },
      { part: "Body", text: "Three things our research desk is watching today, in five minutes' reading." },
      { part: "Footer", text: "Ferncastle Markets. General advice only: it does not take your objectives, financial situation or needs into account." },
    ]),
    revision("invite@1", "retirement-evening-invite.pdf", "application/pdf", 402_112, [
      { part: "Headline", text: "An evening on retirement income" },
      { part: "Body", text: "Join two of our advisers for an hour on drawing an income in retirement. Drinks from 5.30 pm." },
      { part: "After the evening", text: "An adviser will call every guest in the following week to talk about their portfolio." },
      { part: "Footer", text: "Ferncastle Wealth Partners." },
    ]),
    revision(
      "invite@2",
      "retirement-evening-invite.pdf",
      "application/pdf",
      398_336,
      [
        { part: "Headline", text: "An evening on retirement income" },
        { part: "Body", text: "Join two of our advisers for an hour on drawing an income in retirement. Drinks from 5.30 pm." },
        { part: "After the evening", text: "Would you like a call afterwards? Tick the box on the RSVP form and an adviser will be in touch." },
        { part: "Footer", text: "Ferncastle Wealth Partners." },
      ],
      "The call after the evening is now something guests ask for on the RSVP form.",
    ),
    revision("bond-banner@1", "bond-rates-banner.png", PNG, 96_512, [
      { part: "On the image", text: "Bond rates are up. See what that means for your portfolio." },
      { part: "Footer", text: "Ferncastle Markets. General advice only." },
    ]),
    revision("research-hub@1", "research-hub.html", HTML, 26_870, [
      { part: "Headline", text: "Market research, every morning" },
      { part: "Body", text: "Daily notes from the Ferncastle Markets research desk, with the reasoning behind each idea." },
      { part: "Form", text: "Email me the morning note" },
      { part: "Footer", text: "General advice only: it does not take your objectives, financial situation or needs into account." },
    ]),
    revision("trading-hours@1", "trading-hours-tile.png", PNG, 158_720, [
      { part: "On the image", text: "Our Christmas trading hours" },
      { part: "Body", text: "Closed 25 to 28 Dec and on 1 Jan. Open 29 to 31 Dec, 9 am to 1 pm." },
      { part: "Footer", text: "Ferncastle Markets." },
    ]),
    revision("outlook-slides@1", "market-outlook-q1.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", 3_145_728, [
      { part: "Slide 1", text: "Market outlook, first quarter 2027" },
      { part: "Slide 9", text: "We expect Australian shares to return 7% in 2027." },
      { part: "Slide 14", text: "Ferncastle Markets. General advice only." },
    ]),
    revision("adviser-video@1", "adviser-profile.mp4", "video/mp4", 48_234_496, [
      { part: "Video", text: "A 1 min 40 s profile of one of our advisers, filmed in the office. It plays on the submission's page." },
    ]),
    revision("newsletter@1", "newsletter-december.html", HTML, 21_504, [
      { part: "Headline", text: "December: the year in review" },
      { part: "Body", text: "A look back at the year with our advisers, and the days our offices close over the holidays." },
      { part: "Footer", text: "Ferncastle Wealth Partners." },
    ]),
  ].map((r) => [r.path, r]),
);

export function revisionOf(path: string): Revision | undefined {
  return REVISIONS[path];
}

/** The file as an upload hands it to addFile: its name, type, size, digest and where its bytes are. */
export function upload(path: string): NewFile {
  const r = REVISIONS[path];
  if (!r) throw new Error(`No file revision ${path}.`);
  return { name: r.name, mime: r.mime, size: r.size, sha256: r.sha256, path: r.path };
}

/** The revisions in a submission's current version, by path. */
export function currentPaths(db: Db, submissionId: number): string[] {
  const sub = db.submissions.find((s) => s.id === submissionId);
  const version = db.versions.find((v) => v.submission_id === submissionId && v.n === sub?.current_version);
  return db.files.filter((f) => f.version_id === version?.id).map((f) => f.path);
}

/**
 * The revisions that can come up for a file of a submission: for the launch,
 * the next revision of each file the version holds. Uploading is offered for
 * these only, since the bytes are precomposed.
 */
export const UPLOADS: Record<string, readonly string[]> = {
  "launch-email.html": ["launch-email@1", "launch-email@2", "launch-email@3"],
  "social-tile.png": ["social-tile@1", "social-tile@2"],
};

/** What a check can find. Each issue is written up in the same words every time it is found. */
interface Issue {
  severity: "critical" | "minor";
  text: string;
  reference: string;
  fix: string;
  /** The file revisions that carry it. */
  in: readonly string[];
  /** The teams whose draft review notes include it; a pre-check runs the whole rulebook. */
  teams: readonly TeamKind[];
}

const ISSUES: readonly Issue[] = [
  {
    severity: "critical",
    text: "The email's headline gives a return of 9.2% a year with no period, no source and no warning that past performance is not a reliable indicator of future performance.",
    reference: "RG 53, past performance; rulebook check 5",
    fix: "Give the period and the source with the figure, and put the past performance warning next to it.",
    in: ["launch-email@1"],
    teams: ["compliance"],
  },
  {
    severity: "critical",
    text: "The tile offers a free portfolio review, which is personal advice, but it speaks as Ferncastle Markets, which gives general advice only.",
    reference: "RG 234, nature and scope of advice; rulebook, who is speaking",
    fix: "Speak as Ferncastle Wealth Partners, whose advisers give the review, and replace the general advice footer.",
    in: ["social-tile@1"],
    teams: ["compliance"],
  },
  {
    severity: "minor",
    text: "The past performance warning sits in the footer, well below the 9.2% figure it qualifies, so a reader takes in the figure without it.",
    reference: "RG 234, prominence of warnings; RG 53; rulebook checks 2 and 5",
    fix: "Move the warning to the line under the figure.",
    in: ["launch-email@2"],
    teams: ["design", "compliance"],
  },
  {
    severity: "critical",
    text: "The invitation says an adviser will call every guest after the evening to talk about their portfolio. Guests asked for a seat at an event, not for a call about a product.",
    reference: "RG 38, hawking; rulebook check 4",
    fix: "Make the call something guests ask for: a box on the RSVP form.",
    in: ["invite@1"],
    teams: ["compliance"],
  },
  {
    severity: "critical",
    text: "Slide 9 forecasts a 7% return for Australian shares in 2027 without the assumptions behind it or a statement that it is not guaranteed.",
    reference: "RG 234, forecasts; rulebook check 3",
    fix: "State the assumptions on the slide and say plainly that the forecast is not guaranteed.",
    in: ["outlook-slides@1"],
    teams: ["compliance"],
  },
];

/** A finding as a check hands it to save_findings: with the earlier id when it is the same issue, or none. */
export type CheckedItem = Omit<FindingItem, "id"> & { id?: string };

/**
 * What Claude's check of these files finds, precomputed: for a pre-check the
 * whole rulebook, for draft review notes only what the reviewing team checks.
 * `earlier` is every finding saved on the submission, oldest first.
 */
export function precomputedCheck(input: {
  kind: "precheck" | "review_notes";
  team: TeamKind | null;
  paths: readonly string[];
  earlier: ReadonlyArray<readonly FindingItem[]>;
  rulebookVersion: number;
}): { summary: string; items: CheckedItem[] } {
  const relevant = ISSUES.filter((issue) => input.kind === "precheck" || (input.team !== null && issue.teams.includes(input.team)));
  // The latest id each issue was saved under, when it was found before.
  const earlierId = (issue: Issue) => [...input.earlier].reverse().flat().find((item) => item.text === issue.text)?.id;
  const items: CheckedItem[] = [];
  for (const issue of relevant) {
    const open = issue.in.some((path) => input.paths.includes(path));
    const id = earlierId(issue);
    if (!open && id === undefined) continue;
    items.push({
      ...(id ? { id } : {}),
      severity: issue.severity,
      text: issue.text,
      reference: issue.reference,
      fix: issue.fix,
      status: open ? "open" : "resolved",
    });
  }

  const open = items.filter((item) => item.status === "open");
  const critical = open.filter((item) => item.severity === "critical").length;
  const resolved = items.length - open.length;
  // A team other than Compliance checks only its own line, so it says so rather than clearing the whole rulebook.
  const wholeRulebook = input.kind === "precheck" || input.team === "compliance";
  const video = input.paths.some((path) => revisionOf(path)?.mime.startsWith("video/"));
  const figures = wholeRulebook && input.paths.some((path) => path.startsWith("launch-email@"));
  const summary = [
    items.length === 0
      ? wholeRulebook
        ? `No issues found against rulebook v${input.rulebookVersion}.`
        : "Nothing to raise on what this team checks. The rest of the rulebook is for Compliance."
      : open.length === 0
        ? `Nothing is open against rulebook v${input.rulebookVersion}.`
        : `${open.length} open against rulebook v${input.rulebookVersion}: ${[critical ? `${critical} critical` : "", open.length - critical ? `${open.length - critical} minor` : ""].filter(Boolean).join(", ")}.`,
    resolved > 0 ? `${resolved === 1 ? "1 finding" : `${resolved} findings`} from an earlier check ${resolved === 1 ? "is" : "are"} now fixed.` : "",
    video ? "The video cannot be read: someone has to watch it on the page." : "",
    figures ? "Cannot verify from the material: the 9.2% figure, which Research should confirm against its own numbers." : "",
  ]
    .filter(Boolean)
    .join(" ");
  return { summary, items };
}

/**
 * The save_findings call a check ends with, as the person's own Claude would
 * make it: a pre-check from the submitter's side, or draft review notes from
 * the team whose turn it is, against the current rulebook. The rules on who
 * may save which are saveFindings', so this only writes the call.
 */
export interface CheckCall {
  type: "save_findings";
  actorId: number;
  via: "claude";
  submissionId: number;
  kind: "precheck" | "review_notes";
  summary: string;
  items: CheckedItem[];
  rulebookVersion: number;
}

export function checkCall(db: Db, actorId: number, submissionId: number, kind: "precheck" | "review_notes"): CheckCall {
  const rulebookVersion = currentRulebook(db).version;
  const { summary, items } = precomputedCheck({
    kind,
    team: teamById(db, userById(db, actorId)?.team_id ?? null)?.kind ?? null,
    paths: currentPaths(db, submissionId),
    earlier: db.findings
      .filter((f) => f.submission_id === submissionId)
      .sort((a, b) => a.id - b.id)
      .map((f) => f.items),
    rulebookVersion,
  });
  return { type: "save_findings", actorId, via: "claude", submissionId, kind, summary, items, rulebookVersion };
}
