/* Shared atoms for the register miniature: classes, the mono result line every
   action renders, pills, a tab strip, a fold, and the stage marks the register
   and the page share. */

import * as React from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Outcome, Status } from "./logic";
import { stageLabel, type RegisterRow } from "./register";

export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
export const REVEAL = "motion-safe:[animation:reveal_0.45s_var(--ease-out-soft)_both]";

export const TH = "px-2.5 py-2 text-left font-mono text-[9px] font-normal uppercase tracking-[0.12em] text-ink-3";
export const TD = "px-2.5 py-2 align-top";
export const TABLE = "w-full border-collapse text-xs";
export const TABLE_WRAP = "overflow-x-auto rounded-lg border border-line bg-surface";
export const ROW = "border-t border-line";

export const BTN = "h-8 px-3 text-xs";
export const SMALL_BTN = "h-7 px-2.5 text-[11px]";

/** The series gold, darkened for text so it keeps AA contrast on white. */
export const AMBER_TEXT = "text-[color-mix(in_srgb,var(--color-series-2)_65%,black)]";

export const FIELD = cn(
  "w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-xs leading-relaxed text-ink placeholder:text-ink-3",
  FOCUS_RING,
);

export const LINK = cn("rounded-sm text-brand-700 underline decoration-brand-line underline-offset-2 hover:decoration-brand-700", FOCUS_RING);

export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mb-2 font-mono text-[10px] uppercase tracking-wider text-ink-3", className)}>{children}</div>;
}

/** A heading for a section of the page, with a short aside on the right. */
export function SectionHead({ title, aside, id }: { title: string; aside?: string | undefined; id?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-line pb-1.5">
      <h3 id={id} className="text-[13px] font-semibold text-ink">
        {title}
      </h3>
      {aside ? <span className="text-[11px] text-ink-3">{aside}</span> : null}
    </div>
  );
}

/**
 * The one line every action renders: green when it went through, red with the
 * rule's own words when it was refused. `refusalsOnly` is for a form that
 * leaves the page once it has done its job: its success is said elsewhere.
 */
export function ResultLine({ outcome, className, refusalsOnly = false }: { outcome: Outcome | undefined; className?: string; refusalsOnly?: boolean }) {
  if (outcome === undefined || (refusalsOnly && outcome.ok)) return null;
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-1.5 font-mono text-[11px] leading-relaxed",
        outcome.ok ? "text-pos" : "text-neg",
        REVEAL,
        className,
      )}
    >
      {outcome.ok ? <Check className="mt-0.5 size-3.5 shrink-0" aria-hidden /> : <X className="mt-0.5 size-3.5 shrink-0" aria-hidden />}
      <span>
        {outcome.message}
        {outcome.ok ? null : <span className="text-ink-3"> · refused, nothing written</span>}
      </span>
    </div>
  );
}

export type PillTone = "neutral" | "pos" | "neg" | "warn" | "brand" | "outline";

const PILL: Record<PillTone, string> = {
  neutral: "bg-sunken text-ink-2",
  pos: "bg-pos/10 text-pos",
  neg: "bg-neg/10 text-neg",
  warn: cn("bg-series-2/15", AMBER_TEXT),
  brand: "bg-brand-tint text-brand-700",
  outline: "border border-line-strong text-ink-2",
};

export function Pill({ tone = "neutral", children, className }: { tone?: PillTone; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-medium leading-tight",
        PILL[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const STATUS_TONE: Record<Status, PillTone> = {
  draft: "neutral",
  in_review: "warn",
  changes_requested: "neg",
  released: "pos",
  withdrawn: "outline",
};

/** The stage in words, toned by where it is (components/ui.tsx, StagePill). */
export function StagePill({ row }: { row: RegisterRow }) {
  return <Pill tone={STATUS_TONE[row.status]}>{stageLabel(row)}</Pill>;
}

/**
 * One bar per reviewing team and a last one for release: filled when done,
 * outlined where it is now, red where it was sent back (StageBars). The words
 * beside it say the same, so the bars are hidden from screen readers.
 */
export function StageBars({ row }: { row: RegisterRow }) {
  const current = row.status === "in_review" ? row.stages.find((s) => s.status === "pending") : undefined;
  return (
    <span className="inline-flex gap-[3px] align-middle" aria-hidden>
      {row.stages.map((stage) => (
        <i
          key={stage.position}
          className={cn(
            "h-1.5 w-4 rounded-[1px]",
            stage.status === "approved" && "bg-pos",
            stage.status === "changes_requested" && "bg-neg",
            stage.status === "pending" && stage === current && "shadow-[inset_0_0_0_1.5px_var(--color-brand)]",
            stage.status === "pending" && stage !== current && "bg-line-strong",
          )}
        />
      ))}
      <i className={cn("h-1.5 w-4 rounded-[1px]", row.status === "released" ? "bg-pos" : "bg-line-strong")} />
    </span>
  );
}

export interface TabDef<T extends string> {
  id: T;
  label: React.ReactNode;
  /** For the tab's accessible name when the label is not plain text. */
  name?: string;
}

/**
 * A row of tabs: real buttons with role="tab", and the arrow keys move along
 * the row as well as Tab and Enter.
 */
export function TabStrip<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
  className,
}: {
  tabs: ReadonlyArray<TabDef<T>>;
  value: T;
  onChange: (id: T) => void;
  label: string;
  idPrefix: string;
  className?: string;
}) {
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const move = (from: number, by: number) => {
    const next = (from + by + tabs.length) % tabs.length;
    const tab = tabs[next];
    if (!tab) return;
    onChange(tab.id);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={cn("flex flex-wrap gap-1 rounded-xl border border-line bg-sunken p-1", className)}>
      {tabs.map((tab, index) => {
        const selected = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.id}`}
            aria-selected={selected}
            // Only the selected tab's panel is drawn, so only that tab points at one.
            aria-controls={selected ? `${idPrefix}-panel-${tab.id}` : undefined}
            aria-label={tab.name}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") move(index, 1);
              else if (event.key === "ArrowLeft") move(index, -1);
              else return;
              event.preventDefault();
            }}
            className={cn(
              "flex min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium transition-colors",
              FOCUS_RING,
              selected ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/** Something kept out of the way until it is asked for: one line that says what is inside (components/ui.tsx, Fold). */
export function Fold({
  summary,
  open,
  className,
  children,
}: {
  summary: React.ReactNode;
  open?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <details open={open} className={cn("group/fold", className)}>
      <summary
        className={cn(
          "flex cursor-pointer list-none items-baseline justify-between gap-3 rounded-sm text-[13px] font-medium text-ink [&::-webkit-details-marker]:hidden",
          FOCUS_RING,
        )}
      >
        <span>{summary}</span>
        <span className="shrink-0 text-[11px] font-normal text-ink-3 underline">
          <span className="group-open/fold:hidden">Show</span>
          <span className="hidden group-open/fold:inline">Hide</span>
        </span>
      </summary>
      {children}
    </details>
  );
}
