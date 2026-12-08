/* The turns of a review flow as rows that can be moved, removed and added to
   (FlowEditor.tsx), and the three forms that use it on a submission's page:
   the review order, the next round after Compliance asks for changes, and the
   turns still to come while it is in review. The editor only arranges; the
   rules check the rest (Compliance last, no team twice, someone able to sign
   off) and refuse in their own words. */

import * as React from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { listTeams, MAX_STAGES, MAX_TURNS, type Seen } from "./logic";
import { BTN, FIELD, FOCUS_RING, ResultLine } from "./controls";
import type { Ctx } from "./types";

function FlowEditor({
  ctx,
  turns,
  onChange,
  max,
  label,
}: {
  ctx: Ctx;
  turns: Array<number | null>;
  onChange: (turns: Array<number | null>) => void;
  max: number;
  label: string;
}) {
  const teams = listTeams(ctx.db);
  const choose = (index: number, teamId: number) => onChange(turns.map((t, i) => (i === index ? teamId : t)));
  const move = (index: number, by: -1 | 1) => {
    const next = [...turns];
    const a = next[index] ?? null;
    next[index] = next[index + by] ?? null;
    next[index + by] = a;
    onChange(next);
  };
  const remove = (index: number) => onChange(turns.filter((_, i) => i !== index));
  // A new row goes just above the last one, because the flow always ends with Compliance.
  const add = () => onChange([...turns.slice(0, -1), null, ...turns.slice(-1)]);
  const icon = cn("grid size-7 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-sunken disabled:opacity-40", FOCUS_RING);

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-3">{label}</legend>
      <ol className="flex flex-col gap-1.5">
        {turns.map((teamId, index) => (
          <li key={index} className="flex items-center gap-1">
            <span className="tnum w-4 shrink-0 text-right font-mono text-[11px] text-ink-3">{index + 1}</span>
            <select
              value={teamId ?? ""}
              required
              aria-label={`Turn ${index + 1}`}
              onChange={(event) => choose(index, Number(event.target.value))}
              className={cn(FIELD, "h-8 min-w-0 flex-1 py-0")}
            >
              <option value="" disabled>
                Choose a team
              </option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
            <button type="button" className={icon} aria-label={`Move turn ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)}>
              <ArrowUp className="size-3.5" aria-hidden />
            </button>
            <button
              type="button"
              className={icon}
              aria-label={`Move turn ${index + 1} down`}
              disabled={index === turns.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDown className="size-3.5" aria-hidden />
            </button>
            <button type="button" className={icon} aria-label={`Remove turn ${index + 1}`} disabled={turns.length === 1} onClick={() => remove(index)}>
              <X className="size-3.5" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      {turns.length < max ? (
        <button type="button" className={cn("flex w-fit items-center gap-1 rounded-md px-1.5 py-1 text-[12px] text-ink-2 hover:bg-sunken", FOCUS_RING)} onClick={add}>
          <Plus className="size-3.5" aria-hidden />
          Add a team
        </button>
      ) : null}
    </fieldset>
  );
}

const teamsOf = (turns: Array<number | null>) => turns.filter((t): t is number => t !== null);

/** Setting the next round after Compliance asked for changes: saving it, changed or not, is what lets the next version go. */
export function RoundForm({ ctx, submissionId, version, initial }: { ctx: Ctx; submissionId: number; version: number; initial: number[] }) {
  const [turns, setTurns] = React.useState<Array<number | null>>(initial);
  return (
    <form
      className="flex max-w-xl flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        ctx.send({ type: "set_review_order", actorId: ctx.viewerId, via: "web", submissionId, teams: teamsOf(turns) }, "round");
      }}
    >
      <FlowEditor ctx={ctx} turns={turns} onChange={setTurns} max={MAX_STAGES} label={`Teams for version ${version}, in order`} />
      <p className="text-[11.5px] text-ink-3">
        It starts as the last round. Keep it or change it: either way, saving it is what lets version {version} be handed over.
      </p>
      <div>
        <Button type="submit" className={BTN}>
          Save the next round
        </Button>
      </div>
      <ResultLine outcome={ctx.result("round")} refusalsOnly />
    </form>
  );
}

/** The review order line, with a way to change it for whoever may. */
export function OrderLine({
  ctx,
  submissionId,
  label,
  order,
  canChange,
}: {
  ctx: Ctx;
  submissionId: number;
  label: string;
  order: Array<{ teamId: number; team: string }>;
  canChange: boolean;
}) {
  const [editing, setEditing] = React.useState(false);
  const [turns, setTurns] = React.useState<Array<number | null>>(order.map((s) => s.teamId));
  const line = `${label}: ${order.map((s) => s.team).join(", then ")}`;
  if (!canChange) return <p className="text-[13px] text-ink">{line}</p>;
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-[13px] text-ink">
        {line}
        {!editing ? (
          <button
            type="button"
            className={cn("ml-2 rounded-sm text-[11.5px] text-ink-3 underline hover:text-ink", FOCUS_RING)}
            onClick={() => {
              setTurns(order.map((s) => s.teamId));
              setEditing(true);
            }}
          >
            Change
          </button>
        ) : null}
      </p>
      {editing ? (
        <form
          className="flex max-w-xl flex-col gap-2.5"
          onSubmit={(event) => {
            event.preventDefault();
            const out = ctx.send({ type: "set_review_order", actorId: ctx.viewerId, via: "web", submissionId, teams: teamsOf(turns) }, "order");
            if (out.ok) setEditing(false);
          }}
        >
          <FlowEditor ctx={ctx} turns={turns} onChange={setTurns} max={MAX_STAGES} label="Review order" />
          <p className="text-[11.5px] text-ink-3">Compliance always reviews last. The next hand-over starts with the first team.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" className={BTN}>
              Save review order
            </Button>
            <Button type="button" variant="ghost" className={BTN} onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <ResultLine outcome={ctx.result("order")} />
    </div>
  );
}

/** For whoever orchestrates the reviews: the turns still to come, the current one included (setTurnsToCome). */
export function TurnsForm({
  ctx,
  submissionId,
  seen,
  approved,
  toCome,
}: {
  ctx: Ctx;
  submissionId: number;
  seen: Seen;
  approved: string[];
  toCome: number[];
}) {
  const [turns, setTurns] = React.useState<Array<number | null>>(toCome);
  const [note, setNote] = React.useState("");
  return (
    <div className="flex flex-col gap-2.5">
      <p className="max-w-[40rem] text-[11.5px] text-ink-3">
        {approved.length > 0 ? `Approved for version ${seen.version}: ${approved.join(", then ")}. ` : ""}
        Change the turns still to come, the current one included. A team that approved can come round again. If the files need changing, the
        reviewer requests changes and you set the next version&rsquo;s order once it is back with the submitter.
      </p>
      <form
        className="flex max-w-xl flex-col gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          const out = ctx.send({ type: "set_turns", actorId: ctx.viewerId, submissionId, teams: teamsOf(turns), note, seen }, "turns");
          if (out.ok) setNote("");
        }}
      >
        <FlowEditor ctx={ctx} turns={turns} onChange={setTurns} max={MAX_TURNS - approved.length} label="Turns still to come" />
        <div className="flex flex-col gap-1">
          <label htmlFor="cr-flow-note" className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
            Why
          </label>
          <textarea
            id="cr-flow-note"
            rows={2}
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Research to check the figure, before Compliance"
            className={FIELD}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="submit" variant="outline" className={BTN}>
            Save the flow
          </Button>
          <span className="text-[11.5px] text-ink-3">Compliance stays last. If the first turn changes, that team is emailed.</span>
        </div>
      </form>
      <ResultLine outcome={ctx.result("turns")} />
    </div>
  );
}
