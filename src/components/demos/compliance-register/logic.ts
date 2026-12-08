/**
 * The register's rules: a TypeScript port of the production code (Next.js and
 * better-sqlite3) as pure functions over one in-memory database. No React.
 *
 * In production both doors, the submission's page and the Claude connector,
 * call these functions and nothing else changes the workflow. Each one runs
 * in a SQLite transaction, records what happened as events, and returns the
 * emails that should follow. Here the database is a plain object with the
 * same tables and columns, and transaction() works on a copy, so a refusal
 * leaves the register exactly as it was. The function names, the checks in
 * their order and every refusal's wording are production's; a SELECT becomes
 * a filter over the same rows, an UPDATE an update() of the row.
 *
 * Sections: the tables; people and teams (lib/people.ts); turn dates
 * (lib/deadlines.ts); the workflow (lib/workflow.ts); findings
 * (lib/workflow.ts); the rulebook (lib/rulebook.ts); and run(), the one way
 * the miniature changes anything.
 */

import { addWorkingDays, dayOf, daysBetween, later, parseDay, type Day, type Instant } from "./calendar";

// ── The tables ───────────────────────────────────────────────────────────────

export type Via = "web" | "claude" | "system";
export type Division = "markets" | "wealth";
export type Status = "draft" | "in_review" | "changes_requested" | "released" | "withdrawn";
export type TeamKind = "marketing" | "design" | "compliance" | "other";
export type StageState = "pending" | "approved" | "changes_requested";

/** One licensed entity per division (workflow.ts, DIVISIONS). The names are invented. */
export const DIVISIONS: Record<Division, { name: string; advice: string }> = {
  markets: { name: "Ferncastle Markets", advice: "general advice only" },
  wealth: { name: "Ferncastle Wealth Partners", advice: "personal advice" },
};

export const MAX_FILES_PER_VERSION = 40;
export const MAX_STAGES = 6;
/** The most turns one version can go through: its review order plus any turns added while it is in review. */
export const MAX_TURNS = 10;

export interface Team {
  id: number;
  name: string;
  kind: TeamKind;
  /** The team's own "What to check" line; empty for its kind's usual one. */
  checks: string;
  /** How many working days the team usually takes over a turn. */
  turnaround_days: number;
}

/** A person, and the ticks an admin gives them on the Admin page (production stores each as 0 or 1). */
export interface User {
  id: number;
  name: string;
  team_id: number | null;
  role: "member" | "admin";
  active: boolean;
  can_create_submissions: boolean;
  can_change_flow: boolean;
  can_change_files: boolean;
  sets_next_round: boolean;
}

export interface SubmissionRow {
  id: number;
  title: string;
  division: Division;
  channel: string;
  brief: string;
  submitted_by: number;
  status: Status;
  current_version: number;
  waiting_since: Instant | null;
  last_nudged_at: Instant | null;
  needed_by: Day | null;
  created_at: Instant;
  updated_at: Instant;
}

export interface VersionRow {
  id: number;
  submission_id: number;
  n: number;
  note: string;
  created_by: number;
  created_at: Instant;
  submitted_at: Instant | null;
  locked_at: Instant | null;
}

export interface FileRow {
  id: number;
  version_id: number;
  name: string;
  mime: string;
  size: number;
  sha256: string;
  /** Where the bytes are. Here: which precomposed file of material.ts. */
  path: string;
  uploaded_by: number;
  created_at: Instant;
}

export interface StageRow {
  id: number;
  submission_id: number;
  team_id: number;
  position: number;
  status: StageState;
  decided_by: number | null;
  decided_at: Instant | null;
}

export interface EventRow {
  id: number;
  submission_id: number;
  version_n: number | null;
  type: string;
  actor_id: number | null;
  via: Via;
  team_id: number | null;
  note: string | null;
  data: Record<string, unknown> | null;
  created_at: Instant;
}

/**
 * One finding: F1, F2... per issue in a submission, kept by Claude when it
 * checks the same issue again, so the notes on it stay with it.
 */
export interface FindingItem {
  id: string;
  severity: "critical" | "minor";
  text: string;
  reference?: string;
  fix?: string;
  status: "open" | "resolved";
}

export interface FindingRow {
  id: number;
  submission_id: number;
  version_n: number;
  kind: "precheck" | "review_notes";
  author_id: number;
  via: "web" | "claude";
  rulebook_version: number | null;
  summary: string;
  items: FindingItem[];
  created_at: Instant;
}

export interface RulebookVersion {
  version: number;
  body: string;
  note: string;
  created_by: number | null;
  created_at: Instant;
}

type Rows = {
  submissions: SubmissionRow;
  versions: VersionRow;
  files: FileRow;
  stages: StageRow;
  events: EventRow;
  findings: FindingRow;
};
type Table = keyof Rows;

/** The register's database: the production tables, as arrays of rows. */
export interface Db {
  /** The fixed day and the time on its clock: each change moves it on a few minutes. */
  clock: Instant;
  teams: Team[];
  users: User[];
  submissions: SubmissionRow[];
  versions: VersionRow[];
  files: FileRow[];
  stages: StageRow[];
  events: EventRow[];
  findings: FindingRow[];
  rulebook: RulebookVersion[];
  /** The last id each table gave out, as SQLite's rowid does. */
  lastId: Record<Table, number>;
}

/** INSERT: the row gets the table's next id. */
function insert<T extends Table>(db: Db, table: T, row: Omit<Rows[T], "id">): Rows[T] {
  db.lastId[table] += 1;
  const stored = { ...row, id: db.lastId[table] } as Rows[T];
  (db[table] as unknown as Array<Rows[T]>).push(stored);
  return stored;
}

/** UPDATE ... SET: the row is changed in place, in the copy a transaction works on. */
function update<T extends object>(row: T, changes: Partial<T>): void {
  Object.assign(row, changes);
}

/**
 * db.transaction(): the work runs on a copy of the register, which replaces it
 * only if the work finishes. A WorkflowError anywhere inside leaves the
 * register as it was, so a refusal never writes half of anything.
 */
export function transaction<T>(db: Db, work: (tx: Db) => T): { db: Db; result: T } {
  const tx = structuredClone(db);
  const result = work(tx);
  return { db: tx, result };
}

export type WorkflowErrorCode = "not_found" | "forbidden" | "invalid_state" | "invalid_input";

/** A refusal: the rule's own words for why nothing was written (workflow.ts, WorkflowError). */
export class WorkflowError extends Error {
  code: WorkflowErrorCode;
  constructor(code: WorkflowErrorCode, message: string) {
    super(message);
    this.name = "WorkflowError";
    this.code = code;
  }
}

/**
 * What should follow a change, by email (workflow.ts, Effect). Production
 * sends them once the transaction commits; the miniature records them.
 */
export type Effect =
  | { kind: "your_turn"; submissionId: number; teamId: number }
  // `making`: the reviewer is making the changes themselves, in the version the decision opened for them.
  | { kind: "changes_requested"; submissionId: number; teamId: number; making: boolean }
  | { kind: "released"; submissionId: number }
  // A team decided and something is left to orchestrate: told to the people ticked to change the review flow.
  | { kind: "signed_off"; submissionId: number; teamId: number; actorId: number; decision: "approved" | "changes_requested"; making: boolean }
  // Someone left a note on a finding: told to the same people.
  | { kind: "item_noted"; submissionId: number; actorId: number; item: string }
  // Someone asked one member of the team whose turn it is to sign it off.
  | { kind: "sign_off_asked"; submissionId: number; teamId: number; actorId: number; personId: number }
  // Compliance asked for changes: told to whoever sets the next round.
  | { kind: "round_needed"; submissionId: number; teamId: number; actorId: number }
  // The next round is set, so the next version can be handed over.
  | { kind: "round_set"; submissionId: number; actorId: number };

const lastOf = <T>(rows: readonly T[]): T | undefined => rows[rows.length - 1];
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });

function one<T>(row: T | undefined, what: string): T {
  if (row === undefined) throw new Error(`The register has no ${what}.`);
  return row;
}

export const teamById = (db: Db, id: number | null): Team | undefined => db.teams.find((t) => t.id === id);
export const userById = (db: Db, id: number | null): User | undefined => db.users.find((u) => u.id === id);

/** A submission's stages, in order. */
export function stagesOf(db: Db, submissionId: number): StageRow[] {
  return db.stages.filter((s) => s.submission_id === submissionId).sort((a, b) => a.position - b.position);
}

const anyOf = new Intl.ListFormat("en-AU", { type: "disjunction" });

// ── People and teams (lib/people.ts) ─────────────────────────────────────────

