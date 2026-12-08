/**
 * The miniature's register: an invented advice firm, a financial institution
 * with two licensed entities, its people and teams, the versions of its
 * rulebook, and three weeks of submissions.
 *
 * Nothing here is typed in as a finished state. The register is built by
 * replaying what people did, action by action at the moment they did it,
 * through the same run() the buttons use, so every row, date, finding and
 * email line is one the ported rules produced. Any refusal while replaying
 * stops the build, so the seed cannot hold anything the rules would refuse.
 */

import type { Instant } from "./calendar";
import { defaultChain, runAt, stagesOf, type Action, type Db, type Decision, type RulebookVersion, type Team, type User } from "./logic";
import { checkCall, upload } from "./material";

/** The miniature's fixed day: Thursday 10 Dec 2026, from nine in the morning. */
export const START: Instant = "2026-12-10T09:00";

/** How often a team is reminded while its turn is on time (lib/notify.ts, reminderInterval: production's default). */
export const REMINDED_EVERY_DAYS = 2;

export const TEAMS: Team[] = [
  { id: 1, name: "Marketing", kind: "marketing", checks: "", turnaround_days: 2 },
  { id: 2, name: "Design", kind: "design", checks: "", turnaround_days: 2 },
  { id: 3, name: "Research", kind: "other", checks: "That every figure, rate and period quoted matches the research desk's own numbers.", turnaround_days: 3 },
  { id: 4, name: "Compliance", kind: "compliance", checks: "", turnaround_days: 3 },
];

/** The people, by the id each one has in the register. */
export const PEOPLE = { imogen: 1, esme: 2, felix: 3, tomas: 4, annika: 5, callum: 6, odile: 7 } as const;

function person(id: number, name: string, team_id: number, ticks: Partial<User> = {}): User {
  return {
    id,
    name,
    team_id,
    role: "member",
    active: true,
    can_create_submissions: false,
    can_change_flow: false,
    can_change_files: false,
    sets_next_round: false,
    ...ticks,
  };
}

/** The ticks are the ones an admin gives on the Admin page. */
export const USERS: User[] = [
  person(PEOPLE.imogen, "Imogen Ashby", 1, { can_create_submissions: true }),
  // Leads Marketing: sets the next round after Compliance asks for changes, and orchestrates reviews.
  person(PEOPLE.esme, "Esme Okonkwo", 1, { can_create_submissions: true, sets_next_round: true, can_change_flow: true }),
  person(PEOPLE.felix, "Felix Haldane", 2),
  // A designer allowed to change the files, so able to make a change Design asks for.
  person(PEOPLE.tomas, "Tomás Quintero", 2, { can_change_files: true }),
  person(PEOPLE.annika, "Annika Brandt", 4),
  person(PEOPLE.callum, "Callum Adeyemi", 4),
  person(PEOPLE.odile, "Odile Petrakis", 3),
];

// ── The rulebook ─────────────────────────────────────────────────────────────
// Invented rule text. It cites only ASIC's public regulatory guides, by number:
// RG 234 (advertising financial products and advice services), RG 38 (the
// hawking prohibition) and RG 53 (past performance in promotional material).
//
// Version 1 is the starter the register is seeded with, as production seeds
// one: it rests on RG 234 and RG 38, and nobody in Compliance has saved it, so
// it has no author. Compliance's own versions follow.

const INTRO = `# Marketing rulebook

## What a check is for

Claude helps someone check marketing material before Compliance reviews it. A check is advice to a person. Nothing is approved by a check: approval is a decision a person makes in the register, under their own name.

## Who is speaking

- Ferncastle Markets gives general advice only. Nothing it publishes may read as advice fitted to one reader's objectives, situation or needs.
- Ferncastle Wealth Partners gives personal advice through its advisers. Its marketing is still not personal advice, and promises no outcome.
- Material that does not say which entity is speaking, names the wrong one, or mixes the two is critical.

## What to check
`;

const WRITE_UP = `## How to write it up

For each issue: the severity, where it is, the words at fault, the reference, and a fix.

- Critical: it could mislead about return, risk, cost or the service, a required warning is missing, or the entity is wrong.
- Minor: clarity, prominence or format.

A check never calls material approved or ready to publish. When it finds nothing, it says "No issues found against rulebook v" with the version number.
`;

const BALANCE = "1. Balance (RG 234). The benefits are no louder than the risks, and small print elsewhere does not correct a headline.";
const WARNINGS = "2. Warnings (RG 234). Every warning can be read at the size the piece is published, on first viewing.";
const FORECASTS = "3. Forecasts (RG 234). A forecast rests on stated, reasonable assumptions and says it is not guaranteed.";
const CALLS = "4. Calls nobody asked for (RG 38). Nothing may lead to a product being offered in a call or a meeting the person did not ask for.";
const PAST =
  "5. Past performance (RG 53). Every return shows its period and its source, with a warning that past performance is not a reliable indicator of future performance.";

