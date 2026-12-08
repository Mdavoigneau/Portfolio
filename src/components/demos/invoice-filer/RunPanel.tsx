/* The Run button, the day the files arrive, and the line that reports each run. */

import * as React from "react";
import { Check, EyeOff, Info, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { DAYS, INBOX, type Day } from "./data";
import { monthFolder } from "./logic";
import { FOCUS_RING, Panel, REVEAL } from "./controls";
import type { Ran } from "./types";

// Whether an October invoice still goes in October when the check runs: monthFolder says.
function october(day: Day): string {
  return monthFolder("2026-10-15", "", new Date(day.runAt)).note ? "October has closed" : "October still open";
}

interface Props {
  dayId: Day["id"];
  onDay: (id: Day["id"]) => void;
  onRun: () => void;
  last: Ran | null;
  stale: boolean;
  refusal: string;
  onTry: (file: number) => void;
}

export default function RunPanel({ dayId, onDay, onRun, last, stale, refusal, onTry }: Props) {
  const group = React.useId();
  const copies = INBOX.filter((f) => f.edit);

  return (
    <Panel className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <fieldset className="min-w-0">
          <legend className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-ink-3">The files arrive on</legend>
          <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-sunken p-1">
            {DAYS.map((d) => {
              const checked = d.id === dayId;
              return (
                <label
                  key={d.id}
                  className={cn(
                    "flex cursor-pointer items-start gap-1.5 rounded-md px-2.5 py-1.5 transition-colors",
                    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600",
                    checked ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
                  )}
                >
                  <input type="radio" name={group} value={d.id} checked={checked} onChange={() => onDay(d.id)} className="sr-only" />
                  <span
                    aria-hidden
                    className={cn(
                      "mt-0.5 grid size-3.5 shrink-0 place-items-center rounded-full border",
                      checked ? "border-brand bg-brand text-white" : "border-line-strong bg-surface"
                    )}
                  >
                    {checked ? <Check className="size-2.5" strokeWidth={3} /> : null}
                  </span>
                  <span>
                    <span className="block text-xs font-medium">{d.label}</span>
                    <span className="block font-mono text-[10px] text-ink-3">
                      checked 2 am {d.readOn}, {october(d)}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <Button size="sm" className="h-9 px-4 text-[13px]" onClick={onRun}>
          <Play aria-hidden />
          {last ? "Run the check again" : "Run tonight’s 2 am check"}
        </Button>
      </div>

      <p className="flex items-start gap-1.5 text-xs leading-relaxed text-ink-2">
        <EyeOff className="mt-0.5 size-3.5 shrink-0 text-ink-3" aria-hidden />
        <span>
          <span className="font-medium text-ink">Shadow mode.</span> The check runs on the live mailbox, but nothing moves: each
          file shows where it would have landed, or why it waits for the accounts team. The rules run in production&rsquo;s
          order: <code className="font-mono text-[11px] text-ink">checkInvoice</code>, <code className="font-mono text-[11px] text-ink">fileOrWait</code> and{" "}
          <code className="font-mono text-[11px] text-ink">keyRow</code> on each file as it arrived, then{" "}
          <code className="font-mono text-[11px] text-ink">sortRepeats</code> across the night.
        </span>
      </p>

      <div role="status" className="min-h-[1.1rem]">
        {refusal ? (
          <p key={`refused-${refusal}`} className={cn("flex items-start gap-1.5 font-mono text-[11px] leading-relaxed text-neg", REVEAL)}>
            <X className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>Not run: {refusal}</span>
          </p>
        ) : last ? (
          <p key={last.n} className={cn("flex items-start gap-1.5 font-mono text-[11px] leading-relaxed text-pos", REVEAL)}>
            <Check className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              Run {last.n}, {last.day.runLabel}: {last.night.summary}. Nothing moved.
            </span>
          </p>
        ) : null}
      </div>

      {stale && last ? (
        <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-2">
          <Info className="mt-0.5 size-3.5 shrink-0 text-brand-700" aria-hidden />
          <span>The day or a copy has changed since run {last.n}, so what you see is from before. Run the check again to see what it does now.</span>
        </p>
      ) : null}

      <p className="text-[11px] leading-relaxed text-ink-3">
        Then change what a resent copy prints,{" "}
        {copies.map((f, i) => (
          <React.Fragment key={f.id}>
            {i > 0 ? " or " : ""}
            <button
              type="button"
              onClick={() => onTry(f.id)}
              className={cn("rounded font-medium text-brand-700 underline decoration-brand-line underline-offset-2 hover:decoration-brand-700", FOCUS_RING)}
            >
              {f.name}
            </button>
          </React.Fragment>
        ))}
        , or let the files arrive on {DAYS[1]?.label ?? "the next day"}, so the check runs after October has closed, and run it again.
      </p>
    </Panel>
  );
}
