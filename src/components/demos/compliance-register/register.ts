/**
 * The read side of the register (lib/register.ts). Everything the status sheet
 * and a submission's page show is worked out from the rows and the events the
 * workflow recorded, so nobody maintains it by hand. Production gathers each
 * row with one SQL query; here the same columns are gathered from the tables
 * in logic.ts, and the rest is production's code.
 */

import { formatSortable, type Day, type Instant } from "./calendar";
import {
  DIVISIONS,
  anchorOf,
  dueDays,
  dueState,
  refOf,
  stagesOf,
  teamById,
  userById,
  type Db,
  type Division,
  type EventRow as StoredEvent,
  type FindingItem,
  type StageState,
  type Status,
  type SubmissionRow,
  type TeamKind,
  type User,
} from "./logic";

export type RegisterRow = {
  id: number;
  ref: string;
  title: string;
  division: Division;
  divisionName: string;
  channel: string;
  status: Status;
  version: number;
  fileCount: number;
  submitterId: number;
  submitterName: string;
  submitterTeam: string | null;
  /** In order. `due`: the day a turn still to come is due, while it is in review (dueDays). */
  stages: Array<{ teamId: number; team: string; status: StageState; position: number; turnaround: number; due: Day | null }>;
  /** The day it is needed by, if one was set. */
  neededBy: Day | null;
  /** When the turn under way is due, while it is in review. */
  due: Day | null;
  waitingOn: string | null;
  waitingTeamId: number | null;
  waitingSince: Instant | null;
  lastNudgedAt: Instant | null;
  sentAt: Instant | null;
  notesCount: number;
  lastNotes: { team: string | null; at: Instant } | null;
  repliedAt: Instant | null;
  approvalEmailAt: Instant | null;
  releasedAt: Instant | null;
  hasPrecheck: boolean;
  /** Compliance asked for changes and the next round is not set yet (anchorOf). */
  roundToSet: boolean;
  updatedAt: Instant;
};

const earliest = (times: Instant[]): Instant | null => (times.length ? times.reduce((a, b) => (b < a ? b : a)) : null);
const latest = (times: Instant[]): Instant | null => (times.length ? times.reduce((a, b) => (b > a ? b : a)) : null);

/** One submission as the register lists it: production's REGISTER_SQL and toRow, in one. */
function toRow(db: Db, sub: SubmissionRow): RegisterRow {
  const submitter = userById(db, sub.submitted_by);
  const current = db.versions.find((v) => v.submission_id === sub.id && v.n === sub.current_version);
  const events = db.events.filter((e) => e.submission_id === sub.id);
  const timesOf = (keep: (e: StoredEvent) => boolean) => events.filter(keep).map((e) => e.created_at);
  const lastRequest = events.filter((e) => e.type === "changes_requested").at(-1);

  const listed = stagesOf(db, sub.id).map((s) => {
    const team = teamById(db, s.team_id);
    return { teamId: s.team_id, team: team?.name ?? "A team", status: s.status, position: s.position, turnaround: team?.turnaround_days ?? 0 };
  });
  // Each turn still to come is dated while it is in review: worked back from
  // the deadline, or from when the turn under way began.
  const inReview = sub.status === "in_review";
  const dates = inReview
    ? dueDays(
        sub.needed_by,
        listed.filter((s) => s.status === "pending").map((s) => ({ position: s.position, turnaround: s.turnaround })),
        sub.waiting_since,
      )
    : new Map<number, Day>();
  const stages = listed.map((s) => ({ ...s, due: s.status === "pending" ? (dates.get(s.position) ?? null) : null }));
  const pending = stages.find((s) => s.status === "pending");

  const submitterTeam = teamById(db, submitter?.team_id ?? null)?.name ?? null;
  const submitterName = submitter?.name ?? "Someone";
  let waitingOn: string | null = null;
  let waitingTeamId: number | null = null;
  if (sub.status === "in_review" && pending) {
    waitingOn = pending.team;
    waitingTeamId = pending.teamId;
  } else if (sub.status === "changes_requested" || sub.status === "draft") {
    waitingOn = submitterTeam ?? submitterName;
  }

  return {
    id: sub.id,
    ref: refOf(sub.id),
    title: sub.title,
    division: sub.division,
    divisionName: DIVISIONS[sub.division].name,
    channel: sub.channel,
    status: sub.status,
    version: sub.current_version,
    fileCount: current ? db.files.filter((f) => f.version_id === current.id).length : 0,
    submitterId: sub.submitted_by,
    submitterName,
    submitterTeam,
    stages,
    neededBy: sub.needed_by,
    due: inReview && pending ? pending.due : null,
    waitingOn,
    waitingTeamId,
    waitingSince: sub.status === "released" || sub.status === "withdrawn" ? null : sub.waiting_since,
    lastNudgedAt: sub.last_nudged_at,
    sentAt: earliest(timesOf((e) => e.type === "sent_to_team")),
    notesCount: events.filter((e) => e.type === "changes_requested").length,
    lastNotes: lastRequest ? { team: teamById(db, lastRequest.team_id)?.name ?? null, at: lastRequest.created_at } : null,
    repliedAt: latest(timesOf((e) => e.type === "handed_over" && (e.version_n ?? 0) > 1)),
    approvalEmailAt: latest(
      timesOf((e) => e.type === "email_sent" && e.data?.kind === "released" && e.data.transport === "mail" && Number(e.data.sent) > 0),
    ),
    releasedAt: latest(timesOf((e) => e.type === "released")),
    hasPrecheck: db.findings.some((f) => f.submission_id === sub.id && f.kind === "precheck" && f.version_n === sub.current_version),
    roundToSet: false,
    updatedAt: sub.updated_at,
  };
}

