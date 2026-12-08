/* Who is looking. Production knows from the sign-in; here the visitor picks.
   The same submission reads differently to the person who submitted it, to
   the team whose turn it is and to Compliance, because every rule is about
   who is asking. Under the picker: who can move the submission on now. */

import * as React from "react";
import { cn } from "@/lib/cn";
import { refOf, teamById, type Db, type User } from "./logic";
import { STATUS_LABEL } from "./register";
import { FIELD, FOCUS_RING } from "./controls";
import { movers } from "./viewing";

type Tick = "can_create_submissions" | "sets_next_round" | "can_change_flow" | "can_change_files";

/** The ticks an admin gives on the Admin page, said as what they let a person do. */
const TICKS: ReadonlyArray<{ key: Tick; label: string }> = [
  { key: "can_create_submissions", label: "starts submissions" },
  { key: "sets_next_round", label: "sets the next round" },
  { key: "can_change_flow", label: "changes the review flow" },
  { key: "can_change_files", label: "makes the changes a review asks for" },
];

export default function PersonaBar({
  db,
  viewerId,
  focusId,
  onViewer,
}: {
  db: Db;
  viewerId: number;
  focusId: number;
  onViewer: (id: number) => void;
}) {
  const viewer = db.users.find((u) => u.id === viewerId);
  const team = (user: User) => teamById(db, user.team_id)?.name ?? "no team";
  const ticks = viewer ? TICKS.filter((t) => viewer[t.key]).map((t) => t.label) : [];
  const moves = movers(db, focusId);
  const status = db.submissions.find((s) => s.id === focusId)?.status;
  const ref = refOf(focusId);

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-line bg-surface px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <label htmlFor="cr-viewer" className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
          Viewing as
        </label>
        <select id="cr-viewer" value={viewerId} onChange={(event) => onViewer(Number(event.target.value))} className={cn(FIELD, "h-8 w-auto py-0 text-[12.5px]")}>
          {db.users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name}, {team(user)}
            </option>
          ))}
        </select>
        {viewer ? (
          <span className="text-[11.5px] text-ink-3">
            {ticks.length > 0 ? `Ticked to: ${ticks.join(", ")}.` : `No ticks: reviews for ${team(viewer)}.`}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1.5 border-t border-line pt-2.5 text-[12.5px]">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-3">Next move on {ref}</span>
        {moves.length === 0 ? (
          <span className="text-ink-2">
            {status ? `${STATUS_LABEL[status]}: ` : ""}nobody has a move left.
          </span>
        ) : (
          moves.map((move, moveIndex) => (
            <span key={move.what} className="inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
              {moveIndex > 0 ? <span className="text-ink-3">and</span> : null}
              {move.people.length === 0 ? <span className="text-ink-2">Nobody</span> : null}
              {move.people.map((person, index) => (
                <React.Fragment key={person.id}>
                  {index > 0 ? <span className="text-ink-3">or</span> : null}
                  <button
                    type="button"
                    aria-pressed={person.id === viewerId}
                    onClick={() => onViewer(person.id)}
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-[12px] font-medium",
                      FOCUS_RING,
                      person.id === viewerId ? "border-brand-line bg-brand-tint text-brand-700" : "border-line-strong text-ink hover:bg-sunken",
                    )}
                  >
                    {person.name}
                  </button>
                </React.Fragment>
              ))}
              <span className="text-ink-2">
                {move.what}
                {moveIndex < moves.length - 1 ? "," : "."}
              </span>
            </span>
          ))
        )}
      </div>
    </div>
  );
}
