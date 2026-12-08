/**
 * What a submission is to the person looking at it, and what it asks of them
 * (lib/asked.ts).
 *
 * One place on purpose. In production the submission's page, the answer
 * Claude is given, the card shown inside Claude and the email that says "your
 * turn" all take their words from here, so a reviewer is never told one thing
 * on the page and another by Claude. In the miniature the page and the card
 * in the Claude pane both read it.
 */

import { daysLabel, daysSince, formatDay, formatDue, waitingFor, type Instant } from "./calendar";
import {
  anchorOf,
  canChangeFiles,
  canChangeFlow,
  flowOrchestrators,
  isAskedToSetNextRound,
  listTeams,
  mayAskForSignOff,
  mayChangeTurns,
  maySetNextRound,
  nextRoundSetterNames,
  signOffBar,
  signOffCandidates,
  teamCanSignOff,
  teamChecks,
  teamHasAnotherSigner,
  dueState,
  type Db,
  type Decision,
  type SignOffBar,
  type Team,
  type User,
} from "./logic";
import type { EventRow, FindingRow, RegisterRow, SubmissionDetail, TrailTurn } from "./register";

type Stage = RegisterRow["stages"][number];

/** What the page is for the person looking. Exactly one applies. */
export type View =
  | "old_version" // an earlier version, shown as it was
  | "released"
  | "withdrawn"
  | "review" // their team's turn, and they may sign off
  | "barred" // their team's turn, but they submitted or supplied this version
  | "waiting" // in review, and not theirs to decide
  | "prepare" // a draft they can work on
  | "fix" // changes were requested and the next version is open to them
  | "start_version" // changes were requested and they can start the next version
  | "set_round" // Compliance asked for changes, and they set the next round
  | "with_submitter"; // in the submitter's hands, and not theirs to change

/** What this person may do with this submission from the register's pages, and the facts the wording is made from. */
export type Standing = {
  view: View;
  /** Getting a version ready and handing it over, whichever point that is at. */
  working: boolean;
  viewingCurrent: boolean;
  /** Their own submission. An admin can do what the submitter can; this only chooses the wording. */
  mine: boolean;
  isSubmitter: boolean;
  changesFiles: boolean;
  canEdit: boolean;
  canStartVersion: boolean;
  bar: SignOffBar | null;
  canDecide: boolean;
  /** A reviewer who may make the changes themselves: allowed to change the files, with someone else in the team to sign them off. */
  canMakeChanges: boolean;
  pending: Stage | undefined;
  nextStage: Stage | undefined;
  isLastStage: boolean;
  /** Nobody in the team whose turn it is can sign this version off. */
  stuck: boolean;
  canReorder: boolean;
  /**
   * Compliance asked for changes (anchorOf): the next round, which teams
   * review the next version and in what order, is set before it goes.
   * `team` is the team that asked; `version` the version the round is for.
   */
  anchor: { team: string; version: number; roundSet: boolean } | null;
  /** This person may set the next round on the page: whoever it waits on, and anyone ticked to change the review flow. */
  setsNextRound: boolean;
  /** The next round waits on this person: one of the people ticked in Marketing, or the submitter while nobody is. */
  askedToSetRound: boolean;
  /** Who the next round waits on, by name. */
  roundSetters: string[];
  /** The next round as it was set after Compliance asked for changes: by whom ("You" for this person), when, the order. */
  roundSet: { by: string; at: Instant; order: string } | null;
  /** The order the next hand-over uses: each team's first turn only. */
  nextOrder: Stage[];
  firstTeam: string;
  canChangeTurns: boolean;
  approvedTurns: Stage[];
  turnsToCome: Stage[];
  lastRequest: EventRow | undefined;
  /** A reviewer who sent it back and is making the changes themselves, in the open version. */
  maker: { id: number; name: string; team: string | null } | null;
  isMaker: boolean;
  /** Whom this person can ask by name to sign off the turn: empty when they may not ask. */
  askable: Array<{ id: number; name: string }>;
  /** The latest time someone asked this reviewer by name to sign off this turn. */
  askedYou: EventRow | undefined;
  flowChange: EventRow | undefined;
  withdrawal: EventRow | undefined;
  reviewingTeam: Team | undefined;
  /** The latest pre-check of the version shown. */
  precheck: FindingRow | undefined;
  /** For whoever is fixing things: the last pre-check saved, even while it is still the one for the version before. */
  worklist: FindingRow | undefined;
  reviewNotes: FindingRow[];
  /** Who can move the turn on, for a reviewer who cannot. */
  whoReroutes: string[];
};