/**
 * What a team looks at when material comes to it, where an admin has not
 * written a line for that team: one sentence per kind of team (USUAL_CHECKS).
 */
export const USUAL_CHECKS: Record<TeamKind, string> = {
  marketing: "That it says what Marketing means to say, to the people it is for.",
  design: "Brand, layout and image quality, and that every warning can be read at the size it will be published.",
  compliance: "The whole piece against the rulebook: what it claims, the warnings it carries and which entity is speaking.",
  other: "The parts your team knows best, and that what the material says about them is right.",
};

/** The line a team's reviewers are shown, so a review request explains itself (teamChecks). */
export function teamChecks(team: Pick<Team, "kind" | "checks">): string {
  return team.checks || USUAL_CHECKS[team.kind];
}

/** people.ts, listTeams. */
export function listTeams(db: Db): Team[] {
  return [...db.teams].sort(byName);
}

/** The people an email about a team's turn goes to: active members, minus the submitter (teamReviewers). */
export function teamReviewers(db: Db, teamId: number, submitterId: number): User[] {
  return db.users.filter((u) => u.team_id === teamId && u.active && u.id !== submitterId).sort(byName);
}

/** The people who orchestrate reviews: ticked to change the review flow (flowOrchestrators). */
export function flowOrchestrators(db: Db): User[] {
  return db.users.filter((u) => u.active && u.can_change_flow).sort(byName);
}

/**
 * The review order offered when nobody chooses one: Design, then Compliance,
 * leaving out any team that has no one able to review this person's work
 * (defaultChain).
 */
export function defaultChain(db: Db, submitterId: number): number[] {
  const teams = listTeams(db);
  const usable = (kind: TeamKind) =>
    teams.filter((t) => t.kind === kind && teamReviewers(db, t.id, submitterId).length > 0).map((t) => t.id);
  return [...usable("design"), ...usable("compliance")];
}

// ── Turn dates (lib/deadlines.ts) ────────────────────────────────────────────
// A submission may have a "needed by" day. Each team has a usual turnaround in
// working days. A turn's date is worked back from the deadline: the last turn
// is due on the deadline, and each turn before it early enough to leave every
// turn after it its turnaround. Without a deadline, a turn is due its
// turnaround after it reached the team.

export const MAX_DEADLINE_DAYS = 400;

export type Turn = { position: number; turnaround: number };

/**
 * The day each turn still to come is due, by position. `pending` is in order,
 * the turn under way first; `startedAt` is when it reached its team (dueDays).
 */
export function dueDays(neededBy: Day | null, pending: Turn[], startedAt: Instant | null): Map<number, Day> {
  const due = new Map<number, Day>();
  if (neededBy) {
    let day = neededBy;
    for (const turn of [...pending].reverse()) {
      due.set(turn.position, day);
      day = addWorkingDays(day, -turn.turnaround);
    }
    return due;
  }
  if (!startedAt) return due;
  let day = dayOf(startedAt);
  for (const turn of pending) {
    day = addWorkingDays(day, turn.turnaround);
    due.set(turn.position, day);
  }
  return due;
}

/**
 * "due_soon" from the working day before a turn's date, when its team is
 * reminded every weekday; "late" once the date has passed (dueState).
 */
export type DueState = "on_time" | "due_soon" | "late";

export function dueState(due: Day, now: Instant): DueState {
  const today = dayOf(now);
  if (today > due) return "late";
  return today >= addWorkingDays(due, -1) ? "due_soon" : "on_time";
}

// ── The workflow (lib/workflow.ts) ───────────────────────────────────────────

/** MC-0042: the reference people say out loud, type into Claude, and see in email subjects (refOf). */
export function refOf(id: number): string {
  return `MC-${String(id).padStart(4, "0")}`;
}