/**
 * Whether Compliance's request for changes holds it until the next round is
 * set, read with the workflow's own rule rather than written out again here
 * (withRound).
 */
function withRound(db: Db, row: RegisterRow): RegisterRow {
  if (row.status !== "changes_requested") return row;
  const held = anchorOf(db, row);
  return held && !held.roundSet ? { ...row, roundToSet: true } : row;
}

/** register.ts, listRegister: the most recently changed first, but late turns before everything, the longest overdue at the top. */
export function listRegister(db: Db, now: Instant): RegisterRow[] {
  const rows = [...db.submissions]
    .sort((a, b) => (a.updated_at === b.updated_at ? b.id - a.id : a.updated_at < b.updated_at ? 1 : -1))
    .map((sub) => withRound(db, toRow(db, sub)));
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const lateA = isLate(a.row, now) ? a.row.due : null;
      const lateB = isLate(b.row, now) ? b.row.due : null;
      if (lateA && lateB) return lateA < lateB ? -1 : lateA > lateB ? 1 : a.index - b.index;
      if (lateA || lateB) return lateA ? -1 : 1;
      return a.index - b.index;
    })
    .map(({ row }) => row);
}

/** The turn under way has passed its date (isLate). */
export function isLate(row: RegisterRow, now: Instant): boolean {
  return row.due !== null && dueState(row.due, now) === "late";
}

/** register.ts, getRegisterRow. */
export function getRegisterRow(db: Db, id: number): RegisterRow | null {
  const sub = db.submissions.find((s) => s.id === id);
  return sub ? withRound(db, toRow(db, sub)) : null;
}

/** The person looking at the register, with what isWaitingOn needs to know about them. */
export type Viewer = { id: number; team_id: number | null; sets_next_round: boolean; team_kind: TeamKind | null };

export function viewerOf(db: Db, user: User): Viewer {
  return { id: user.id, team_id: user.team_id, sets_next_round: user.sets_next_round, team_kind: teamById(db, user.team_id)?.kind ?? null };
}

/**
 * Something is "waiting on me" when my team holds it for review, when it is
 * my own submission and the next move is mine, or when Compliance sent it back
 * and I am one of the people in Marketing who set the next round (isWaitingOn).
 */
export function isWaitingOn(row: RegisterRow, viewer: Viewer): boolean {
  if (row.status === "in_review") {
    return row.waitingTeamId !== null && row.waitingTeamId === viewer.team_id && row.submitterId !== viewer.id;
  }
  if (row.roundToSet && viewer.sets_next_round && viewer.team_kind === "marketing") return true;
  if (row.status === "draft" || row.status === "changes_requested") return row.submitterId === viewer.id;
  return false;
}

// ── One submission ───────────────────────────────────────────────────────────

export type FileRow = { id: number; name: string; mime: string; size: number; sha256: string; path: string; uploaded_by: number; created_at: Instant };

/** An event as the pages read it: with the names of who did it and for which team. */
export type EventRow = StoredEvent & { actor_name: string | null; team_name: string | null };

export type ItemNote = { author: string; at: Instant; text: string };

/** The notes left on findings, by finding id, oldest first (itemNotes). */
export function itemNotes(events: EventRow[]): Record<string, ItemNote[]> {
  const notes: Record<string, ItemNote[]> = {};
  for (const event of events) {
    const item = event.data?.item;
    if (event.type !== "item_note" || !event.note || typeof item !== "string") continue;
    (notes[item] ??= []).push({ author: event.actor_name ?? "Someone", at: event.created_at, text: event.note });
  }
  return notes;
}