/** asked.ts, standingOf. */
export function standingOf(db: Db, user: User, detail: SubmissionDetail): Standing {
  const { row } = detail;
  const current = detail.versions.find((v) => v.n === row.version);
  const viewingCurrent = detail.shownVersion === row.version;
  const mine = user.id === row.submitterId;
  const isSubmitter = mine || user.role === "admin";
  const versionOpen = (row.status === "draft" || row.status === "changes_requested") && !current?.submitted_at;
  // The files are the submitter's to work on, an admin's, or anyone's ticked to
  // change the files (a designer making the change their team asked for).
  const changesFiles = isSubmitter || canChangeFiles(db, user.id);
  const canEdit = changesFiles && versionOpen && viewingCurrent;
  const canStartVersion = changesFiles && row.status === "changes_requested" && Boolean(current?.submitted_at);
  // Members of the team whose turn it is sign off, unless the workflow's rule
  // (signOffBar) says why not, which the page then explains.
  const subject = { id: row.id, submitted_by: row.submitterId, current_version: row.version };
  const onWaitingTeam = row.status === "in_review" && row.waitingTeamId !== null && row.waitingTeamId === user.team_id;
  const bar = onWaitingTeam ? signOffBar(db, user.id, subject) : null;
  const canDecide = onWaitingTeam && bar === null;

  const pending = row.status === "in_review" ? row.stages.find((s) => s.status === "pending") : undefined;
  const isLastStage = pending !== undefined && pending.position === Math.max(...row.stages.map((s) => s.position));
  const nextStage = pending ? row.stages.find((s) => s.status === "pending" && s.position > pending.position) : undefined;
  const stuck = pending !== undefined && !teamCanSignOff(db, pending.teamId, subject);
  const lastRequest = [...detail.events].reverse().find((e) => e.type === "changes_requested");
  // Compliance asked for changes: the next round is set before anything goes
  // out. It waits on the people ticked in Marketing (or the submitter while
  // nobody is), and anyone ticked to change the review flow can set it too.
  const held = anchorOf(db, { id: row.id, status: row.status });
  const anchor = held
    ? { team: lastRequest?.team_name ?? "Compliance", version: current?.submitted_at ? row.version + 1 : row.version, roundSet: held.roundSet }
    : null;
  const setsNextRound = anchor !== null && viewingCurrent && maySetNextRound(db, user, { submitted_by: row.submitterId });
  const askedToSetRound = setsNextRound && isAskedToSetNextRound(db, user, { submitted_by: row.submitterId });
  const roundEvent = held ? [...detail.events].reverse().find((e) => e.type === "round_set" && e.id > held.requestId) : undefined;
  // While it is in the submitter's hands, the submitter, an admin or anyone
  // ticked to change the review flow sets the order; after Compliance asked
  // for changes, only whoever may set the next round, once it is set (until
  // then the next round's own form is the one to use). The next hand-over
  // keeps each team's first turn only, so that is the order shown and edited.
  const canReorder = anchor
    ? setsNextRound && anchor.roundSet
    : (isSubmitter || canChangeFlow(db, user.id)) && (row.status === "draft" || row.status === "changes_requested") && viewingCurrent;
  const nextOrder = row.stages.filter((stage, i) => row.stages.findIndex((s) => s.teamId === stage.teamId) === i);
  // In review, someone ticked changes the turns still to come.
  const canChangeTurns = pending !== undefined && viewingCurrent && mayChangeTurns(db, user, row.id);

  // A reviewer who chose to make the changes themselves opened the next
  // version as they sent it back: until it is handed over, it is theirs.
  const maker =
    row.status === "changes_requested" &&
    versionOpen &&
    lastRequest?.data?.making === true &&
    lastRequest.version_n === row.version - 1 &&
    lastRequest.actor_id !== null
      ? { id: lastRequest.actor_id, name: lastRequest.actor_name ?? "A reviewer", team: lastRequest.team_name }
      : null;

  // Anyone in the team whose turn it is, or who orchestrates, can ask one of
  // that team by name to sign it off; a reviewer sees that they were asked.
  const askable =
    pending !== undefined && viewingCurrent && mayAskForSignOff(db, user, row.id)
      ? signOffCandidates(db, pending.teamId, subject)
          .filter((person) => person.id !== user.id)
          .map((person) => ({ id: person.id, name: person.name }))
      : [];
  const turnStart = [...detail.events].reverse().find((e) => e.type === "sent_to_team" && e.version_n === row.version)?.id ?? 0;
  const askedYou = canDecide
    ? [...detail.events].reverse().find((e) => e.type === "sign_off_asked" && e.id > turnStart && e.data?.person === user.id)
    : undefined;

  const view: View = !viewingCurrent
    ? "old_version"
    : row.status === "released"
      ? "released"
      : row.status === "withdrawn"
        ? "withdrawn"
        : row.status === "in_review"
          ? canDecide
            ? "review"
            : bar
              ? "barred"
              : "waiting"
          : canEdit
            ? row.status === "draft"
              ? "prepare"
              : "fix"
            : canStartVersion
              ? "start_version"
              : askedToSetRound && anchor && !anchor.roundSet
                ? "set_round"
                : "with_submitter";

  const precheck = detail.findings.find((f) => f.kind === "precheck" && f.version_n === detail.shownVersion);
  return {
    view,
    working: view === "prepare" || view === "fix" || view === "start_version",
    viewingCurrent,
    mine,
    isSubmitter,
    changesFiles,
    canEdit,
    canStartVersion,
    bar,
    canDecide,
    canMakeChanges:
      canDecide && changesFiles && row.waitingTeamId !== null && teamHasAnotherSigner(db, row.waitingTeamId, user.id, row.submitterId),
    pending,
    nextStage,
    isLastStage,
    stuck,
    canReorder,
    anchor,
    setsNextRound,
    askedToSetRound,
    roundSetters: nextRoundSetterNames(db, { submitted_by: row.submitterId }),
    roundSet:
      anchor?.roundSet && roundEvent
        ? {
            by: roundEvent.actor_id === user.id ? "You" : (roundEvent.actor_name ?? "Someone"),
            at: roundEvent.created_at,
            order: typeof roundEvent.data?.to === "string" ? roundEvent.data.to : nextOrder.map((s) => s.team).join(", then "),
          }
        : null,
    nextOrder,
    firstTeam: nextOrder[0]?.team ?? "the first team",
    canChangeTurns,
    approvedTurns: row.stages.filter((s) => s.status === "approved"),
    turnsToCome: row.stages.filter((s) => s.status === "pending"),
    lastRequest,
    maker,
    isMaker: maker !== null && maker.id === user.id,
    askable,
    askedYou,
    flowChange: [...detail.events].reverse().find((e) => e.type === "turns_changed" && e.version_n === row.version),
    withdrawal: detail.events.find((e) => e.type === "withdrawn"),
    reviewingTeam: pending ? listTeams(db).find((team) => team.id === pending.teamId) : undefined,
    precheck,
    worklist: precheck ?? detail.findings.find((f) => f.kind === "precheck"),
    reviewNotes: detail.findings.filter((f) => f.kind === "review_notes" && f.version_n === detail.shownVersion),
    whoReroutes:
      view === "review" && !canChangeTurns
        ? flowOrchestrators(db)
            .filter((person) => mayChangeTurns(db, person, row.id))
            .map((person) => person.name)
        : [],
  };
}