export const RULEBOOK: RulebookVersion[] = [
  {
    version: 1,
    body: `${INTRO}
${BALANCE}
${WARNINGS}
${FORECASTS}
${CALLS}

${WRITE_UP}`,
    note: "Starter draft, based on RG 234 and RG 38. Not yet read through by Compliance.",
    created_by: null,
    created_at: "2026-11-02T10:15",
  },
  {
    version: 2,
    body: `${INTRO}
${BALANCE}
${WARNINGS}
${FORECASTS}
${CALLS}
${PAST}

${WRITE_UP}`,
    note: "Read through by Compliance. Added a check for past performance (RG 53).",
    created_by: PEOPLE.callum,
    created_at: "2026-11-16T08:30",
  },
  {
    version: 3,
    body: `${INTRO}
${BALANCE}
2. Warnings (RG 234). Every warning can be read at the size the piece is published, on first viewing, and sits next to the claim it qualifies.
${FORECASTS}
${CALLS}
5. Past performance (RG 53). Every return shows its period and its source, with the warning that past performance is not a reliable indicator of future performance on the line next to the figure.

${WRITE_UP}`,
    note: "Warnings now sit next to the claim they qualify, and a past performance warning on the line next to the figure.",
    created_by: PEOPLE.annika,
    created_at: "2026-12-01T16:40",
  },
];

// ── Three weeks of submissions, replayed ─────────────────────────────────────

/** The submission the visitor takes through review: a draft Imogen started this morning. */
export const FOCUS_ID = 9;