function isAdmin(actor: User): boolean {
  return actor.role === "admin";
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** One line of text: control and format characters, line breaks and direction overrides become spaces. */
function cleanLine(value: unknown, max: number): string {
  return typeof value === "string"
    ? value
        .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : "";
}

type NewEvent = {
  submissionId: number;
  type: string;
  via: Via;
  at: Instant;
  versionN?: number | null | undefined;
  actorId?: number | null | undefined;
  teamId?: number | null | undefined;
  note?: string | null | undefined;
  data?: Record<string, unknown> | undefined;
};

/** The record: every change is an event, and everything shown is read back from them (logEvent). */
function logEvent(db: Db, e: NewEvent) {
  insert(db, "events", {
    submission_id: e.submissionId,
    version_n: e.versionN ?? null,
    type: e.type,
    actor_id: e.actorId ?? null,
    via: e.via,
    team_id: e.teamId ?? null,
    note: e.note ?? null,
    data: e.data ?? null,
    created_at: e.at,
  });
}

export function loadSubmission(db: Db, id: number): SubmissionRow {
  const row = db.submissions.find((s) => s.id === id);
  if (!row) throw new WorkflowError("not_found", "No submission with that reference.");
  return row;
}

function currentVersion(db: Db, sub: Pick<SubmissionRow, "id" | "current_version">): VersionRow {
  return one(
    db.versions.find((v) => v.submission_id === sub.id && v.n === sub.current_version),
    "current version",
  );
}

function assertSubmitter(actor: User, sub: SubmissionRow) {
  if (actor.id !== sub.submitted_by && !isAdmin(actor)) {
    throw new WorkflowError("forbidden", "Only the person who submitted this can change it.");
  }
}

/** Ticked on the Admin page to start new submissions: usually Marketing (canCreateSubmissions). */
export function canCreateSubmissions(db: Db, actorId: number): boolean {
  return db.users.some((u) => u.id === actorId && u.active && u.can_create_submissions);
}

export const NOT_TICKED_TO_CREATE =
  "Only people an admin has ticked to create submissions can start one. An admin can tick you on the Admin page.";

/** Ticked on the Admin page to change the files of any submission (canChangeFiles). */
export function canChangeFiles(db: Db, actorId: number): boolean {
  return db.users.some((u) => u.id === actorId && u.active && u.can_change_files);
}

/** Ticked on the Admin page to change the review flow; admins too need the tick (canChangeFlow). */
export function canChangeFlow(db: Db, actorId: number): boolean {
  return db.users.some((u) => u.id === actorId && u.active && u.can_change_flow);
}

type FilesSubject = Pick<SubmissionRow, "id" | "submitted_by" | "status" | "current_version">;

/**
 * Whether this person started the version now open for changes: a reviewer
 * who chose to make the changes themselves, or someone ticked to change the
 * files who started it on the page (startedOpenVersion).
 */
function startedOpenVersion(db: Db, actorId: number, sub: FilesSubject): boolean {
  if (sub.status !== "draft" && sub.status !== "changes_requested") return false;
  const open = db.versions.find((v) => v.submission_id === sub.id && v.n === sub.current_version && v.submitted_at === null);
  return Boolean(
    open &&
      db.events.some(
        (e) => e.submission_id === sub.id && e.version_n === open.n && e.type === "version_started" && e.actor_id === actorId,
      ),
  );
}

/**
 * Who may work on the open version's files and hand it over: the submitter,
 * an admin, or someone ticked to change the files, such as a designer making a
 * change their team asked for. Whoever does so has supplied that version and
 * does not sign it off. From Claude, a ticked person changes only a version
 * they started themselves: material under review could otherwise talk their
 * Claude into changing files anywhere in the register (mayChangeFilesVia).
 */
export function mayChangeFilesVia(db: Db, actor: User, sub: FilesSubject, via: Via): boolean {
  if (actor.id === sub.submitted_by || isAdmin(actor)) return true;
  if (!canChangeFiles(db, actor.id)) return false;
  return via === "web" || startedOpenVersion(db, actor.id, sub);
}

/** Whether the card in this person's Claude may hand the open version over (mayHandOverFromClaude). */
export function mayHandOverFromClaude(db: Db, actor: User, sub: FilesSubject): boolean {
  return actor.id === sub.submitted_by || startedOpenVersion(db, actor.id, sub);
}

function assertMayChangeFiles(db: Db, actor: User, sub: SubmissionRow, via: Via) {
  if (mayChangeFilesVia(db, actor, sub, via)) return;
  throw new WorkflowError(
    "forbidden",
    via === "claude" && canChangeFiles(db, actor.id)
      ? "From Claude you can change only your own submissions, or a version you started yourself on the page."
      : "Only the submitter, or someone an admin has allowed to change the files, can change this.",
  );
}

/** The version being assembled: created but not yet handed over (openVersion). */
function openVersion(db: Db, sub: SubmissionRow): VersionRow {
  if (sub.status !== "draft" && sub.status !== "changes_requested") {
    throw new WorkflowError("invalid_state", "The files are frozen while this is in review or released.");
  }
  const version = currentVersion(db, sub);
  if (version.submitted_at) {
    throw new WorkflowError(
      "invalid_state",
      `Version ${version.n} has been reviewed. Start version ${version.n + 1} to change the files.`,
    );
  }
  return version;
}

/** The turn under way: the first stage still pending (currentStage). */
function currentStage(db: Db, submissionId: number): StageRow | undefined {
  return stagesOf(db, submissionId).find((s) => s.status === "pending");
}

/**
 * A review order: one to MAX_STAGES teams, each once, ending with Compliance.
 * Compliance has the last word: whoever reviews before, the approval that
 * locks a version and marks it released is always Compliance's (validChain).
 */
function validChain(db: Db, input: unknown): number[] {
  const chain = Array.isArray(input) ? input.map(Number) : [];
  if (chain.length < 1 || chain.length > MAX_STAGES || chain.some((id) => !Number.isSafeInteger(id))) {
    throw new WorkflowError("invalid_input", `Choose between 1 and ${MAX_STAGES} teams to review this.`);
  }
  if (new Set(chain).size !== chain.length) {
    throw new WorkflowError("invalid_input", "Each team can appear only once in the review order.");
  }
  for (const teamId of chain) {
    if (!teamById(db, teamId)) throw new WorkflowError("invalid_input", "One of the chosen teams does not exist.");
  }
  if (teamById(db, lastOf(chain) ?? null)?.kind !== "compliance") {
    throw new WorkflowError("invalid_input", "Compliance reviews last: end the review order with the Compliance team.");
  }
  return chain;
}

function teamNames(db: Db, ids: number[]): string[] {
  return ids.map((id) => teamById(db, id)?.name ?? "?");
}

/** A deadline as given: empty for none, otherwise a real day from today to about a year ahead (deadlineFrom). */
function deadlineFrom(value: unknown, now: Instant): Day | null {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return null;
  const day = parseDay(value);
  if (!day) throw new WorkflowError("invalid_input", "Give the deadline as a date, for example 2026-12-14.");
  const ahead = daysBetween(dayOf(now), day);
  if (ahead < 0) throw new WorkflowError("invalid_input", "The deadline has already passed: choose today or a later day.");
  if (ahead > MAX_DEADLINE_DAYS) throw new WorkflowError("invalid_input", "Choose a deadline within the next year.");
  return day;
}

/** A draft, with its first version and its review order (createSubmission). */
export function createSubmission(
  db: Db,
  actor: User,
  input: { title: unknown; division: unknown; channel?: unknown; brief?: unknown; chain: unknown; neededBy?: unknown },
  via: Via,
  now: Instant,
): { id: number; ref: string } {
  if (!canCreateSubmissions(db, actor.id)) throw new WorkflowError("forbidden", NOT_TICKED_TO_CREATE);
  const title = cleanLine(input.title, 200);
  const channel = cleanLine(input.channel, 80);
  const brief = clean(input.brief, 4000);
  const neededBy = deadlineFrom(input.neededBy, now);
  if (!title) throw new WorkflowError("invalid_input", "A title is required.");
  if (input.division !== "markets" && input.division !== "wealth") {
    throw new WorkflowError("invalid_input", "Division must be 'markets' or 'wealth'.");
  }
  const division: Division = input.division;
  const chain = validChain(db, input.chain);

  const sub = insert(db, "submissions", {
    title,
    division,
    channel,
    brief,
    submitted_by: actor.id,
    status: "draft",
    current_version: 1,
    waiting_since: null,
    last_nudged_at: null,
    needed_by: neededBy,
    created_at: now,
    updated_at: now,
  });
  insert(db, "versions", { submission_id: sub.id, n: 1, note: "", created_by: actor.id, created_at: now, submitted_at: null, locked_at: null });
  chain.forEach((teamId, index) =>
    insert(db, "stages", { submission_id: sub.id, team_id: teamId, position: index + 1, status: "pending", decided_by: null, decided_at: null }),
  );
  logEvent(db, { submissionId: sub.id, type: "created", via, at: now, versionN: 1, actorId: actor.id, data: neededBy ? { neededBy } : undefined });
  return { id: sub.id, ref: refOf(sub.id) };
}

// The Compliance anchor. Compliance has the last word, and when it asks for
// changes the plan starts again from there: before the next version is handed
// over, someone sets the next round, that is which teams review it and in what
// order. The people an admin has ticked in Marketing are asked to set it;
// while nobody is ticked, the submitter is, so a submission never waits on
// nobody. Anyone ticked to change the review flow can set it too. A request
// for changes from any other team leaves the order as it was.

/** The people ticked to set the next round: switched on, and in a Marketing team (nextRoundSetters). */
export function nextRoundSetters(db: Db): User[] {
  return db.users.filter((u) => u.active && u.sets_next_round && teamById(db, u.team_id)?.kind === "marketing").sort(byName);
}

export type Anchor = {
  /** The event of Compliance's request for changes that holds the submission. */
  requestId: number;
  /** Whether the next round has been set since. */
  roundSet: boolean;
};

/**
 * Whether the submission is back for changes because Compliance asked for
 * them, and whether the next round has been set since. The latest request for
 * changes is the one that holds it; the next hand-over ends the hold (anchorOf).
 */
export function anchorOf(db: Db, sub: Pick<SubmissionRow, "id" | "status">): Anchor | null {
  if (sub.status !== "changes_requested") return null;
  const request = lastOf(db.events.filter((e) => e.submission_id === sub.id && e.type === "changes_requested"));
  if (!request || teamById(db, request.team_id)?.kind !== "compliance") return null;
  const set = db.events.some((e) => e.submission_id === sub.id && e.type === "round_set" && e.id > request.id);
  return { requestId: request.id, roundSet: set };
}

type RoundSubject = Pick<SubmissionRow, "submitted_by">;

/** Whether the next round waits on this person: one of the people ticked in Marketing, or, while nobody is, the submitter. */
export function isAskedToSetNextRound(db: Db, actor: Pick<User, "id">, sub: RoundSubject): boolean {
  const setters = nextRoundSetters(db);
  if (setters.length > 0) return setters.some((setter) => setter.id === actor.id);
  return actor.id === sub.submitted_by;
}

/** Who may set the next round: whoever it waits on, an admin while nobody in Marketing is ticked, and anyone ticked to change the review flow (maySetNextRound). */
export function maySetNextRound(db: Db, actor: User, sub: RoundSubject): boolean {
  if (isAskedToSetNextRound(db, actor, sub) || canChangeFlow(db, actor.id)) return true;
  return isAdmin(actor) && nextRoundSetters(db).length === 0;
}

/** The names of whoever sets the next round, for saying who it waits on (nextRoundSetterNames). */
export function nextRoundSetterNames(db: Db, sub: RoundSubject): string[] {
  const setters = nextRoundSetters(db);
  if (setters.length > 0) return setters.map((setter) => setter.name);
  return [userById(db, sub.submitted_by)?.name ?? "the submitter"];
}

/** What a hand-over waiting on the next round says, to whoever tried it (roundFirst). */
function roundFirst(db: Db, actor: User, sub: SubmissionRow): string {
  return maySetNextRound(db, actor, sub)
    ? "Compliance asked for changes, so set the next round first: which teams review the next version, and in what order."
    : `Compliance asked for changes, so ${anyOf.format(nextRoundSetterNames(db, sub))} sets the next round before it is handed over.`;
}

/**
 * The review order can change whenever the submission is in its submitter's
 * hands: a draft, or after changes are requested, before the next version
 * goes. Every hand-over starts the order from the top. Once it is in review,
 * only the turns still to come change (setTurnsToCome). From Claude, only the
 * person's own. After Compliance asks for changes, saving the order sets the
 * next round, on the record even when the order stays as it was, since that
 * too is the decision, and it is what lets the next version be handed over
 * (setReviewOrder).
 */
export function setReviewOrder(
  db: Db,
  actor: User,
  submissionId: number,
  input: unknown,
  via: Via,
  now: Instant,
): { order: string[]; changed: boolean; roundSet: boolean; effects: Effect[] } {
  const sub = loadSubmission(db, submissionId);
  const anchor = anchorOf(db, sub);
  if (anchor) {
    if (!maySetNextRound(db, actor, sub)) {
      throw new WorkflowError(
        "forbidden",
        `Compliance asked for changes, so ${anyOf.format(nextRoundSetterNames(db, sub))} sets the next round.`,
      );
    }
  } else if (!(via === "web" && canChangeFlow(db, actor.id))) {
    assertSubmitter(actor, sub);
  }
  if (via === "claude" && actor.id !== sub.submitted_by) {
    throw new WorkflowError("forbidden", "Claude can change the review order of your own submissions only.");
  }
  if (sub.status === "in_review") {
    throw new WorkflowError(
      "invalid_state",
      "It is in review: only someone an admin has allowed to can change the turns still to come, on its page.",
    );
  }
  if (sub.status !== "draft" && sub.status !== "changes_requested") {
    throw new WorkflowError("invalid_state", "A released or withdrawn submission keeps its review order.");
  }
  const chain = validChain(db, input);
  const before = stagesOf(db, sub.id).map((s) => s.team_id);
  // The order a hand-over would use: each team's first turn only (planHandOver).
  const firstTurns = before.filter((teamId, i) => before.indexOf(teamId) === i);
  const same = firstTurns.length === chain.length && firstTurns.every((teamId, i) => teamId === chain[i]);
  const settingRound = anchor !== null && !anchor.roundSet;
  if (same && !settingRound) {
    return { order: teamNames(db, chain), changed: false, roundSet: false, effects: [] };
  }
  if (!same) {
    db.stages = db.stages.filter((s) => s.submission_id !== sub.id);
    chain.forEach((teamId, index) =>
      insert(db, "stages", { submission_id: sub.id, team_id: teamId, position: index + 1, status: "pending", decided_by: null, decided_at: null }),
    );
  }
  update(sub, { updated_at: now });
  const data = { from: teamNames(db, firstTurns).join(", then "), to: teamNames(db, chain).join(", then ") };
  if (!anchor) {
    logEvent(db, { submissionId: sub.id, type: "review_order_changed", via, at: now, versionN: sub.current_version, actorId: actor.id, data });
    return { order: teamNames(db, chain), changed: true, roundSet: false, effects: [] };
  }
  logEvent(db, {
    submissionId: sub.id,
    type: "round_set",
    via,
    at: now,
    versionN: sub.current_version,
    actorId: actor.id,
    data: { ...data, kept: same },
  });
  // Whoever hands it over hears that it can go, the first time it is set.
  const effects: Effect[] = settingRound ? [{ kind: "round_set", submissionId: sub.id, actorId: actor.id }] : [];
  return { order: teamNames(db, chain), changed: !same, roundSet: true, effects };
}

/**
 * After changes are requested, the next version starts as a copy of the last
 * one, so a 24-image set does not have to be uploaded again to fix one slide.
 * Whoever may change the files starts it (startNewVersion).
 */
export function startNewVersion(db: Db, actor: User, submissionId: number, via: Via, now: Instant): { versionN: number } {
  const sub = loadSubmission(db, submissionId);
  assertMayChangeFiles(db, actor, sub, via);
  return { versionN: beginVersion(db, actor, sub, via, now) };
}

/** The next version, as a copy of the last one, started by this person (beginVersion). */
function beginVersion(db: Db, actor: User, sub: SubmissionRow, via: Via, at: Instant): number {
  const previous = currentVersion(db, sub);
  if (sub.status !== "changes_requested" || !previous.submitted_at) {
    throw new WorkflowError("invalid_state", "A new version can only be started after changes are requested.");
  }
  const n = previous.n + 1;
  const version = insert(db, "versions", { submission_id: sub.id, n, note: "", created_by: actor.id, created_at: at, submitted_at: null, locked_at: null });
  // Each file is carried over with its uploader, so whoever uploaded it still supplied the new version.
  for (const file of db.files.filter((f) => f.version_id === previous.id).sort((a, b) => a.id - b.id)) {
    const { id: _copied, ...copy } = file;
    insert(db, "files", { ...copy, version_id: version.id });
  }
  update(sub, { current_version: n, updated_at: at });
  logEvent(db, { submissionId: sub.id, type: "version_started", via, at, versionN: n, actorId: actor.id });
  return n;
}

/**
 * A file into the open version. Uploading a file with the same name replaces
 * it: that is what "fix slide 3 and send it again" means in practice (addFile).
 */
export function addFile(
  db: Db,
  actor: User,
  submissionId: number,
  file: Pick<FileRow, "name" | "mime" | "size" | "sha256" | "path">,
  via: Via,
  now: Instant,
): { fileId: number; versionN: number } {
  const sub = loadSubmission(db, submissionId);
  assertMayChangeFiles(db, actor, sub, via);
  const version = openVersion(db, sub);
  db.files = db.files.filter((f) => !(f.version_id === version.id && f.name === file.name));
  if (db.files.filter((f) => f.version_id === version.id).length >= MAX_FILES_PER_VERSION) {
    throw new WorkflowError("invalid_input", `A version can hold at most ${MAX_FILES_PER_VERSION} files.`);
  }
  const stored = insert(db, "files", { version_id: version.id, ...file, uploaded_by: actor.id, created_at: now });
  update(sub, { updated_at: now });
  return { fileId: stored.id, versionN: version.n };
}

/** What changed in the open version, said by whoever hands it over (setVersionNote). */
export function setVersionNote(db: Db, actor: User, submissionId: number, note: unknown, via: Via, now: Instant) {
  const sub = loadSubmission(db, submissionId);
  assertMayChangeFiles(db, actor, sub, via);
  const version = openVersion(db, sub);
  update(version, { note: clean(note, 2000) });
  update(sub, { updated_at: now });
  if (actor.id !== sub.submitted_by) {
    logEvent(db, { submissionId: sub.id, type: "note_changed", via, at: now, versionN: version.n, actorId: actor.id });
  }
}

/**
 * Everything a hand-over checks, without changing anything: whether this
 * person may hand it over, and that the version has files and every team in
 * the chain has someone to review it (planHandOver).
 */
function planHandOver(db: Db, actor: User, submissionId: number, via: Via) {
  const sub = loadSubmission(db, submissionId);
  assertMayChangeFiles(db, actor, sub, via);
  // From Claude, only the person's own, or a version they started themselves:
  // material under review could talk an admin's Claude into handing over
  // someone else's unfinished draft.
  if (via === "claude" && !mayHandOverFromClaude(db, actor, sub)) {
    throw new WorkflowError("forbidden", "From Claude you can hand over only your own submissions, or a version you started yourself.");
  }
  const version = openVersion(db, sub);
  const files = db.files.filter((f) => f.version_id === version.id).length;
  if (files === 0) throw new WorkflowError("invalid_state", "Upload at least one file before handing over.");
  // After Compliance asks for changes, nothing goes out until the next round is set.
  const anchor = anchorOf(db, sub);
  if (anchor && !anchor.roundSet) throw new WorkflowError("invalid_state", roundFirst(db, actor, sub));

  const stages = stagesOf(db, sub.id);
  // A team that came round again during an earlier version's review keeps
  // only its first turn: the second look was for that version.
  const firstTurns = stages.filter((stage, i) => stages.findIndex((s) => s.team_id === stage.team_id) === i);
  const repeats = stages.filter((stage) => !firstTurns.includes(stage));
  for (const stage of firstTurns) {
    if (teamReviewers(db, stage.team_id, sub.submitted_by).length === 0) {
      throw new WorkflowError(
        "invalid_state",
        `${teamById(db, stage.team_id)?.name ?? "A team"} has nobody who can review this. Ask an admin to add someone to that team.`,
      );
    }
  }
  return { sub, version, files, stages: firstTurns, repeats };
}

/** Whether this person could hand the submission over now, and to whom. Changes nothing; throws what handOver would. */
export function handOverReadiness(db: Db, actor: User, submissionId: number, via: Via): { versionN: number; files: number; firstTeam: string } {
  const plan = planHandOver(db, actor, submissionId, via);
  return { versionN: plan.version.n, files: plan.files, firstTeam: teamById(db, plan.stages[0]?.team_id ?? null)?.name ?? "the first team" };
}

/**
 * Sends the open version to the first team, and freezes its files. A new
 * version always starts the chain again from the top: an approval covers the
 * exact files that were looked at, never a later set (handOver).
 */
export function handOver(db: Db, actor: User, submissionId: number, via: Via, now: Instant): { versionN: number; effects: Effect[] } {
  const { sub, version, files, stages, repeats } = planHandOver(db, actor, submissionId, via);
  // Repeated turns go, and the rest close up.
  db.stages = db.stages.filter((s) => !repeats.includes(s));
  stages.forEach((stage, index) => {
    if (stage.position !== index + 1) update(stage, { position: index + 1 });
  });
  update(version, { submitted_at: now });
  for (const stage of stages) update(stage, { status: "pending", decided_by: null, decided_at: null });
  update(sub, { status: "in_review", waiting_since: now, last_nudged_at: null, updated_at: now });

  const first = one(stages[0], "first turn");
  logEvent(db, { submissionId: sub.id, type: "handed_over", via, at: now, versionN: version.n, actorId: actor.id, note: version.note || null, data: { files } });
  logEvent(db, { submissionId: sub.id, type: "sent_to_team", via: "system", at: now, versionN: version.n, teamId: first.team_id });
  return { versionN: version.n, effects: [{ kind: "your_turn", submissionId: sub.id, teamId: first.team_id }] };
}

/**
 * Did this person shape the version under review: upload any of its files
 * (carried-over files keep their uploader), create it or start it, remove a
 * file from it, change its note on someone else's behalf, or hand it over?
 * Whoever shaped it does not sign it off, admins included (suppliedVersion).
 */
export function suppliedVersion(db: Db, actorId: number, submissionId: number, versionN: number): boolean {
  const version = db.versions.find((v) => v.submission_id === submissionId && v.n === versionN);
  const uploaded = version !== undefined && db.files.some((f) => f.version_id === version.id && f.uploaded_by === actorId);
  const shaped = db.events.some(
    (e) =>
      e.submission_id === submissionId &&
      e.actor_id === actorId &&
      ((e.version_n === versionN && ["created", "version_started", "file_removed", "note_changed", "handed_over"].includes(e.type)) ||
        // A removal also shapes every later version: the file stays out of the set each new version starts from.
        (e.version_n !== null && e.version_n < versionN && e.type === "file_removed")),
  );
  return uploaded || shaped;
}

/**
 * Why someone on the team whose turn it is may not sign off the current
 * version, or null if they may: they submitted it, shaped it, or already
 * approved an earlier stage of it (signOffBar).
 */
export type SignOffBar = "submitter" | "supplied" | "approved_earlier";
type SignOffSubject = Pick<SubmissionRow, "id" | "submitted_by" | "current_version">;

export function signOffBar(db: Db, userId: number, sub: SignOffSubject): SignOffBar | null {
  if (userId === sub.submitted_by) return "submitter";
  if (suppliedVersion(db, userId, sub.id, sub.current_version)) return "supplied";
  const approvedEarlier = db.events.some(
    (e) => e.submission_id === sub.id && e.version_n === sub.current_version && e.type === "approved" && e.actor_id === userId,
  );
  return approvedEarlier ? "approved_earlier" : null;
}

/** Whether a team has anyone switched on who may sign off the current version (teamCanSignOff). */
export function teamCanSignOff(db: Db, teamId: number, sub: SignOffSubject): boolean {
  return db.users.some((member) => member.team_id === teamId && member.active && signOffBar(db, member.id, sub) === null);
}

/** What the reviewer was looking at when they decided: a decision for anything else is refused. */
export type Seen = { version: number; stage: number };

/**
 * What a reviewer can do with their team's turn: approve it, send it back for
 * changes, or send it back and make the changes themselves.
 */
export type Decision = "approve" | "request_changes" | "make_changes";

/** Whether someone else in this team, other than the submitter, could sign off a version this person changes (teamHasAnotherSigner). */
export function teamHasAnotherSigner(db: Db, teamId: number, actorId: number, submitterId: number): boolean {
  return db.users.some((u) => u.team_id === teamId && u.active && u.id !== actorId && u.id !== submitterId);
}

/**
 * The only way anything is approved. A decision is always a person pressing a
 * button: on the submission's page ("web"), or in the submission card in
 * Claude ("claude"), whose tool the model cannot call. No tool Claude itself
 * can call ever reaches this function (decide).
 */
export function decide(
  db: Db,
  actor: User,
  submissionId: number,
  decision: Decision,
  note: unknown,
  seen: Seen,
  now: Instant,
  via: "web" | "claude" = "web",
): { status: Status; effects: Effect[]; versionN: number } {
  const text = clean(note, 4000);
  const sub = loadSubmission(db, submissionId);
  if (sub.status !== "in_review") throw new WorkflowError("invalid_state", "This is not waiting on a review.");
  const stage = currentStage(db, sub.id);
  if (!stage) throw new WorkflowError("invalid_state", "This is not waiting on a review.");
  if (actor.team_id !== stage.team_id) throw new WorkflowError("forbidden", "It is not your team's turn to review this.");
  const bar = signOffBar(db, actor.id, sub);
  if (bar === "submitter") throw new WorkflowError("forbidden", "You cannot sign off your own submission.");
  if (seen.version !== sub.current_version || seen.stage !== stage.position) {
    throw new WorkflowError(
      "invalid_state",
      `This submission has moved on since you opened it (it is now version ${sub.current_version}). Reload the page and review it again.`,
    );
  }
  if (bar === "supplied") {
    throw new WorkflowError("forbidden", "You supplied or handed over this version, so someone else in your team must sign it off.");
  }
  // Someone moved to another team, or a team that comes round again, does not approve the same version twice.
  if (bar === "approved_earlier") {
    throw new WorkflowError(
      "forbidden",
      "You already approved an earlier turn of this version, so someone else in your team must sign this one off.",
    );
  }

  if (decision === "request_changes" || decision === "make_changes") {
    // Making them yourself is changing someone else's files: only for those who may.
    const making = decision === "make_changes";
    if (making && !mayChangeFilesVia(db, actor, sub, "web")) {
      throw new WorkflowError(
        "forbidden",
        "Only someone an admin has allowed to change the files can make the changes themselves. Request changes and say what to change.",
      );
    }
    if (making && !teamHasAnotherSigner(db, stage.team_id, actor.id, sub.submitted_by)) {
      throw new WorkflowError(
        "invalid_state",
        "Nobody else in your team could sign off your changes. Request changes instead, or ask an admin to add someone to your team.",
      );
    }
    if (text.length < 3) {
      throw new WorkflowError(
        "invalid_input",
        making ? "Say what you will change, so it is on the record." : "Say what needs to change so Marketing can act on it.",
      );
    }
    update(stage, { status: "changes_requested", decided_by: actor.id, decided_at: now });
    update(sub, { status: "changes_requested", waiting_since: now, last_nudged_at: null, updated_at: now });
    logEvent(db, {
      submissionId: sub.id,
      type: "changes_requested",
      via,
      at: now,
      versionN: sub.current_version,
      actorId: actor.id,
      teamId: stage.team_id,
      note: text,
      data: making ? { making: true } : undefined,
    });
    // The next version opens for them at once: they started it, so they supplied it and someone else signs it off.
    const versionN = making ? beginVersion(db, actor, sub, via, now) : sub.current_version;
    const effects: Effect[] = [
      { kind: "changes_requested", submissionId: sub.id, teamId: stage.team_id, making },
      { kind: "signed_off", submissionId: sub.id, teamId: stage.team_id, actorId: actor.id, decision: "changes_requested", making },
    ];
    // Compliance's request holds the next version until the next round is set (anchorOf).
    if (anchorOf(db, sub)) effects.push({ kind: "round_needed", submissionId: sub.id, teamId: stage.team_id, actorId: actor.id });
    return { status: "changes_requested", effects, versionN };
  }

  update(stage, { status: "approved", decided_by: actor.id, decided_at: now });
  logEvent(db, {
    submissionId: sub.id,
    type: "approved",
    via,
    at: now,
    versionN: sub.current_version,
    actorId: actor.id,
    teamId: stage.team_id,
    note: text || null,
  });

  const next = currentStage(db, sub.id);
  if (next) {
    update(sub, { waiting_since: now, last_nudged_at: null, updated_at: now });
    logEvent(db, { submissionId: sub.id, type: "sent_to_team", via: "system", at: now, versionN: sub.current_version, teamId: next.team_id });
    const effects: Effect[] = [
      { kind: "your_turn", submissionId: sub.id, teamId: next.team_id },
      { kind: "signed_off", submissionId: sub.id, teamId: stage.team_id, actorId: actor.id, decision: "approved", making: false },
    ];
    return { status: "in_review", effects, versionN: sub.current_version };
  }

  // The last approval releases the version and locks it: nothing is left to orchestrate.
  update(currentVersion(db, sub), { locked_at: now });
  update(sub, { status: "released", waiting_since: null, last_nudged_at: null, updated_at: now });
  logEvent(db, { submissionId: sub.id, type: "released", via: "system", at: now, versionN: sub.current_version });
  return { status: "released", effects: [{ kind: "released", submissionId: sub.id }], versionN: sub.current_version };
}

/**
 * Who may change the turns still to come of a submission in review: someone
 * ticked to change the review flow, whichever team it is waiting on, but never
 * on their own submission or on a version they supplied (mayChangeTurns).
 */
export function mayChangeTurns(db: Db, actor: User, submissionId: number): boolean {
  if (!canChangeFlow(db, actor.id)) return false;
  const sub = loadSubmission(db, submissionId);
  const stage = sub.status === "in_review" ? currentStage(db, sub.id) : undefined;
  if (!stage || actor.id === sub.submitted_by) return false;
  return !suppliedVersion(db, actor.id, sub.id, sub.current_version);
}

/**
 * Rewrites the turns still to come of a submission in review, the current one
 * included. The turns already approved for this version stay. A team that
 * approved this version may come round again, but no team has two turns still
 * to come, and Compliance always has the last one. Like a decision it is the
 * register's pages only, and never a Claude tool (setTurnsToCome).
 */
export function setTurnsToCome(
  db: Db,
  actor: User,
  submissionId: number,
  input: { teams: unknown; note: unknown },
  seen: Seen,
  now: Instant,
): { order: string[]; changed: boolean; effects: Effect[] } {
  const note = clean(input.note, 1000);
  const sub = loadSubmission(db, submissionId);
  const stage = sub.status === "in_review" ? currentStage(db, sub.id) : undefined;
  if (!stage) throw new WorkflowError("invalid_state", "This is not waiting on a review.");
  if (seen.version !== sub.current_version || seen.stage !== stage.position) {
    throw new WorkflowError("invalid_state", "This submission has moved on since you opened it. Reload the page and try again.");
  }
  if (!mayChangeTurns(db, actor, sub.id)) {
    throw new WorkflowError(
      "forbidden",
      "Only someone an admin has allowed to can change the review flow, and never for their own submission or a version they supplied.",
    );
  }

  const stages = stagesOf(db, sub.id);
  const done = stages.filter((s) => s.status !== "pending");
  const before = stages.filter((s) => s.status === "pending").map((s) => s.team_id);
  const teams = Array.isArray(input.teams) ? input.teams.map(Number) : [];
  if (teams.length < 1 || teams.some((id) => !Number.isSafeInteger(id))) {
    throw new WorkflowError("invalid_input", "Choose at least one team to review it next.");
  }
  if (done.length + teams.length > MAX_TURNS) {
    throw new WorkflowError("invalid_input", `A version can go through at most ${MAX_TURNS} turns, the approved ones included.`);
  }
  if (new Set(teams).size !== teams.length) throw new WorkflowError("invalid_input", "A team can have only one turn still to come.");
  for (const teamId of teams) {
    if (!teamById(db, teamId)) throw new WorkflowError("invalid_input", "One of the chosen teams does not exist.");
  }
  if (teamById(db, lastOf(teams) ?? null)?.kind !== "compliance") {
    throw new WorkflowError("invalid_input", "Compliance reviews last: end the turns with the Compliance team.");
  }
  const names = teamNames(db, teams);
  if (before.length === teams.length && before.every((teamId, i) => teamId === teams[i])) {
    return { order: names, changed: false, effects: [] };
  }
  if (note.length < 3) throw new WorkflowError("invalid_input", "Say why the flow changes, so the teams know what to look at.");
  // Otherwise the submission would wait on a team that can never sign it off.
  teams.forEach((teamId, i) => {
    if (!teamCanSignOff(db, teamId, sub)) {
      throw new WorkflowError(
        "invalid_state",
        `Nobody in ${names[i] ?? "that team"} can sign off version ${sub.current_version}: each of them submitted it, supplied it or already approved a turn of it. Ask an admin to add someone to that team.`,
      );
    }
  });

  // The turns still to come are replaced, numbered on from the approved ones.
  const firstPosition = (lastOf(done)?.position ?? 0) + 1;
  db.stages = db.stages.filter((s) => !(s.submission_id === sub.id && s.status === "pending"));
  teams.forEach((teamId, index) =>
    insert(db, "stages", { submission_id: sub.id, team_id: teamId, position: firstPosition + index, status: "pending", decided_by: null, decided_at: null }),
  );
  logEvent(db, {
    submissionId: sub.id,
    type: "turns_changed",
    via: "web",
    at: now,
    versionN: sub.current_version,
    actorId: actor.id,
    teamId: stage.team_id,
    note,
    data: { from: teamNames(db, before).join(", then "), to: names.join(", then ") },
  });

  // If the first turn changes hands, that team is emailed and its clock starts.
  const firstTeam = one(teams[0], "first turn");
  const handedOn = firstTeam !== stage.team_id;
  if (handedOn) {
    update(sub, { waiting_since: now, last_nudged_at: null, updated_at: now });
    logEvent(db, { submissionId: sub.id, type: "sent_to_team", via: "system", at: now, versionN: sub.current_version, teamId: firstTeam });
  } else {
    update(sub, { updated_at: now });
  }
  const effects: Effect[] = handedOn ? [{ kind: "your_turn", submissionId: sub.id, teamId: firstTeam }] : [];
  return { order: names, changed: true, effects };
}

/** The members of a team who may sign off the current version: switched on, and not barred (signOffCandidates). */
export function signOffCandidates(db: Db, teamId: number, sub: SignOffSubject): User[] {
  return db.users.filter((u) => u.team_id === teamId && u.active && signOffBar(db, u.id, sub) === null).sort(byName);
}

/**
 * Who may ask one member of the team whose turn it is to sign it off: anyone
 * in that team, and anyone who may change its turns. Never its submitter, who
 * does not choose who reviews their own work (mayAskForSignOff).
 */
export function mayAskForSignOff(db: Db, actor: User, submissionId: number): boolean {
  const sub = loadSubmission(db, submissionId);
  const stage = sub.status === "in_review" ? currentStage(db, sub.id) : undefined;
  if (!stage || actor.id === sub.submitted_by) return false;
  return actor.team_id === stage.team_id || mayChangeTurns(db, actor, sub.id);
}

export const MAX_ASK_NOTE = 1000;

/**
 * Asks one person in the team whose turn it is to sign it off, with an
 * optional message: they are emailed, and it is on the record. Anyone in the
 * team can still decide (askToSignOff).
 */
export function askToSignOff(
  db: Db,
  actor: User,
  submissionId: number,
  input: { person: unknown; note: unknown },
  seen: Seen,
  now: Instant,
  via: "web" | "claude" = "web",
): { name: string; effects: Effect[] } {
  const note = clean(input.note, MAX_ASK_NOTE);
  const sub = loadSubmission(db, submissionId);
  const stage = sub.status === "in_review" ? currentStage(db, sub.id) : undefined;
  if (!stage) throw new WorkflowError("invalid_state", "This is not waiting on a review.");
  if (seen.version !== sub.current_version || seen.stage !== stage.position) {
    throw new WorkflowError("invalid_state", "This submission has moved on since you opened it. Reload the page and try again.");
  }
  if (!mayAskForSignOff(db, actor, sub.id)) {
    throw new WorkflowError(
      "forbidden",
      "Only someone in the team whose turn it is, or someone who can change the review flow, can ask for a sign-off.",
    );
  }
  const team = teamById(db, stage.team_id)?.name ?? "the team";
  const person = userById(db, Number(input.person));
  if (!person || !person.active || person.team_id !== stage.team_id) throw new WorkflowError("invalid_input", `Choose someone in ${team}.`);
  if (person.id === actor.id) throw new WorkflowError("invalid_input", "Choose someone other than yourself.");
  if (signOffBar(db, person.id, sub) !== null) {
    throw new WorkflowError(
      "invalid_state",
      `${person.name} cannot sign off version ${sub.current_version}: they submitted it, supplied it or already approved a turn of it.`,
    );
  }
  logEvent(db, {
    submissionId: sub.id,
    type: "sign_off_asked",
    via,
    at: now,
    versionN: sub.current_version,
    actorId: actor.id,
    teamId: stage.team_id,
    note: note || null,
    data: { person: person.id, name: person.name },
  });
  return {
    name: person.name,
    effects: [{ kind: "sign_off_asked", submissionId: sub.id, teamId: stage.team_id, actorId: actor.id, personId: person.id }],
  };
}

/**
 * Takes a submission out of play without erasing it. Only something still in
 * the submitter's hands can be withdrawn (withdraw).
 */
export function withdraw(db: Db, actor: User, submissionId: number, via: Via, now: Instant) {
  const sub = loadSubmission(db, submissionId);
  assertSubmitter(actor, sub);
  if (sub.status !== "draft" && sub.status !== "changes_requested") {
    throw new WorkflowError("invalid_state", "Only a draft, or something sent back for changes, can be withdrawn.");
  }
  update(sub, { status: "withdrawn", waiting_since: null, last_nudged_at: null, updated_at: now });
  logEvent(db, { submissionId: sub.id, type: "withdrawn", via, at: now, versionN: sub.current_version, actorId: actor.id });
}

// ── Findings (lib/workflow.ts) ───────────────────────────────────────────────

export const FINDING_ID = /^F[1-9]\d{0,4}$/;
export const MAX_ITEM_NOTE = 2000;

/**
 * A submission's saved findings, oldest first. (Production also works out ids
 * for findings saved before ids existed, withFindingIds; every finding here
 * has one.)
 */
function savedFindings(db: Db, submissionId: number): FindingItem[][] {
  return db.findings.filter((f) => f.submission_id === submissionId).map((f) => f.items);
}

/** The findings as Claude sent them, kept to what the register stores (parseItems). */
function parseItems(raw: unknown): FindingItem[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 60) throw new WorkflowError("invalid_input", "Findings must be a list of at most 60 items.");
  return raw.map((entry: unknown) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const text = clean(item.text, 1500);
    if (!text) throw new WorkflowError("invalid_input", "Every finding needs a description.");
    const reference = clean(item.reference, 300);
    const fix = clean(item.fix, 1500);
    return {
      // An earlier finding's id when the check says this is the same issue;
      // saveFindings keeps it only if it is one, and numbers the rest.
      id: typeof item.id === "string" && FINDING_ID.test(item.id) ? item.id : "",
      severity: item.severity === "critical" ? "critical" : "minor",
      text,
      ...(reference ? { reference } : {}),
      ...(fix ? { fix } : {}),
      status: item.status === "resolved" ? "resolved" : "open",
    } satisfies FindingItem;
  });
}

