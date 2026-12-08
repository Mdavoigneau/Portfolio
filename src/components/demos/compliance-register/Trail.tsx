/* The strip at the top of a submission's page and on its card in Claude: every
   round it has been through, turn by turn, then its release (ReviewTrail.tsx,
   reading register.ts reviewTrail). With more than one round, each round's
   first turn carries its version, so a new round leaves the one before in view. */

import * as React from "react";
import { cn } from "@/lib/cn";
import { daysLabel, daysSince, formatDay, formatDue, type Instant } from "./calendar";
import { dueState } from "./logic";
import { NEXT_ROUND_TO_SET, trailTurnLine } from "./asked";
import type { RegisterRow, TrailRound, TrailTurn } from "./register";

type Tone = "pos" | "neg" | "warn" | undefined;

const RULE: Record<NonNullable<Tone> | "none", string> = {
  pos: "border-pos",
  neg: "border-neg",
  warn: "border-series-2",
  none: "border-line-strong",
};

export default function Trail({
  trail,
  row,
  yourTurn,
  now,
}: {
  trail: TrailRound[];
  row: RegisterRow;
  /** The person looking may decide the turn under way. */
  yourTurn: boolean;
  now: Instant;
}) {
  const last = trail[trail.length - 1];
  return (
    <ol aria-label="Review rounds" className="grid grid-cols-[repeat(auto-fit,minmax(7.25rem,1fr))] gap-x-2 gap-y-3">
      {trail.flatMap((round) => {
        const first = round.toSet ? 1 : 0;
        const label = (index: number) => (trail.length === 1 ? undefined : index === 0 ? `Version ${round.version}` : "");
        const items: React.ReactNode[] = [];
        if (round.toSet) items.push(<Turn key={`${round.version}-next`} label={label(0)} team={NEXT_ROUND_TO_SET.team} line={NEXT_ROUND_TO_SET.line} />);
        round.turns.forEach((turn, index) =>
          items.push(
            <TrailTurnItem key={`${round.version}-${index}`} label={label(first + index)} turn={turn} past={round.past} row={row} yourTurn={yourTurn} now={now} />,
          ),
        );
        if (round === last) {
          items.push(
            <Turn
              key="release"
              label={label(first + round.turns.length)}
              team="Release"
              tone={row.status === "released" ? "pos" : undefined}
              line={
                row.status === "released"
                  ? `Locked and released, ${formatDay(row.releasedAt, now)}`
                  : row.status === "withdrawn"
                    ? "Withdrawn before release"
                    : `Locks version ${round.version}`
              }
            />,
          );
        }
        return items;
      })}
    </ol>
  );
}

function TrailTurnItem({
  label,
  turn,
  past,
  row,
  yourTurn,
  now,
}: {
  label: string | undefined;
  turn: TrailTurn;
  past: boolean;
  row: RegisterRow;
  yourTurn: boolean;
  now: Instant;
}) {
  const late = turn.state === "current" && turn.due !== null && dueState(turn.due, now) === "late";
  return (
    <Turn
      label={label}
      team={turn.team}
      tone={turn.state === "approved" ? "pos" : turn.state === "changes_requested" ? "neg" : turn.state === "current" ? "warn" : undefined}
      line={
        trailTurnLine(turn, past, now) ??
        (turn.state === "current" ? `${yourTurn ? "Your turn" : "Their turn"} · ${daysLabel(daysSince(row.waitingSince, now))}` : "Waiting")
      }
    >
      {turn.due ? (
        <span className={cn("block", late && "font-medium text-neg")}>
          {late ? "Late, due" : "Due"} {formatDue(turn.due, now)}
        </span>
      ) : null}
    </Turn>
  );
}

/** One turn: the version its round starts with (blank on the other turns, kept so the lines stay level), the team, and what became of its turn. */
function Turn({
  label,
  team,
  line,
  tone,
  children,
}: {
  label: string | undefined;
  team: string;
  line: string;
  tone?: Tone;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex min-w-0 flex-col gap-1">
      {label !== undefined ? (
        <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-3" aria-hidden={label === "" || undefined}>
          {label || " "}
        </div>
      ) : null}
      <div className={cn("flex-1 border-t-[3px] pt-1.5 text-[11px] leading-snug text-ink-3", RULE[tone ?? "none"])}>
        <div className="text-[12.5px] font-medium text-ink">{team}</div>
        {line}
        {children}
      </div>
    </li>
  );
}
