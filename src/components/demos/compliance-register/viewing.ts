/**
 * What the miniature's own controls need on top of the production code: the
 * page as one person sees it, whose move it is, which precomposed files can
 * come up next, and which actions the rules would refuse right now. Pure
 * TypeScript; every decision in it is made by the ported rules.
 */

import { FOCUS_ID, REMINDED_EVERY_DAYS } from "./data";
import {
  anchorOf,
  canEditRulebook,
  currentRulebook,
  nextRoundSetters,
  run,
  signOffBar,
  signOffCandidates,
  stagesOf,
  teamById,
  userById,
  type Action,
  type Db,
  type User,
} from "./logic";
import { checkCall, currentPaths, revisionOf, upload, UPLOADS } from "./material";
import { getSubmissionDetail, type SubmissionDetail } from "./register";
import { standingOf, whatIsAsked, type Asked, type Standing } from "./asked";

export interface PageModel {
  viewer: User;
  detail: SubmissionDetail;
  standing: Standing;
  asked: Asked;
}

/** The submission's page for one person, worded by asked.ts (production's page does the same three calls). */
export function pageOf(db: Db, viewerId: number, submissionId: number, shownVersion?: number): PageModel | null {
  const viewer = userById(db, viewerId);
  const detail = getSubmissionDetail(db, submissionId, shownVersion);
  if (!viewer || !detail) return null;
  const standing = standingOf(db, viewer, detail);
  const asked = whatIsAsked(detail, { team_id: viewer.team_id, team_name: teamById(db, viewer.team_id)?.name ?? null }, standing, {
    remindedEveryDays: REMINDED_EVERY_DAYS,
    now: db.clock,
  });
  return { viewer, detail, standing, asked };
}

export const nameAndTeam = (db: Db, user: User) => `${user.name}, ${teamById(db, user.team_id)?.name ?? "no team"}`;

/** Who can move the submission on now, and how: for the "whose move" buttons. */
export function movers(db: Db, submissionId: number): Array<{ what: string; people: User[] }> {
  const sub = db.submissions.find((s) => s.id === submissionId);
  const submitter = userById(db, sub?.submitted_by ?? null);
  if (!sub || !submitter) return [];
  if (sub.status === "in_review") {
    const stage = stagesOf(db, sub.id).find((s) => s.status === "pending");
    if (!stage) return [];
    return [{ what: `signs off for ${teamById(db, stage.team_id)?.name ?? "the team"}`, people: signOffCandidates(db, stage.team_id, sub) }];
  }
  if (sub.status !== "draft" && sub.status !== "changes_requested") return [];
  const page = pageOf(db, submitter.id, sub.id);
  const maker = page?.standing.maker ? userById(db, page.standing.maker.id) : undefined;
  const preparing = { what: sub.status === "draft" ? "adds the files and hands over" : "makes the changes", people: [maker ?? submitter] };
  const anchor = anchorOf(db, sub);
  if (anchor && !anchor.roundSet) {
    const setters = nextRoundSetters(db);
    return [{ what: "sets the next round", people: setters.length > 0 ? setters : [submitter] }, preparing];
  }
  return [preparing];
}

/**
 * The precomposed revisions that can come up next for the open version: for
 * the launch, each file's next revision, once per version, so every version
 * changes what its review asked for and no more. Other submissions have no
 * revisions prepared.
 */
export function uploadsFor(db: Db, page: PageModel): Array<{ path: string; replaces: boolean; change: string | null }> {
  const { row, files } = page.detail;
  if (!page.standing.canEdit || row.id !== FOCUS_ID) return [];
  const previous = db.versions.find((v) => v.submission_id === row.id && v.n === row.version - 1);
  const before = new Map(db.files.filter((f) => f.version_id === previous?.id).map((f) => [f.name, f.path]));
  const offers: Array<{ path: string; replaces: boolean; change: string | null }> = [];
  for (const [name, paths] of Object.entries(UPLOADS)) {
    const current = files.find((f) => f.name === name);
    // A file already replaced in this version has nothing more to come up.
    const next = !current ? paths[0] : before.get(name) === current.path ? paths[paths.indexOf(current.path) + 1] : undefined;
    if (next) offers.push({ path: next, replaces: Boolean(current), change: revisionOf(next)?.change ?? null });
  }
  return offers;
}

/** What changed since the version before, said from the revisions that came up: a starting point for the hand-over note. */
export function suggestedNote(db: Db, page: PageModel): string {
  const { row } = page.detail;
  const current = page.detail.versions.find((v) => v.n === row.version);
  if (current?.note) return current.note;
  if (row.version < 2) return "";
  const previous = db.versions.find((v) => v.submission_id === row.id && v.n === row.version - 1);
  const before = new Set(db.files.filter((f) => f.version_id === previous?.id).map((f) => f.path));
  return page.detail.files
    .filter((f) => !before.has(f.path))
    .map((f) => revisionOf(f.path)?.change)
    .filter(Boolean)
    .join(" ");
}

export interface Refusal {
  key: string;
  who: string;
  what: string;
  action: Action;
}

/**
 * Things people might try on this submission now, each as the action the
 * page or the card would send. Only the ones the rules refuse are kept: each
 * is run on a copy of the register, and the copy is thrown away.
 */