/** The label over a team's line, wherever the line is shown. */
export const CHECKS_LABEL = "What to check";

/** Who is asking a team to review, in one sentence: the page's heading for a reviewer, and the email's first line (reviewRequest). */
export function reviewRequest(who: { submitter: string; submitterTeam: string | null; team: string }): string {
  return `${who.submitter}${who.submitterTeam ? ` in ${who.submitterTeam}` : ""} has asked ${who.team} to review this before it is published.`;
}

const anyOf = new Intl.ListFormat("en-AU", { type: "disjunction" });

// The next round after Compliance asks for changes (anchorOf), in the words
// the page uses: the step and panel of whoever sets it, what everyone else is
// told, Claude's brief and the emails.

/** What is asked of whoever sets the next round (nextRoundAsk). */
export function nextRoundAsk(version: number): string {
  return `Set the next round: which teams review version ${version}, and in what order.`;
}

/** For whoever sets the next round, while it is not set (nextRoundYours). */
export function nextRoundYours(o: { team: string; version: number }): string {
  return `${o.team} asked for changes, so you set the next round before version ${o.version} is handed over: which teams review it, and in what order.`;
}

/** Who sets the next round, for everyone else while it is not set (nextRoundWait). */
export function nextRoundWait(o: { team: string; setters: string[]; version: number }): string {
  return `${o.team} asked for changes, so ${anyOf.format(o.setters)} sets the next round before version ${o.version} is handed over: which teams review it, and in what order.`;
}

/** Who sets the next round, for someone else who may set it too: anyone ticked to change the review flow (nextRoundToo). */
export function nextRoundToo(o: { team: string; setters: string[]; version: number }, where = ""): string {
  return `${nextRoundWait(o)} You can set it too${where ? `, ${where}` : ""}.`;
}

/** The next round, once it is set (nextRoundSetLine). */
export function nextRoundSetLine(o: { by: string; on: string; order: string }): string {
  return `${o.by} set the next round on ${o.on}: ${o.order}.`;
}

// The strip of rounds at the top of the page and on the card in Claude
// (reviewTrail), in the same words on both.

/** Where the next round has no turns yet: after Compliance asked for changes, until someone sets it. */
export const NEXT_ROUND_TO_SET = { team: "Next round", line: "Not set yet" };

/**
 * What a decided turn says, or one that never was in an earlier round. A turn
 * under way or still to come is said where it is shown, with its dates
 * (trailTurnLine).
 */
export function trailTurnLine(turn: TrailTurn, past: boolean, now: Instant): string | null {
  if (turn.state === "approved") return `Approved by ${turn.by ?? "a reviewer"}, ${formatDay(turn.at, now)}`;
  if (turn.state === "changes_requested") return `Changes requested by ${turn.by ?? "a reviewer"}, ${formatDay(turn.at, now)}`;
  if (turn.state === "given_on") return `Turn given to ${turn.to ?? "another team"}, ${formatDay(turn.at, now)}`;
  return past ? "Not decided" : null;
}