/** Every finding id a submission has given out, and the highest number among them (findingIds). */
function findingIds(db: Db, submissionId: number): { known: Set<string>; highest: number } {
  const known = new Set<string>();
  let highest = 0;
  for (const items of savedFindings(db, submissionId)) {
    for (const item of items) {
      known.add(item.id);
      highest = Math.max(highest, Number(item.id.slice(1)));
    }
  }
  return { known, highest };
}

/**
 * A finding keeps the id it was given when it is the same issue as before (a
 * note left on it stays with it); a new one gets the next number. An id the
 * submission never gave out, or one already used in this save, counts as new
 * (numberFindings).
 */
function numberFindings(db: Db, submissionId: number, items: FindingItem[]) {
  const { known, highest } = findingIds(db, submissionId);
  let next = highest;
  const used = new Set<string>();
  for (const item of items) {
    if (!(item.id && known.has(item.id) && !used.has(item.id))) {
      next += 1;
      item.id = `F${next}`;
    }
    used.add(item.id);
  }
}

/**
 * Saves what Claude found, as written. A pre-check belongs to the submitter's
 * side; draft review notes belong to the team whose turn it is. Neither moves
 * the submission anywhere (saveFindings).
 */
export function saveFindings(
  db: Db,
  actor: User,
  submissionId: number,
  input: { kind: unknown; summary?: unknown; items?: unknown; rulebookVersion?: unknown },
  via: "web" | "claude",
  now: Instant,
): { findingId: number; versionN: number; ids: string[] } {
  const kind = input.kind === "review_notes" ? "review_notes" : input.kind === "precheck" ? "precheck" : null;
  if (!kind) throw new WorkflowError("invalid_input", "Kind must be 'precheck' or 'review_notes'.");
  const summary = clean(input.summary, 3000);
  const items = parseItems(input.items);
  if (!summary && items.length === 0) throw new WorkflowError("invalid_input", "There is nothing to save.");

  let rulebookVersion: number | null = null;
  if (input.rulebookVersion !== undefined && input.rulebookVersion !== null) {
    rulebookVersion = Number(input.rulebookVersion);
    if (!db.rulebook.some((r) => r.version === rulebookVersion)) {
      throw new WorkflowError("invalid_input", "That rulebook version does not exist.");
    }
  }

  const sub = loadSubmission(db, submissionId);
  if (sub.status === "released" || sub.status === "withdrawn") {
    throw new WorkflowError("invalid_state", `This submission is ${sub.status}. Its record is closed.`);
  }
  if (kind === "precheck") {
    const submitter = userById(db, sub.submitted_by);
    const sameTeam = actor.team_id !== null && actor.team_id === submitter?.team_id;
    if (actor.id !== sub.submitted_by && !sameTeam && !isAdmin(actor)) {
      throw new WorkflowError("forbidden", "A pre-check is saved by the submitter or their team.");
    }
  } else {
    const stage = sub.status === "in_review" ? currentStage(db, sub.id) : undefined;
    if (!stage || actor.team_id !== stage.team_id) {
      throw new WorkflowError("forbidden", "Review notes are saved by the team whose turn it is.");
    }
  }

  numberFindings(db, sub.id, items);
  const saved = insert(db, "findings", {
    submission_id: sub.id,
    version_n: sub.current_version,
    kind,
    author_id: actor.id,
    via,
    rulebook_version: rulebookVersion,
    summary,
    items,
    created_at: now,
  });
  logEvent(db, {
    submissionId: sub.id,
    type: kind === "precheck" ? "precheck_saved" : "notes_saved",
    via,
    at: now,
    versionN: sub.current_version,
    actorId: actor.id,
    teamId: kind === "review_notes" ? actor.team_id : null,
    data: {
      findings: items.length,
      open: items.filter((i) => i.status === "open").length,
      critical_open: items.filter((i) => i.status === "open" && i.severity === "critical").length,
      rulebook: rulebookVersion,
    },
  });
  update(sub, { updated_at: now });
  return { findingId: saved.id, versionN: sub.current_version, ids: items.map((item) => item.id) };
}