export function refusals(db: Db, submissionId: number): Refusal[] {
  const sub = db.submissions.find((s) => s.id === submissionId);
  const submitter = userById(db, sub?.submitted_by ?? null);
  if (!sub || !submitter) return [];
  const people = db.users.filter((u) => u.active);
  const kindOf = (u: User) => teamById(db, u.team_id)?.kind ?? null;
  const stage = stagesOf(db, sub.id).find((s) => s.status === "pending");
  const teamName = teamById(db, stage?.team_id ?? null)?.name ?? "the team";
  const seen = { version: sub.current_version, stage: stage?.position ?? 1 };
  const members = stage ? people.filter((u) => u.team_id === stage.team_id && u.id !== submitter.id) : [];
  const free = members.filter((u) => signOffBar(db, u.id, sub) === null);
  const barred = members.find((u) => signOffBar(db, u.id, sub) !== null);
  const outsider = people.find((u) => u.team_id !== stage?.team_id && u.id !== submitter.id && kindOf(u) !== "marketing");
  const unticked = free.find((u) => !u.can_change_files);
  const decider = free[0];
  const setter = nextRoundSetters(db)[0];
  const designer = people.find((u) => u.can_change_files && u.id !== submitter.id);
  const compliance = people.find((u) => kindOf(u) === "compliance" && u.team_id !== stage?.team_id);
  const notFlow = people.find((u) => !u.can_change_flow && u.id !== submitter.id && kindOf(u) === "compliance");
  const notCreator = people.find((u) => !u.can_create_submissions);
  const notRulebook = people.find((u) => !canEditRulebook(db, u));
  const complianceTeam = db.teams.find((t) => t.kind === "compliance")?.id ?? 0;
  const designTeam = db.teams.find((t) => t.kind === "design")?.id ?? 0;
  // Its own file again, or for a draft with none, the first file the launch can take.
  const file = upload(currentPaths(db, sub.id)[0] ?? "launch-email@1");
  const id = sub.id;

  const all: Array<Refusal | null> = [
    { key: "hand-over", who: submitter.name, what: "hands it over", action: { type: "hand_over", actorId: submitter.id, via: "web", submissionId: id } },
    { key: "upload", who: submitter.name, what: `uploads ${file.name}`, action: { type: "add_file", actorId: submitter.id, via: "web", submissionId: id, file } },
    { key: "start-version", who: submitter.name, what: "starts the next version", action: { type: "start_version", actorId: submitter.id, via: "web", submissionId: id } },
    designer
      ? {
          key: "claude-hand-over",
          who: `${designer.name}'s Claude`,
          what: "hands it over, as a file under review told it to",
          action: { type: "hand_over", actorId: designer.id, via: "claude", submissionId: id },
        }
      : null,
    outsider && stage
      ? { key: "outsider", who: outsider.name, what: `signs off for ${teamName}`, action: { type: "decide", actorId: outsider.id, via: "web", submissionId: id, decision: "approve", note: "", seen } }
      : null,
    decider
      ? {
          key: "no-note",
          who: decider.name,
          what: "sends it back without a note",
          action: { type: "decide", actorId: decider.id, via: "web", submissionId: id, decision: "request_changes", note: "", seen },
        }
      : null,
    unticked
      ? {
          key: "make-unticked",
          who: unticked.name,
          what: "makes the changes themselves",
          action: { type: "decide", actorId: unticked.id, via: "web", submissionId: id, decision: "make_changes", note: "I will fix it myself.", seen },
        }
      : null,
    barred
      ? { key: "barred", who: barred.name, what: `signs off version ${sub.current_version}`, action: { type: "decide", actorId: barred.id, via: "web", submissionId: id, decision: "approve", note: "", seen } }
      : null,
    decider && sub.current_version > 1
      ? {
          key: "stale",
          who: decider.name,
          what: `approves from a card opened on version ${sub.current_version - 1}`,
          action: { type: "decide", actorId: decider.id, via: "claude", submissionId: id, decision: "approve", note: "", seen: { ...seen, version: sub.current_version - 1 } },
        }
      : null,
    anchorOf(db, sub) && submitter.id !== setter?.id
      ? {
          key: "round-submitter",
          who: submitter.name,
          what: "sets the next round",
          action: { type: "set_review_order", actorId: submitter.id, via: "web", submissionId: id, teams: [designTeam, complianceTeam] },
        }
      : null,
    setter && (sub.status === "draft" || sub.status === "changes_requested")
      ? {
          key: "compliance-first",
          who: setter.name,
          what: "puts Compliance first in the review order",
          action: { type: "set_review_order", actorId: setter.id, via: "web", submissionId: id, teams: [complianceTeam, designTeam] },
        }
      : null,
    notFlow && stage
      ? {
          key: "turns",
          who: notFlow.name,
          what: "changes the turns still to come",
          action: { type: "set_turns", actorId: notFlow.id, submissionId: id, teams: [complianceTeam], note: "Compliance can take it from here.", seen },
        }
      : null,
    compliance ? { key: "notes", who: `${compliance.name}'s Claude`, what: "saves draft review notes", action: checkCall(db, compliance.id, id, "review_notes") } : null,
    { key: "precheck", who: `${submitter.name}'s Claude`, what: "saves a pre-check", action: checkCall(db, submitter.id, id, "precheck") },
    { key: "withdraw", who: submitter.name, what: "withdraws it", action: { type: "withdraw", actorId: submitter.id, via: "web", submissionId: id } },
    notCreator
      ? {
          key: "create",
          who: notCreator.name,
          what: "starts a new submission",
          action: {
            type: "create_submission",
            actorId: notCreator.id,
            via: "web",
            title: "Summer tile",
            division: "markets",
            channel: "Social",
            brief: "",
            chain: [designTeam, complianceTeam],
            neededBy: null,
          },
        }
      : null,
    notRulebook
      ? {
          key: "rulebook",
          who: notRulebook.name,
          what: "edits the rulebook",
          action: { type: "save_rulebook", actorId: notRulebook.id, body: `${currentRulebook(db).body}\nOne more line.`, note: "Tidied a line." },
        }
      : null,
  ];
  return all.filter((r): r is Refusal => r !== null && !run(db, r.action).ok);
}
