/* The persistent "Ask in plain English" panel below the tabs. Four scripted chips, each
   staged the way production surfaces a model turn: the typed tool call, the validator's
   verdict, then the outcome. Mutations go through the exact same send() as the forms,
   so a chip's booking shows up on the Resources tab and Mei's afternoon on Team day. */

import * as React from "react";
import { CornerDownRight, RotateCcw } from "lucide-react";
import { cn } from "@/lib/cn";
import { TODAY, type PlanningDay, type PlannerState } from "./data";
import { registerMiniature, type CallResult } from "@/lib/miniature-bridge";
import type { ToolCall } from "@/lib/agent-contract";
import { describeOutcome, formatCall, parseCall, validate, type Action, type Outcome, type Validation } from "./logic";
import { FOCUS_RING, REVEAL, ValidationLine } from "./controls";

interface Preset {
  id: string;
  label: string;
  /** Builds the action; the who-is-in chip reads whichever day is selected. */
  build: (selectedDateIso: string) => Action;
}

const PRESETS: readonly Preset[] = [
  {
    id: "book-ok",
    label: "Book Boardroom A from 14:00 to 15:00",
    build: () => ({
      type: "book_resource",
      args: { resource: "boardroom-a", date: TODAY.iso, from: "14:00", to: "15:00", bookedBy: "you" },
    }),
  },
  {
    id: "wfh",
    label: "Set Mei to work from home this afternoon",
    build: () => ({
      type: "set_day_status",
      args: { member: "mei", date: TODAY.iso, location: "home", from: "13:00", note: "Set via plain-English tool call" },
    }),
  },
  {
    id: "who",
    label: "Who is in the office right now?",
    build: (selectedDateIso) => ({ type: "get_team_at", args: { date: selectedDateIso, at: "11:20" } }),
  },
  {
    id: "book-bad",
    label: "Book Boardroom A from 14:30 to 14:00",
    build: () => ({
      type: "book_resource",
      args: { resource: "boardroom-a", date: TODAY.iso, from: "14:30", to: "14:00", bookedBy: "you" },
    }),
  },
];

interface RunState {
  presetId: string;
  action: Action;
  stage: 1 | 2 | 3;
  validation: Validation;
  outcome: Outcome | null;
}

const OUTCOME_TONE: Record<Outcome["tone"], string> = { pos: "text-pos", neg: "text-neg", info: "text-ink-2" };

interface AskPanelProps {
  state: PlannerState;
  day: PlanningDay;
  send: (action: Action) => Validation;
  onReset: () => void;
  /** called when a validated action has been applied, so the planner can show the tab it landed on */
  onLanded?: (action: Action) => void;
}

interface Settled {
  validation: Validation;
  outcome: Outcome | null;
}

export default function AskPanel({ state, day, send, onReset, onLanded }: AskPanelProps) {
  const [run, setRun] = React.useState<RunState | null>(null);

  const timersRef = React.useRef<number[]>([]);
  const settleRef = React.useRef<((s: Settled) => void) | null>(null);
  const clearTimers = React.useCallback(() => {
    for (const t of timersRef.current) window.clearTimeout(t);
    timersRef.current = [];
    // a run that is cut short still answers whoever is waiting on it: nothing was applied
    settleRef.current?.({ validation: { ok: false, path: "run", message: "interrupted by another call" }, outcome: null });
    settleRef.current = null;
  }, []);
  React.useEffect(() => clearTimers, [clearTimers]);

  /** The one run path. A chip and the rail's agent both come through here: show the typed
      call, show the validator's verdict, and only then let a valid action touch state. */
  function runAction(id: string, action: Action): Promise<Settled> {
    clearTimers();
    const validation = validate(action, state);
    const outcome = validation.ok ? describeOutcome(action, state) : null;

    setRun({ presetId: id, action, stage: 1, validation, outcome: null });
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return new Promise<Settled>((resolve) => {
      settleRef.current = resolve;
      timersRef.current.push(
        window.setTimeout(() => setRun((r) => (r && r.presetId === id ? { ...r, stage: 2 } : r)), reduce ? 0 : 450),
        window.setTimeout(() => {
          if (validation.ok) {
            send(action);
            onLanded?.(action);
          }
          setRun((r) => (r && r.presetId === id ? { ...r, stage: 3, outcome } : r));
          settleRef.current = null;
          resolve({ validation, outcome });
        }, reduce ? 0 : 950)
      );
    });
  }

  function runPreset(p: Preset) {
    void runAction(p.id, p.build(day.iso));
  }

  /** A call from the ask rail: untrusted strings in, the same staged run, a plain report back. */
  async function runCall(call: ToolCall): Promise<CallResult> {
    const parsed = parseCall(call.tool, call.args);
    if (!parsed.ok) {
      return { call: `{ tool: "${call.tool}" }`, ok: false, check: `${parsed.path}: ${parsed.message}`, result: null };
    }
    const { validation, outcome } = await runAction("agent", parsed.action);
    return {
      call: formatCall(parsed.action),
      ok: validation.ok,
      check: validation.ok ? "schema ok" : `${validation.path}: ${validation.message}`,
      result: outcome?.text ?? null,
    };
  }
  const runCallRef = React.useRef(runCall);
  runCallRef.current = runCall;
  React.useEffect(() => registerMiniature("team-planner", (call) => runCallRef.current(call)), []);

  return (
    <section className="rounded-lg border border-line bg-elevated px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="eyebrow">Ask in plain English</div>
        <button
          type="button"
          onClick={onReset}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-ink-3 transition-colors hover:bg-sunken hover:text-ink-2",
            FOCUS_RING
          )}
        >
          <RotateCcw className="size-3" aria-hidden /> reset
        </button>
      </div>
      <p className="mb-2.5 mt-1 text-xs text-ink-3">
        four canned prompts, or a request typed on the page's rail; each becomes a typed tool call, validated before any state changes
      </p>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => runPreset(p)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-left text-xs leading-snug transition-colors",
              run?.presetId === p.id
                ? "border-brand-line bg-brand-tint text-brand-700"
                : "border-line-strong bg-surface text-ink-2 hover:border-brand-line hover:bg-brand-tint/40",
              FOCUS_RING
            )}
          >
            &ldquo;{p.label}&rdquo;
          </button>
        ))}
      </div>

      {run && (
        <div className="mt-3 space-y-2" aria-live="polite">
          <pre
            className={cn(
              "overflow-x-auto rounded-lg border border-line bg-sunken/60 px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-2",
              REVEAL
            )}
          >
            {formatCall(run.action)}
          </pre>
          {run.stage >= 2 && <ValidationLine result={run.validation} />}
          {run.stage >= 3 && run.outcome && (
            <div className={cn("flex items-start gap-1.5 text-xs tnum", OUTCOME_TONE[run.outcome.tone], REVEAL)}>
              <CornerDownRight className="mt-0.5 size-3.5 shrink-0 text-ink-3" aria-hidden />
              <span>{run.outcome.text}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