/**
 * A note on one finding, from anyone signed in: a question, a doubt, a "this
 * needs Research to confirm". It changes nothing about the finding or the
 * submission; it goes on the record, under the finding wherever it is shown,
 * and to the people who can change the review flow (addItemNote).
 */
export function addItemNote(
  db: Db,
  actor: User,
  submissionId: number,
  input: { item: unknown; text: unknown },
  via: Via,
  now: Instant,
): { effects: Effect[] } {
  const itemId = typeof input.item === "string" && FINDING_ID.test(input.item) ? input.item : null;
  if (!itemId) throw new WorkflowError("invalid_input", "Choose the finding the note is about.");
  const text = clean(input.text, MAX_ITEM_NOTE);
  if (text.length < 2) throw new WorkflowError("invalid_input", "Write the note first.");

  const sub = loadSubmission(db, submissionId);
  if (sub.status === "released" || sub.status === "withdrawn") {
    throw new WorkflowError("invalid_state", `This submission is ${sub.status}. Its record is closed.`);
  }
  // The finding as most recently saved, for the record's wording.
  const item = [...savedFindings(db, sub.id)].reverse().flat().find((candidate) => candidate.id === itemId);
  if (!item) throw new WorkflowError("not_found", `${refOf(sub.id)} has no finding ${itemId}.`);
  logEvent(db, {
    submissionId: sub.id,
    type: "item_note",
    via,
    at: now,
    versionN: sub.current_version,
    actorId: actor.id,
    teamId: actor.team_id,
    note: text,
    data: { item: itemId, severity: item.severity, finding: item.text.slice(0, 200) },
  });
  update(sub, { updated_at: now });
  return { effects: [{ kind: "item_noted", submissionId: sub.id, actorId: actor.id, item: itemId }] };
}