export type StepId = "open" | "files" | "context" | "decide" | "round" | "handover";

export type AskedStep = {
  id: StepId;
  title: string;
  /** A shorter title where the row of step links needs one. */
  nav: string;
  aside: string;
  /** The sentence under the step's heading, where it has one. */
  lead: string | null;
  /** Open findings to work through, on the step that lists them. */
  count?: number;
  tone?: "neg" | "warn";
};

/** What the page offers to open Claude for (lib/claude-link.ts). */
export type ClaudePurpose = "precheck" | "review" | "changes";

/** The two ways to do what is asked. `claude` is what the page promises Claude will do. */
export type AskedWays = {
  lead: string;
  own: string;
  ownAction: { kind: "go_to_files"; label: string } | { kind: "start_version"; label: string };
  claude: string;
  claudeLabel: string;
  claudePurpose: ClaudePurpose;
};

/**
 * One thing a reviewer can do with their team's turn: when it is the one to
 * choose, and what follows. Read as "Approve if it is ready as it is." The
 * button and its question are the same on the page and in the card in Claude.
 */
export type Choice = {
  id: Decision;
  label: string;
  when: string;
  then: string;
  button: string;
  /** A note is needed for it. */
  needsNote: boolean;
  /** What the button asks once more before acting. */
  confirm: { title: string; message: string; label: string };
};

/**
 * The notes a reviewer's own Claude drafted for the current version, which
 * their decision's notes start from. Cut to the 4,000 characters a decision
 * note keeps, so the reviewer sends exactly what they read (draftNoteFor).
 */
export function draftNoteFor(detail: SubmissionDetail, userId: number): string {
  const draft = detail.findings.find((f) => f.kind === "review_notes" && f.version_n === detail.row.version && f.author_id === userId);
  return draft ? [draft.summary, ...draft.items.map((item) => `- ${item.text}`)].filter(Boolean).join("\n").slice(0, 4000) : "";
}

/** What the page says to the person looking, in reading order. */
export type Asked = {
  view: View;
  tone: "plain" | "turn" | "changes" | "done";
  label: string;
  aside: string | null;
  title: string;
  /** What their team is asked to check: only for a reviewer whose turn it is. */
  checks: string | null;
  /** Why the turns changed for this version, in the words of whoever changed them. */
  flowChange: { heading: string; note: string } | null;
  /** Someone asked this reviewer by name to sign it off, and what they wrote. */
  askedBy: { heading: string; note: string | null } | null;
  /** What the reviewer who sent it back wrote. */
  quote: string | null;
  /** Plain sentences under the title. */
  body: string[];
  /** What a reviewer who may sign off can do with the turn, and what follows each. */
  choices: { lead: string; items: Choice[] } | null;
  ways: AskedWays | null;
  /** Asking one person in the team whose turn it is to sign it off, for whoever may. */
  ask: { title: string; lead: string } | null;
  /** For a reviewer who thinks it is not for their team: who moves it on, or the way to do so. */
  reroute: { text: string; action: string | null } | null;
  /** Numbered steps, for someone with something to do. Empty for someone reading. */
  steps: AskedStep[];
};