function build(): Db {
  let db: Db = {
    clock: "2026-11-02T09:00",
    teams: TEAMS,
    users: USERS,
    submissions: [],
    versions: [],
    files: [],
    stages: [],
    events: [],
    findings: [],
    rulebook: RULEBOOK,
    lastId: { submissions: 0, versions: 0, files: 0, stages: 0, events: 0, findings: 0 },
  };

  const at = (instant: Instant, action: Action) => {
    const out = runAt(db, action, instant);
    if (!out.ok) throw new Error(`The seed was refused at ${instant}: ${out.message}`);
    db = out.db;
  };
  // A decision is bound to the version and the turn on screen, as on the page.
  const decide = (instant: Instant, actorId: number, submissionId: number, decision: Decision, note: string) => {
    const sub = db.submissions.find((s) => s.id === submissionId);
    const stage = stagesOf(db, submissionId).find((s) => s.status === "pending");
    at(instant, {
      type: "decide",
      actorId,
      via: "web",
      submissionId,
      decision,
      note,
      seen: { version: sub?.current_version ?? 0, stage: stage?.position ?? 0 },
    });
  };
  // Unless a submission names its review order, it takes the one the new-submission form offers: Design, then Compliance (defaultChain).
  const create = (instant: Instant, actorId: number, s: { title: string; division: "markets" | "wealth"; channel: string; brief: string; chain?: number[]; neededBy?: string }) =>
    at(instant, {
      type: "create_submission",
      actorId,
      via: "web",
      title: s.title,
      division: s.division,
      channel: s.channel,
      brief: s.brief,
      chain: s.chain ?? defaultChain(db, actorId),
      neededBy: s.neededBy ?? null,
    });
  const add = (instant: Instant, actorId: number, submissionId: number, path: string) =>
    at(instant, { type: "add_file", actorId, via: "web", submissionId, file: upload(path) });
  const handOver = (instant: Instant, actorId: number, submissionId: number, note?: string) =>
    at(instant, { type: "hand_over", actorId, via: "web", submissionId, ...(note ? { note } : {}) });
  const check = (instant: Instant, actorId: number, submissionId: number) => at(instant, checkCall(db, actorId, submissionId, "precheck"));

  const { imogen, esme, felix, tomas, annika, callum } = PEOPLE;

  // MC-0001: released on the first round.
  create("2026-11-16T09:05", imogen, {
    title: "Markets morning note, November template",
    division: "markets",
    channel: "Email",
    brief: "The template the research desk fills in each morning. Only the wording around the notes changes.",
  });
  add("2026-11-16T09:08", imogen, 1, "morning-note@1");
  handOver("2026-11-16T09:10", imogen, 1);
  decide("2026-11-17T11:20", felix, 1, "approve", "");
  decide("2026-11-19T14:02", annika, 1, "approve", "The footer carries the general advice warning in the house wording.");

  // MC-0002: Compliance sent it back over a call nobody asked for, then released version 2.
  create("2026-11-18T10:00", esme, {
    title: "Retirement income evening: invitation",
    division: "wealth",
    channel: "Event",
    brief: "Invitation to an evening for existing clients nearing retirement. PDF to email and print.",
  });
  add("2026-11-18T10:04", esme, 2, "invite@1");
  check("2026-11-18T10:20", esme, 2);
  handOver("2026-11-18T10:31", esme, 2);
  decide("2026-11-19T15:12", tomas, 2, "approve", "");
  decide(
    "2026-11-24T09:40",
    callum,
    2,
    "request_changes",
    "F1: the line about calling every guest has to go. A call about their portfolio is only for guests who ask for one.",
  );
  at("2026-11-24T11:02", { type: "set_review_order", actorId: esme, via: "web", submissionId: 2, teams: defaultChain(db, esme) });
  at("2026-11-24T11:05", { type: "start_version", actorId: esme, via: "web", submissionId: 2 });
  add("2026-11-24T11:20", esme, 2, "invite@2");
  check("2026-11-24T11:26", esme, 2);
  handOver("2026-11-24T11:30", esme, 2, "The call after the evening is now something guests ask for on the RSVP form.");
  decide("2026-11-25T10:15", felix, 2, "approve", "");
  decide("2026-11-27T16:45", annika, 2, "approve", "");

  // MC-0003: Design sent it back, and Imogen withdrew it.
  create("2026-11-20T13:00", imogen, {
    title: "Spring bond rates banner",
    division: "markets",
    channel: "Website",
    brief: "Homepage banner pointing to the bond rates explainer.",
  });
  add("2026-11-20T13:05", imogen, 3, "bond-banner@1");
  handOver("2026-11-20T13:09", imogen, 3);
  decide(
    "2026-11-23T10:30",
    felix,
    3,
    "request_changes",
    "The rate in the image is last week's. Set into the image, it would be out of date the day the banner went up.",
  );
  at("2026-11-26T09:15", { type: "withdraw", actorId: imogen, via: "web", submissionId: 3 });

  // MC-0004: with Research since Wednesday 2 Dec, three working days to turn it round. Late.
  create("2026-11-30T14:00", imogen, {
    title: "Research hub landing page",
    division: "markets",
    channel: "Website",
    brief: "A landing page for the research desk's daily notes, with a sign-up for the morning email.",
    chain: [2, 3, 4],
  });
  add("2026-11-30T14:06", imogen, 4, "research-hub@1");
  handOver("2026-12-01T09:30", imogen, 4);
  decide("2026-12-02T10:00", tomas, 4, "approve", "");

  // MC-0005: with Compliance since Friday 4 Dec. Late.
  create("2026-12-03T09:20", esme, {
    title: "Christmas trading hours tile",
    division: "markets",
    channel: "Social",
    brief: "One tile with the holiday trading hours, for every channel.",
  });
  add("2026-12-03T09:24", esme, 5, "trading-hours@1");
  handOver("2026-12-03T09:30", esme, 5);
  decide("2026-12-04T11:10", felix, 5, "approve", "");

  // MC-0006: Compliance asked for changes, and the next round waits on Esme.
  create("2026-12-04T15:00", esme, {
    title: "Quarterly market outlook webinar slides",
    division: "markets",
    channel: "Webinar",
    brief: "Slides for the first quarter outlook webinar on 14 Jan 2027.",
  });
  add("2026-12-04T15:05", esme, 6, "outlook-slides@1");
  handOver("2026-12-04T15:12", esme, 6);
  decide("2026-12-07T10:40", tomas, 6, "approve", "");
  decide(
    "2026-12-08T16:05",
    callum,
    6,
    "request_changes",
    "Slide 9 forecasts a 7% return with no assumptions and no statement that it is not guaranteed. Add both, or take the figure out.",
  );

  // MC-0007: needed by Wed 16 Dec, so Design's turn is due Fri 11 Dec. Due soon.
  create("2026-12-07T09:30", imogen, {
    title: "Adviser profile video",
    division: "wealth",
    channel: "Video",
    brief: "A short profile of one of our advisers, for the website and social.",
    neededBy: "2026-12-16",
  });
  add("2026-12-07T09:40", imogen, 7, "adviser-video@1");
  handOver("2026-12-08T09:15", imogen, 7);

  // MC-0008: a draft with its file in, not sent yet.
  create("2026-12-09T14:30", imogen, {
    title: "Client newsletter, December",
    division: "wealth",
    channel: "Email",
    brief: "The December newsletter for existing clients.",
  });
  add("2026-12-09T14:41", imogen, 8, "newsletter@1");

  // MC-0009: started this morning, no files yet.
  create("2026-12-10T08:40", imogen, {
    title: "Income portfolio launch",
    division: "wealth",
    channel: "Email and social",
    brief: "Launch of the Ferncastle Income Model Portfolio to existing clients: one email, and one tile for social. Goes out with the January newsletter.",
    neededBy: "2026-12-18",
  });

  return { ...db, clock: START };
}

/** The register as it stands on the morning of the fixed day. */
export const INITIAL: Db = build();