// ── The rulebook (lib/rulebook.ts) ───────────────────────────────────────────
// The one set of rules every check runs against. Each save is a new version
// and old versions are kept, so a saved check can always be read next to the
// rules it was made under.

/** rulebook.ts, currentRulebook. */
export function currentRulebook(db: Db): RulebookVersion {
  return one([...db.rulebook].sort((a, b) => b.version - a.version)[0], "rulebook");
}

/** Compliance owns the rulebook (canEditRulebook). */
export function canEditRulebook(db: Db, user: User): boolean {
  return user.role === "admin" || teamById(db, user.team_id)?.kind === "compliance";
}

/** rulebook.ts, saveRulebook. */
export function saveRulebook(db: Db, actor: User, input: { body: unknown; note: unknown }, now: Instant): { version: number } {
  if (!canEditRulebook(db, actor)) throw new WorkflowError("forbidden", "Only Compliance can change the rulebook.");
  const body = typeof input.body === "string" ? input.body.replace(/\r\n/g, "\n").trim() : "";
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 300) : "";
  if (body.length < 200) throw new WorkflowError("invalid_input", "The rulebook is too short to be useful.");
  if (body.length > 60_000) throw new WorkflowError("invalid_input", "Keep the rulebook under 60,000 characters.");
  if (!note) throw new WorkflowError("invalid_input", "Say in a line what changed.");
  if (body === currentRulebook(db).body.trim()) throw new WorkflowError("invalid_input", "Nothing has changed.");
  const version = currentRulebook(db).version + 1;
  db.rulebook.push({ version, body: `${body}\n`, note, created_by: actor.id, created_at: now });
  return { version };
}