/** asked.ts, whatIsAsked. */
export function whatIsAsked(
  detail: SubmissionDetail,
  user: { team_id: number | null; team_name: string | null },
  s: Standing,
  options: { remindedEveryDays: number; now: Instant; withClaude?: boolean },
): Asked {
  const { row } = detail;
  const now = options.now;
  const withClaude = options.withClaude ?? true;
  const submitter = row.submitterName;
  // From the working day before a turn's date, its team is reminded every weekday.
  const state = row.due ? dueState(row.due, now) : null;
  const reminded =
    state && state !== "on_time" ? "every weekday" : options.remindedEveryDays === 1 ? "every day" : `every ${options.remindedEveryDays} days`;
  const due = row.due ? (state === "late" ? `Late: it was due ${formatDue(row.due, now)}.` : `Due ${formatDue(row.due, now)}.`) : "";
  const neededBy = row.neededBy ? `Needed by ${formatDue(row.neededBy, now)}.` : "";
  const dated = (...parts: string[]) => parts.filter(Boolean).join(" ") || null;
  const fileCount = detail.files.length === 1 ? "1 file" : `${detail.files.length} files`;
  const team = s.pending?.team ?? "the team";

  // ── The steps ──────────────────────────────────────────────────────────────
  // A reviewer: the files, what is known about them, the decision. Whoever
  // prepares a version: what is still open, the files, the hand-over.
  const hasContext = Boolean(detail.brief) || Boolean(s.precheck) || s.reviewNotes.length > 0;
  // After Compliance asked for changes, the next round is set before the hand-over.
  const roundPending = s.anchor !== null && !s.anchor.roundSet;
  const ids: StepId[] =
    s.view === "review"
      ? ["files", ...(hasContext ? (["context"] as const) : []), "decide"]
      : s.working
        ? [...(s.worklist ? (["open"] as const) : []), "files", ...(roundPending && s.setsNextRound ? (["round"] as const) : []), "handover"]
        : [];
  const stepNo = (id: StepId) => ids.indexOf(id) + 1;

  const worklistOpen = s.worklist ? s.worklist.items.filter((item) => item.status === "open") : [];
  const precheckOpen = s.precheck ? s.precheck.items.filter((item) => item.status === "open").length : 0;
  const steps: AskedStep[] = ids.map((id): AskedStep => {
    if (id === "open" && s.worklist) {
      const worklist = s.worklist;
      const title = worklistOpen.length > 0 ? "Check what is still open" : "See the pre-check";
      return {
        id,
        title,
        nav: title,
        aside:
          worklist.items.length === 0
            ? "The latest pre-check has no findings"
            : `${worklistOpen.length} of ${worklist.items.length} findings in the latest pre-check`,
        lead:
          "The pre-check comes from Claude and is optional. Nothing on this page waits on it." +
          (worklist.version_n !== row.version ? ` None is saved for version ${row.version} yet: this is the one for version ${worklist.version_n}.` : ""),
        ...(worklistOpen.length > 0
          ? { count: worklistOpen.length, tone: worklistOpen.some((item) => item.severity === "critical") ? ("neg" as const) : ("warn" as const) }
          : {}),
      };
    }
    if (id === "files") {
      const title = s.view === "review" ? "Look at the files" : s.view === "prepare" ? "Add the final files" : "Replace the files that changed";
      return {
        id,
        title,
        nav: s.view === "fix" || s.view === "start_version" ? "Replace the files" : title,
        aside: `${fileCount} in version ${row.version}`,
        lead:
          s.view === "fix"
            ? `Version ${row.version} began as a copy of version ${row.version - 1}, so only the files that changed need to come up again.`
            : s.view === "start_version"
              ? `Version ${row.version} has been reviewed, so its files are frozen. Start version ${row.version + 1} to change them: it begins as a copy of version ${row.version}, so only the files that changed need to come up again.`
              : null,
      };
    }
    if (id === "context") {
      const title = s.precheck
        ? detail.brief
          ? "Read the brief and the pre-check"
          : "Read the pre-check"
        : detail.brief
          ? "Read the brief"
          : "Read the notes so far";
      return {
        id,
        title,
        nav: title,
        aside: s.precheck
          ? precheckOpen === 0
            ? "Nothing is open in the pre-check"
            : precheckOpen === 1
              ? "1 finding is still open"
              : `${precheckOpen} findings are still open`
          : "No pre-check was saved",
        lead: null,
      };
    }
    if (id === "round" && s.anchor) {
      const anchor = s.anchor;
      return {
        id,
        title: "Set the next round",
        nav: "Set the next round",
        aside: `${anchor.team} asked for changes`,
        lead: `${nextRoundAsk(anchor.version)} ${anchor.team} stays last, and the hand-over waits until it is set.`,
      };
    }
    if (id === "decide") {
      const title = `Decide for ${team}`;
      return {
        id,
        title,
        nav: title,
        aside: `One decision from anyone in ${team} is enough`,
        lead: `Approve if it is ready as it is, request changes if someone else should make them${s.canMakeChanges ? ", or make the changes yourself if you know what to change" : ""}.`,
      };
    }
    // Until the next round is set, the first team is not known yet.
    const title = roundPending ? "Hand over" : `Hand over to ${s.firstTeam}`;
    return {
      id: "handover",
      title,
      nav: title,
      aside: s.view === "prepare" ? "Nothing reaches the reviewers until you do" : "A new version is reviewed again from the first team",
      lead:
        s.view === "start_version"
          ? `Once version ${row.version + 1} is started and its files are in${roundPending ? ", and the next round is set" : ""}, it is handed over here.`
          : detail.files.length === 0
            ? `Add at least one file in step ${stepNo("files")} first.`
            : roundPending && s.anchor
              ? s.setsNextRound
                ? `Set the next round in step ${stepNo("round")} first.`
                : nextRoundWait({ team: s.anchor.team, setters: s.roundSetters, version: s.anchor.version })
              : null,
    };
  });

  // Where the next round stands, for whoever looks while Compliance's request holds it.
  const roundLine = !s.anchor
    ? null
    : s.roundSet
      ? nextRoundSetLine({ by: s.roundSet.by, on: formatDay(s.roundSet.at, now), order: s.roundSet.order })
      : s.askedToSetRound && s.working
        ? nextRoundYours({ team: s.anchor.team, version: s.anchor.version })
        : s.setsNextRound
          ? nextRoundToo({ team: s.anchor.team, setters: s.roundSetters, version: s.anchor.version })
          : nextRoundWait({ team: s.anchor.team, setters: s.roundSetters, version: s.anchor.version });

  // The end of the way on your own: the hand-over, after the next round while it is still to set.
  const thenHandOver = (handOver: string) =>
    !roundPending
      ? `then ${handOver}. Nothing else is needed.`
      : s.setsNextRound
        ? `set the next round in step ${stepNo("round")}, then ${handOver}.`
        : `then ${handOver} once the next round is set.`;

  const nothing = {
    aside: null,
    checks: null,
    flowChange: null,
    askedBy: null,
    quote: null,
    body: [],
    choices: null,
    ways: null,
    ask: null,
    reroute: null,
  };
  // For whoever may ask someone in the team whose turn it is to sign it off.
  const ask = (title: string) =>
    s.askable.length > 0 ? { title, lead: `They are emailed with your message, and it is on the record. Anyone in ${team} can still decide.` } : null;
  const asked = (part: Pick<Asked, "tone" | "label" | "title"> & Partial<Asked>): Asked => ({ view: s.view, ...nothing, steps, ...part });

  // ── The panel ──────────────────────────────────────────────────────────────
  if (s.view === "old_version") {
    return asked({
      tone: "plain",
      label: `Version ${detail.shownVersion} of ${detail.versions.length}`,
      title: `You are looking at version ${detail.shownVersion}. Version ${row.version} is the current one.`,
      body: [
        s.canDecide
          ? `Your decision applies to version ${row.version}: go back to it to decide.`
          : "This is that version as it was: its files, and what was saved about it.",
      ],
    });
  }

  if (s.view === "released") {
    return asked({
      tone: "done",
      label: "Released",
      title: `Approved and released on ${formatDay(row.releasedAt, now)}. Version ${row.version} is locked.`,
      body: [`Publish exactly the files in version ${row.version}. A change after this point needs a new submission.`],
    });
  }

  if (s.view === "withdrawn") {
    return asked({
      tone: "plain",
      label: "Withdrawn",
      title: `${s.withdrawal?.actor_name ?? submitter} withdrew this on ${formatDay(s.withdrawal?.created_at ?? row.updatedAt, now)}.`,
      body: ["It cannot be handed over again. The files and the record stay. If the material comes back, it is a new submission."],
    });
  }

  if (s.view === "review") {
    const waited = daysSince(row.waitingSince, now);
    const files = row.fileCount === 1 ? "1 file" : `all ${row.fileCount} files`;
    // Compliance sending it back holds the next version until the next round
    // is set; any other team's request leaves the order as it is.
    const anchoring = s.reviewingTeam?.kind === "compliance";
    const setters = anyOf.format(s.roundSetters);
    const setterIsSubmitter = s.roundSetters.length === 1 && s.roundSetters[0] === submitter;
    const items: Choice[] = [
      {
        id: "approve",
        label: "Approve",
        when: "if it is ready as it is.",
        then: s.nextStage ? `It goes on to ${s.nextStage.team}.` : `Version ${row.version} is locked and released, and ${submitter} is told.`,
        button: `Approve v${row.version}`,
        needsNote: false,
        confirm: {
          title: `Approve version ${row.version} for ${team}?`,
          message: s.nextStage
            ? `This records your approval of ${files} in version ${row.version} and passes it to ${s.nextStage.team}.`
            : `This is the final approval. It locks ${files} in version ${row.version}, records your name against it, and emails ${submitter}.`,
          label: `Approve v${row.version}`,
        },
      },
      {
        id: "request_changes",
        label: "Request changes",
        when: "if someone else should make them: say what.",
        then: !anchoring
          ? `It goes back to ${submitter}, who sent it, and the next version starts again with ${s.firstTeam}.`
          : setterIsSubmitter
            ? `It goes back to ${submitter}, who sent it and sets the next round: which teams review the next version, and in what order.`
            : `It goes back to ${submitter}, who sent it, and ${setters} sets the next round: which teams review the next version, and in what order.`,
        button: "Request changes",
        needsNote: true,
        confirm: {
          title: "Send this back for changes?",
          message: anchoring
            ? `Your note goes to ${submitter}, who makes the changes. ${setterIsSubmitter ? `${submitter} also sets` : `${setters} sets`} the next round before it is handed over again.`
            : `Your note goes to ${submitter}, who makes the changes. The next version is reviewed again from ${s.firstTeam}.`,
          label: "Request changes",
        },
      },
    ];
    if (s.canMakeChanges) {
      items.push({
        id: "make_changes",
        label: "Make the changes yourself",
        when: "if you know what to change: say what, for the record.",
        then:
          `Version ${row.version + 1} opens for you to change the files${withClaude ? ", yourself or with Claude" : ""}. ` +
          (anchoring
            ? `Once ${setters} sets the next round, it is reviewed again, and someone else in ${team} signs it off.`
            : `It starts again with ${s.firstTeam}, and someone else in ${team} signs it off.`),
        button: "Make the changes yourself",
        needsNote: true,
        confirm: {
          title: "Make the changes yourself?",
          message:
            `Version ${row.version} goes back with your note as the record of what you will change, and version ${row.version + 1} opens for you. ` +
            (anchoring
              ? `Once ${setters} sets the next round and you hand it over, it is reviewed again, and someone else in ${team} signs it off.`
              : `Once you hand it over, it is reviewed again from ${s.firstTeam}, and someone else in ${team} signs it off.`),
          label: "Make the changes",
        },
      });
    }
    const where = withClaude ? "made on the submission's page or in its card in Claude" : "all made on the submission's page";
    return asked({
      tone: "turn",
      label: `Your turn · ${team}`,
      aside: dated(`Waiting ${waited === 0 ? "less than a day" : daysLabel(waited)}.`, due, `${team} is reminded ${reminded}.`),
      title: reviewRequest({ submitter, submitterTeam: row.submitterTeam, team }),
      checks: s.reviewingTeam ? teamChecks(s.reviewingTeam) : null,
      flowChange: s.flowChange?.note
        ? {
            heading: `${s.flowChange.actor_name ?? "Someone"} changed the review flow on ${formatDay(s.flowChange.created_at, now)}`,
            note: s.flowChange.note,
          }
        : null,
      askedBy: s.askedYou
        ? { heading: `${s.askedYou.actor_name ?? "Someone"} asked you on ${formatDay(s.askedYou.created_at, now)} to sign this off`, note: s.askedYou.note }
        : null,
      choices: { lead: `${items.length === 3 ? "Three" : "Two"} choices, ${where}:`, items },
      ways: {
        lead: "Two ways to review. Either way, you decide yourself, on this page or in the card in Claude.",
        own: `Look at the files below and write your notes in step ${stepNo("decide")}. Nothing else is needed.`,
        ownAction: { kind: "go_to_files", label: "Start with the files" },
        claude: `Claude goes through the files with you and drafts your notes. You read them over and decide, in step ${stepNo("decide")} or in the card in Claude.`,
        claudeLabel: "Review in Claude",
        claudePurpose: "review",
      },
      ask: ask(`Ask someone else in ${team} to sign this off`),
      reroute: s.canChangeTurns
        ? { text: `Not for ${team}, or should another team look first?`, action: "Change the review flow" }
        : s.whoReroutes.length > 0
          ? { text: `Not for ${team}? ${anyOf.format(s.whoReroutes)} can give this turn to another team.`, action: null }
          : null,
    });
  }

  if (s.view === "barred") {
    return asked({
      tone: "plain",
      label: `In review · ${team}`,
      aside: dated(due),
      title:
        s.bar === "submitter"
          ? `You submitted this, so another member of ${team} signs it off.`
          : s.bar === "supplied"
            ? `You supplied or handed over version ${row.version}, so another member of ${team} signs it off.`
            : `You approved an earlier turn of version ${row.version}, so another member of ${team} signs this one off.`,
      body: [
        s.askable.length > 0
          ? "Nothing else for you to do, but you can ask one of them by name to sign it off."
          : "Nothing for you to do here. Everything below stays readable.",
      ],
      ask: ask(`Ask someone in ${team} to sign it off`),
    });
  }

  if (s.view === "waiting") {
    const laterTurnIsMine = row.stages.some((stage) => stage.status === "pending" && stage !== s.pending && stage.teamId === user.team_id);
    return asked({
      tone: "plain",
      label: `In review · ${team}`,
      aside: dated(due, `${team} is reminded ${reminded}.`),
      title: `With ${team} ${waitingFor(row.waitingSince, now)}.`,
      body: [
        (s.mine
          ? "The files are frozen while it is in review. Nothing for you to do: you get an email if a team asks for changes, and when it is released."
          : laterTurnIsMine
            ? `${user.team_name ?? "Your team"} reviews after ${team}. Nothing to do yet: you get an email when it is your turn.`
            : `The files are frozen while it is in review. Only ${team} can sign off, on this page.`) +
          (s.canChangeTurns ? " You can change the turns still to come, below." : ""),
      ],
      ask: ask(`Ask someone in ${team} to sign it off`),
    });
  }

  if (s.view === "prepare") {
    return asked({
      tone: "plain",
      label: "Not sent yet",
      aside: dated(neededBy, "Nobody is emailed until it is handed over."),
      title: s.mine ? "This has not been sent for review yet." : `${submitter} has not sent this for review yet.`,
      body: s.mine ? [] : [`You can add files and hand it over, as ${submitter} can. Whoever supplies a version does not sign it off.`],
      ways: {
        lead: "Two ways to get it ready. Either way, nothing reaches the reviewers until it is handed over.",
        own: `Add the final files in step ${stepNo("files")}, then hand over in step ${stepNo("handover")}. Nothing else is needed.`,
        ownAction: { kind: "go_to_files", label: "Go to the files" },
        claude: "Claude checks the files against the rulebook and lists what to fix before the reviewers see them.",
        claudeLabel: "Check it in Claude",
        claudePurpose: "precheck",
      },
    });
  }

  // What was asked for, by whom and when: the same for whoever fixes it and
  // for anyone looking on.
  const request = s.lastRequest;
  const requestedBy = `${request?.actor_name ?? "A reviewer"}${request?.team_name ? ` in ${request.team_name}` : ""} asked for changes on ${formatDay(request?.created_at, now)}`;
  const requestLabel = `Changes requested${request?.team_name ? ` · ${request.team_name}` : ""}`;
  const makerTeam = s.maker?.team ?? "their team";

  // A reviewer chose to make the changes themselves: the version open now is
  // theirs to finish and hand over, and someone else in their team signs it off.
  if (s.view === "fix" && s.isMaker) {
    return asked({
      tone: "changes",
      label: requestLabel,
      aside: dated(neededBy, `Version ${row.version} is open. Nobody is reminded while it is with you.`),
      title: `You asked for changes on ${formatDay(request?.created_at, now)} and are making them in version ${row.version}.`,
      quote: request?.note ?? null,
      body: roundLine ? [roundLine] : [],
      ways: {
        lead: `Two ways to make them. Either way, the new version is reviewed again from the first team, and someone else in ${makerTeam} signs it off.`,
        own: `Replace the files that changed in step ${stepNo("files")}, ${thenHandOver(`hand over in step ${stepNo("handover")}`)}`,
        ownAction: { kind: "go_to_files", label: "Go to the files" },
        claude: "Claude goes through the changes with you and checks the new files before you hand over.",
        claudeLabel: "Work on it in Claude",
        claudePurpose: "changes",
      },
    });
  }

  // Someone else can change the files too, but the reviewer is on it.
  if (s.view === "fix" && s.maker) {
    return asked({
      tone: "plain",
      label: requestLabel,
      aside: dated(neededBy, `Version ${row.version} is open. Nobody is reminded while ${s.maker.name} makes the changes.`),
      title: `${requestedBy} and is making them in version ${row.version}.`,
      quote: request?.note ?? null,
      body: [
        ...(roundLine ? [roundLine] : []),
        `${roundPending && s.setsNextRound ? "" : "Nothing for you to do: "}${s.maker.name} hands it over when it is ready. You can still change the files yourself.`,
      ],
    });
  }

  if (s.view === "fix" || s.view === "start_version") {
    return asked({
      tone: "changes",
      label: requestLabel,
      aside: dated(
        neededBy,
        s.view === "fix"
          ? `Version ${row.version} is open. Nobody is reminded while it is with ${s.mine ? "you" : submitter}.`
          : `Version ${row.version} was reviewed. The next one is version ${row.version + 1}.`,
      ),
      title: requestedBy,
      quote: request?.note ?? null,
      body: roundLine ? [roundLine] : [],
      ways: {
        lead: "Two ways to fix it. Either way, the new version is reviewed again from the first team.",
        ...(s.view === "fix"
          ? {
              own: `Replace the files that changed in step ${stepNo("files")}, ${thenHandOver(`hand over in step ${stepNo("handover")}`)}`,
              ownAction: { kind: "go_to_files" as const, label: "Go to the files" },
            }
          : {
              own: `Start version ${row.version + 1}, replace the files that changed, ${thenHandOver("hand it over")}`,
              ownAction: { kind: "start_version" as const, label: `Start version ${row.version + 1}` },
            }),
        claude: "Claude goes through what was asked with you and checks the new files before you hand over.",
        claudeLabel: "Work on it in Claude",
        claudePurpose: "changes",
      },
    });
  }

  // Compliance asked for changes, and this person sets the next round while
  // whoever prepares the next version makes them.
  if (s.view === "set_round" && s.anchor) {
    const anchor = s.anchor;
    return asked({
      tone: "turn",
      label: "Your turn · next round",
      aside: dated(neededBy, `Version ${anchor.version} cannot be handed over until it is set.`),
      title: `${requestedBy}. ${nextRoundAsk(anchor.version)}`,
      quote: request?.note ?? null,
      body: [
        `${s.maker?.name ?? submitter} makes the changes meanwhile. Version ${anchor.version} is handed over once the next round is set, and ${anchor.team} stays last.`,
      ],
    });
  }

  // In the submitter's hands, or a reviewer's who is making the changes, and
  // not this person's to change.
  if (row.status === "changes_requested") {
    return asked({
      tone: "plain",
      label: requestLabel,
      aside: dated(neededBy),
      title: s.maker ? `${requestedBy} and is making them.` : `${requestedBy}. It is back with ${submitter}.`,
      quote: request?.note ?? null,
      body: [
        ...(roundLine ? [roundLine] : []),
        // Someone who can set the next round too has its form below.
        ...(roundPending && s.setsNextRound
          ? []
          : [
              s.canReorder
                ? s.anchor
                  ? "You can change the next round below."
                  : "You can set the next version's review order below. A new version is reviewed again from the first team."
                : "Nothing for you to do. The next version is reviewed again from the first team, and each team is emailed when it is their turn.",
            ]),
      ],
    });
  }
  return asked({
    tone: "plain",
    label: "Not sent yet",
    aside: dated(neededBy),
    title: `${submitter} has not sent this for review yet.`,
    body: [
      s.canReorder
        ? "You can set its review order below. Each team is emailed when it is their turn."
        : "Nothing for you to do. If it comes to your team, you get an email when it is your turn.",
    ],
  });
}