export type FindingRow = {
  id: number;
  version_n: number;
  kind: "precheck" | "review_notes";
  via: "web" | "claude";
  rulebook_version: number | null;
  summary: string;
  items: FindingItem[];
  created_at: Instant;
  author_id: number;
  author_name: string;
};

export type VersionSummary = {
  n: number;
  note: string;
  created_at: Instant;
  submitted_at: Instant | null;
  locked_at: Instant | null;
  fileCount: number;
};

export type SubmissionDetail = {
  row: RegisterRow;
  brief: string;
  createdAt: Instant;
  versions: VersionSummary[];
  shownVersion: number;
  files: FileRow[];
  events: EventRow[];
  findings: FindingRow[];
};

/** Everything a submission's page shows, for the version asked for or the current one (getSubmissionDetail). */
export function getSubmissionDetail(db: Db, id: number, versionN?: number): SubmissionDetail | null {
  const row = getRegisterRow(db, id);
  const sub = db.submissions.find((s) => s.id === id);
  if (!row || !sub) return null;

  const versionRows = db.versions.filter((v) => v.submission_id === id).sort((a, b) => a.n - b.n);
  const versions = versionRows.map((v) => ({
    n: v.n,
    note: v.note,
    created_at: v.created_at,
    submitted_at: v.submitted_at,
    locked_at: v.locked_at,
    fileCount: db.files.filter((f) => f.version_id === v.id).length,
  }));
  const shownVersion = versionN !== undefined && versions.some((v) => v.n === versionN) ? versionN : row.version;
  const shown = versionRows.find((v) => v.n === shownVersion);

  const files = db.files
    .filter((f) => f.version_id === shown?.id)
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id - b.id)
    .map(({ version_id: _version, ...file }) => file);

  const events = db.events
    .filter((e) => e.submission_id === id)
    .map((e) => ({ ...e, actor_name: userById(db, e.actor_id)?.name ?? null, team_name: teamById(db, e.team_id)?.name ?? null }));

  // Newest first, as the page lists them.
  const findings = db.findings
    .filter((f) => f.submission_id === id)
    .sort((a, b) => b.id - a.id)
    .map((f) => ({
      id: f.id,
      version_n: f.version_n,
      kind: f.kind,
      via: f.via,
      rulebook_version: f.rulebook_version,
      summary: f.summary,
      items: f.items,
      created_at: f.created_at,
      author_id: f.author_id,
      author_name: userById(db, f.author_id)?.name ?? "Someone",
    }));

  return { row, brief: sub.brief, createdAt: sub.created_at, versions, shownVersion, files, events, findings };
}

export const STATUS_LABEL: Record<Status, string> = {
  draft: "Not sent yet",
  in_review: "In review",
  changes_requested: "Changes requested",
  released: "Released",
  withdrawn: "Withdrawn",
};

// ── The review trail ─────────────────────────────────────────────────────────
// Every round a submission has been through, for the strip at the top of its
// page and the card in Claude: each version that was reviewed and sent back,
// turn by turn as the history recorded it, then the round under way (or the
// one released) or the one the next hand-over will use. A new round does not
// hide the one before.

export type TrailTurn = {
  team: string;
  /**
   * approved and changes_requested were decided; current is the turn under
   * way; waiting is still to come (or, in an earlier round, never decided);
   * given_on ended undecided when someone changed the review flow and gave
   * the turn to another team.
   */
  state: "approved" | "changes_requested" | "current" | "waiting" | "given_on";
  /** Who decided. */
  by: string | null;
  /** The team a turn given on went to. */
  to: string | null;
  at: Instant | null;
  /** When a turn still to come is due, in the round under way. */
  due: Day | null;
};

export type TrailRound = {
  version: number;
  /** A version that was reviewed and sent back for changes. */
  past: boolean;
  /** Compliance asked for changes and the next round is not set yet, so it has no turns to show. */
  toSet: boolean;
  turns: TrailTurn[];
};