// ── Emails (a stand-in for lib/notify.ts) ────────────────────────────────────

/**
 * Who each effect reaches. Production emails them after the commit and records
 * every send as an event, naming the transport that carried it; the miniature
 * sends nothing and records the same event under a stand-in transport, "mail",
 * so the record and the register's sheet read as production's do.
 */
function recipients(db: Db, effect: Effect): number {
  const sub = loadSubmission(db, effect.submissionId);
  switch (effect.kind) {
    case "your_turn":
      return teamReviewers(db, effect.teamId, sub.submitted_by).length;
    case "signed_off":
    case "item_noted":
      return flowOrchestrators(db).filter((u) => u.id !== effect.actorId).length;
    case "round_needed":
      return nextRoundSetterNames(db, sub).length;
    default:
      return 1;
  }
}

function recordEmails(db: Db, effects: Effect[], now: Instant) {
  for (const effect of effects) {
    const sub = loadSubmission(db, effect.submissionId);
    logEvent(db, {
      submissionId: sub.id,
      type: "email_sent",
      via: "system",
      at: now,
      versionN: sub.current_version,
      teamId: "teamId" in effect ? effect.teamId : null,
      data: { kind: effect.kind, transport: "mail", sent: recipients(db, effect) },
    });
  }
}

// ── run(): the one way the miniature changes anything ────────────────────────

