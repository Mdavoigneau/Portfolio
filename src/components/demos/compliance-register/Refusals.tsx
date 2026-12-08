/* What the rules refuse on this submission, right now. Each row is an action
   the page or the card would send for someone; pressing Try runs the real rule
   on a copy of the register and throws the copy away, so the refusal shows in
   production's words and nothing changes. The list follows the submission:
   as it moves on, different things become impossible. */

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Fold, ResultLine, SMALL_BTN } from "./controls";
import type { Ctx } from "./types";
import { refusals } from "./viewing";

export default function Refusals({ ctx, submissionId, refLabel }: { ctx: Ctx; submissionId: number; refLabel: string }) {
  const list = React.useMemo(() => refusals(ctx.db, submissionId), [ctx.db, submissionId]);
  if (list.length === 0) return null;
  return (
    <Fold summary={`What the rules refuse on ${refLabel} now: ${list.length} things to try`} className="border-t border-line-strong pt-3">
      <p className="mt-2 text-[11.5px] text-ink-3">Each try runs the ported rule on a copy of the register, then throws the copy away.</p>
      <ul className="mt-2 flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
        {list.map((r) => {
          const key = `try-${r.key}`;
          return (
            <li key={r.key} className="flex flex-col gap-1.5 px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12.5px] text-ink">
                  <span className="font-medium">{r.who}</span> {r.what}
                </span>
                <Button variant="outline" className={SMALL_BTN} onClick={() => ctx.tryOut(r.action, key)} aria-label={`Try: ${r.who} ${r.what}`}>
                  Try
                </Button>
              </div>
              <ResultLine outcome={ctx.result(key)} />
            </li>
          );
        })}
      </ul>
    </Fold>
  );
}