/** register.ts, reviewTrail. */
export function reviewTrail(detail: SubmissionDetail): TrailRound[] {
  const { row } = detail;
  // The stages hold the round under way, or the one released or withdrawn;
  // otherwise they hold the order the next hand-over uses.
  const live = row.status === "in_review" || row.status === "released" || row.status === "withdrawn";

  // The turns of a version handed over, as they went, from its history.
  const turnsOf = (version: number): TrailTurn[] => {
    const turns: TrailTurn[] = [];
    for (const event of detail.events) {
      if (event.version_n !== version) continue;
      if (event.type === "sent_to_team") {
        const team = event.team_name ?? "A team";
        // A turn still open when another starts was given on by a change of the flow.
        for (const turn of turns) {
          if (turn.state === "waiting") Object.assign(turn, { state: "given_on", to: team, at: event.created_at });
        }
        turns.push({ team, state: "waiting", by: null, to: null, at: null, due: null });
      } else if (event.type === "approved" || event.type === "changes_requested") {
        const turn = turns.find((t) => t.state === "waiting" && t.team === event.team_name);
        if (turn) Object.assign(turn, { state: event.type, by: event.actor_name, at: event.created_at });
      }
    }
    return turns;
  };

  const handedOver = detail.events.filter((e) => e.type === "handed_over" && e.version_n !== null).map((e) => e.version_n as number);
  const rounds: TrailRound[] = [...new Set(handedOver)]
    .filter((n) => (live ? n < row.version : n <= row.version))
    .sort((a, b) => a - b)
    .map((version) => ({ version, past: true, toSet: false, turns: turnsOf(version) }));

  if (live) {
    // The turns started so far, as they went, then those still to come.
    const turns = turnsOf(row.version);
    const pending = row.stages.filter((stage) => stage.status === "pending");
    // A turn started and not decided is the first stage still pending.
    const open = turns.find((turn) => turn.state === "waiting");
    if (open && row.status === "in_review") Object.assign(open, { state: "current", due: pending[0]?.due ?? null });
    for (const stage of open ? pending.slice(1) : pending) {
      turns.push({ team: stage.team, state: "waiting", by: null, to: null, at: null, due: stage.due });
    }
    rounds.push({ version: row.version, past: false, toSet: false, turns });
  } else {
    // The next version, or the one open now, starts from each team's first
    // turn in the order (planHandOver).
    const current = detail.versions.find((v) => v.n === row.version);
    const order = row.stages.filter((stage, i) => row.stages.findIndex((s) => s.teamId === stage.teamId) === i);
    rounds.push({
      version: row.status === "changes_requested" && current?.submitted_at ? row.version + 1 : row.version,
      past: false,
      toSet: row.roundToSet,
      turns: row.roundToSet ? [] : order.map((stage) => ({ team: stage.team, state: "waiting", by: null, to: null, at: null, due: null })),
    });
  }
  return rounds;
}

/** What the Stage column says: the team that holds it, or where it has ended up (stageLabel). */
export function stageLabel(row: RegisterRow): string {
  if (row.status === "in_review" && row.waitingOn) return `${row.waitingOn} review`;
  if (row.roundToSet) return "Changes requested, next round to set";
  return STATUS_LABEL[row.status];
}

/**
 * A cell that begins with =, +, - or @ is run as a formula by Excel. Titles
 * are typed by people, so those are neutralised before they reach a
 * spreadsheet (csvCell).
 */
function csvCell(value: string | number | null): string {
  let text = value === null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/** The status sheet, as the Export button downloads it (registerCsv). */
export function registerCsv(rows: RegisterRow[], now: Instant): string {
  const header = [
    "Reference",
    "Material",
    "Business division",
    "Channel",
    "Submitted by",
    "Stage",
    "Version",
    "Files",
    "Waiting on",
    "Waiting since",
    "Needed by",
    "Turn due",
    "Late",
    "Date sent for approval",
    "Review notes shared",
    "Last review notes",
    "Marketing responded",
    "Approval email sent",
    "Released",
  ];
  const lines = rows.map((r) =>
    [
      r.ref,
      r.title,
      r.divisionName,
      r.channel,
      r.submitterName,
      stageLabel(r),
      r.version,
      r.fileCount,
      r.waitingOn,
      formatSortable(r.waitingSince),
      r.neededBy ?? "",
      r.due ?? "",
      isLate(r, now) ? "Late" : "",
      formatSortable(r.sentAt),
      r.notesCount,
      r.lastNotes ? `${r.lastNotes.team ?? "Reviewer"} ${formatSortable(r.lastNotes.at)}` : "",
      formatSortable(r.repliedAt),
      formatSortable(r.approvalEmailAt),
      formatSortable(r.releasedAt),
    ]
      .map(csvCell)
      .join(","),
  );
  // The byte-order mark makes Excel read the file as UTF-8.
  return `﻿${[header.map(csvCell).join(","), ...lines].join("\r\n")}\r\n`;
}