export type NewFile = Pick<FileRow, "name" | "mime" | "size" | "sha256" | "path">;

/** Every change a person can make, from the page or from the card in Claude, as one value. */
export type Action =
  | { type: "create_submission"; actorId: number; via: Via; title: string; division: Division; channel: string; brief: string; chain: number[]; neededBy: Day | null }
  | { type: "add_file"; actorId: number; via: Via; submissionId: number; file: NewFile }
  | { type: "hand_over"; actorId: number; via: Via; submissionId: number; note?: string }
  | { type: "start_version"; actorId: number; via: Via; submissionId: number }
  | { type: "decide"; actorId: number; via: "web" | "claude"; submissionId: number; decision: Decision; note: string; seen: Seen }
  | { type: "ask_sign_off"; actorId: number; via: "web" | "claude"; submissionId: number; person: number; note: string; seen: Seen }
  | { type: "set_review_order"; actorId: number; via: Via; submissionId: number; teams: number[] }
  | { type: "set_turns"; actorId: number; submissionId: number; teams: number[]; note: string; seen: Seen }
  | { type: "save_findings"; actorId: number; via: "web" | "claude"; submissionId: number; kind: "precheck" | "review_notes"; summary: string; items: unknown[]; rulebookVersion: number }
  | { type: "add_item_note"; actorId: number; via: Via; submissionId: number; item: string; text: string }
  | { type: "withdraw"; actorId: number; via: Via; submissionId: number }
  | { type: "save_rulebook"; actorId: number; body: string; note: string };

export type Outcome = { ok: true; db: Db; message: string } | { ok: false; message: string };

/** How far the clock moves with each change. */
export const MINUTES_PER_CHANGE = 3;

/**
 * Runs an action to completion or not at all, a few minutes after the last
 * one: a refusal returns the rule's words and no register.
 */
export function run(db: Db, action: Action): Outcome {
  return runAt(db, action, later(db.clock, MINUTES_PER_CHANGE));
}

/** The same, at a given moment: data.ts replays the days before today this way. */
export function runAt(db: Db, action: Action, now: Instant): Outcome {
  try {
    const { db: next, result } = transaction(db, (tx) => {
      tx.clock = now > tx.clock ? now : tx.clock;
      return apply(tx, action, now);
    });
    return { ok: true, db: next, message: result };
  } catch (err) {
    if (err instanceof WorkflowError) return { ok: false, message: err.message };
    throw err;
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Each action calls its rule, records the emails that follow, and answers in the connector's words (lib/connector/tools.ts). */
function apply(db: Db, action: Action, now: Instant): string {
  const actor = userById(db, action.actorId);
  if (!actor || !actor.active) throw new WorkflowError("forbidden", "You are not signed in.");
  switch (action.type) {
    case "create_submission": {
      const { ref } = createSubmission(db, actor, { ...action }, action.via, now);
      return `Created ${ref} as a draft. Review order: ${teamNames(db, action.chain).join(", then ")}.`;
    }
    case "add_file":
      addFile(db, actor, action.submissionId, action.file, action.via, now);
      return `${JSON.stringify(action.file.name)} added.`;
    case "hand_over": {
      if (action.note !== undefined) setVersionNote(db, actor, action.submissionId, action.note, action.via, now);
      const result = handOver(db, actor, action.submissionId, action.via, now);
      recordEmails(db, result.effects, now);
      const team = teamById(db, currentStage(db, action.submissionId)?.team_id ?? null)?.name ?? "the first team";
      return `Version ${result.versionN} is now with ${team}. Its files are frozen while it is in review.`;
    }
    case "start_version": {
      const { versionN } = startNewVersion(db, actor, action.submissionId, action.via, now);
      return `Version ${versionN} is started, as a copy of version ${versionN - 1}. Replace the files that changed, then hand it over.`;
    }
    case "decide": {
      const result = decide(db, actor, action.submissionId, action.decision, action.note, action.seen, now, action.via);
      recordEmails(db, result.effects, now);
      const sub = loadSubmission(db, action.submissionId);
      if (result.status === "released") return `Version ${action.seen.version} is approved, locked and released.`;
      if (action.decision === "approve") {
        const next = teamById(db, currentStage(db, sub.id)?.team_id ?? null)?.name ?? "the next team";
        return `Approved. Version ${action.seen.version} is now with ${next}.`;
      }
      if (action.decision === "make_changes") return `Sent back, and version ${result.versionN} is open for you to make the changes.`;
      return `Sent back to ${userById(db, sub.submitted_by)?.name ?? "the submitter"} with your note.`;
    }
    case "ask_sign_off": {
      const result = askToSignOff(db, actor, action.submissionId, { person: action.person, note: action.note }, action.seen, now, action.via);
      recordEmails(db, result.effects, now);
      return `Asked ${result.name}. They have been emailed.`;
    }
    case "set_review_order": {
      const result = setReviewOrder(db, actor, action.submissionId, action.teams, action.via, now);
      recordEmails(db, result.effects, now);
      const ref = refOf(action.submissionId);
      const order = result.order.join(", then ");
      return result.roundSet
        ? `${ref}'s next round is set: ${order}. It can be handed over once the changed files are in.`
        : result.changed
          ? `${ref} now goes to ${order}.`
          : `${ref} already goes to ${order}.`;
    }
    case "set_turns": {
      const result = setTurnsToCome(db, actor, action.submissionId, { teams: action.teams, note: action.note }, action.seen, now);
      recordEmails(db, result.effects, now);
      return result.changed ? `The turns still to come are now ${result.order.join(", then ")}.` : "The turns still to come are unchanged.";
    }
    case "save_findings": {
      const saved = saveFindings(
        db,
        actor,
        action.submissionId,
        { kind: action.kind, summary: action.summary, items: action.items, rulebookVersion: action.rulebookVersion },
        action.via,
        now,
      );
      const items = db.findings.find((f) => f.id === saved.findingId)?.items ?? [];
      const open = items.filter((i) => i.status === "open").length;
      return (
        `Saved against version ${saved.versionN}: ${plural(items.length, "finding")}, ${open} open` +
        `${saved.ids.length ? ` (${saved.ids.join(", ")}, in the order given)` : ""}. ` +
        "Reviewers see it as advisory. Nothing was approved or sent."
      );
    }
    case "add_item_note": {
      const result = addItemNote(db, actor, action.submissionId, { item: action.item, text: action.text }, action.via, now);
      recordEmails(db, result.effects, now);
      return `Your note on ${action.item} is on the record.`;
    }
    case "withdraw":
      withdraw(db, actor, action.submissionId, action.via, now);
      return `${refOf(action.submissionId)} is withdrawn.`;
    case "save_rulebook": {
      const { version } = saveRulebook(db, actor, { body: action.body, note: action.note }, now);
      return `Saved as rulebook version ${version}. Every check from now on runs against it.`;
    }
  }
}
