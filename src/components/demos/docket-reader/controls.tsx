/* Shared atoms for the docket miniature: table cell classes, the amber that marks a cell to check,
   pills, figures, the tab bars and the line that reports what writeDocket did. The patterns are the
   unit-trust miniature's, copied so each miniature stands alone. */

import * as React from "react";
import { ArrowRight, Check, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Written } from "./logic";

export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
export const REVEAL = "motion-safe:[animation:reveal_0.45s_var(--ease-out-soft)_both]";

export const TH = "px-2 py-1.5 text-left font-mono text-[9px] font-normal uppercase tracking-[0.12em] text-ink-3";
export const THR = cn(TH, "text-right");
export const TD = "px-2 py-1.5 align-top";
export const TDR = cn(TD, "tnum text-right");
export const TABLE = "w-full border-collapse text-xs";
export const TABLE_WRAP = "overflow-x-auto rounded-lg border border-line bg-surface";
export const ROW = "border-t border-line";

export const BTN = "h-8 px-3 text-xs";

/** The series gold, darkened for text so it keeps AA contrast on white. */
export const AMBER_TEXT = "text-[color-mix(in_srgb,var(--color-series-2)_65%,black)]";
/** A cell to check: gold border and wash. */
export const AMBER_FIELD = "border-series-2 bg-series-2/8";

export const inputClass = cn(
  "h-8 w-full min-w-0 rounded-md border border-line-strong bg-surface px-2 font-mono text-xs text-ink tnum",
  "read-only:border-line read-only:bg-sunken read-only:text-ink-2",
  FOCUS_RING
);

export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-2 font-mono text-[10px] uppercase tracking-wider text-ink-3", className)}>{children}</div>
  );
}

export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-line bg-elevated px-4 py-3.5", className)}>{children}</div>;
}

type PillTone = "done" | "amber" | "brand" | "neutral" | "neg";

const PILL: Record<PillTone, string> = {
  done: "bg-pos/10 text-pos",
  amber: cn("bg-series-2/15", AMBER_TEXT),
  brand: "bg-brand-tint text-brand-700",
  neutral: "bg-sunken text-ink-2",
  neg: "bg-neg/10 text-neg",
};

export function Pill({ tone, children, className }: { tone: PillTone; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-medium leading-none",
        PILL[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

/** A labelled figure, mono value. */
export function Figure({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-3">{label}</div>
      <div className="tnum mt-0.5 text-[13px] font-semibold text-ink">{value}</div>
      {hint ? <div className="mt-0.5 text-[11px] leading-snug text-ink-3">{hint}</div> : null}
    </div>
  );
}

/** A measured before and after: "71.7% to 92.3%", with an arrow for the eye and the word for a
    screen reader. */
export function Change({ from, to }: { from: string; to: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {from}
      <ArrowRight className="size-3 text-ink-3" aria-hidden />
      <span className="sr-only">to</span>
      {to}
    </span>
  );
}

export interface TabDef {
  id: string;
  label: React.ReactNode;
}

/** A tab bar; the panel it controls is a TabPanel with the same idBase. Arrow keys move between
    tabs. "underline" is the section switcher; "segmented" the docket switcher. */
export function TabBar({
  tabs,
  value,
  onChange,
  label,
  idBase,
  variant = "underline",
}: {
  tabs: ReadonlyArray<TabDef>;
  value: string;
  onChange: (id: string) => void;
  label: string;
  idBase: string;
  variant?: "underline" | "segmented";
}) {
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    if (next) {
      onChange(next.id);
      refs.current[next.id]?.focus();
    }
  }
  const segmented = variant === "segmented";
  return (
    <div
      role="tablist"
      aria-label={label}
      className={
        segmented
          ? "grid grid-cols-2 gap-1 rounded-xl border border-line bg-sunken p-1 sm:grid-cols-4"
          : "flex flex-wrap gap-x-1 border-b border-line"
      }
    >
      {tabs.map((t, i) => {
        const selected = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`${idBase}-tab-${t.id}`}
            aria-selected={selected}
            aria-controls={`${idBase}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              FOCUS_RING,
              segmented
                ? cn(
                    "min-w-0 rounded-lg px-2.5 py-1.5 text-left transition-colors",
                    selected ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
                  )
                : cn(
                    "-mb-px border-b-2 px-2.5 pb-2 pt-1 text-xs font-medium transition-colors",
                    selected ? "border-brand-600 text-brand-700" : "border-transparent text-ink-3 hover:text-ink-2"
                  )
            )}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** The panel a TabBar controls, labelled by its selected tab. */
export function TabPanel({
  idBase,
  selected,
  children,
  className,
}: {
  idBase: string;
  selected: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="tabpanel" id={`${idBase}-panel`} aria-labelledby={`${idBase}-tab-${selected}`} className={className}>
      {children}
    </div>
  );
}

/** What writeDocket answered, in its own words: green when it wrote, red when it refused. The
    region stays mounted so each new answer is announced. */
export function WriteLine({ result, seq }: { result: Written | undefined; seq: number }) {
  return (
    <div role="status" className="min-h-5">
      {result === undefined ? null : result.written ? (
        <div key={seq} className={cn("flex items-start gap-1.5 font-mono text-[11px] leading-relaxed text-pos", REVEAL)}>
          <Check className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            written: {result.note}
            <span className="text-ink-3"> · the log&rsquo;s own formulas work out the hours and hectares</span>
          </span>
        </div>
      ) : (
        <div key={seq} className={cn("flex items-start gap-1.5 font-mono text-[11px] leading-relaxed text-neg", REVEAL)}>
          <X className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            {result.note}
            <span className="text-ink-3"> · refused, nothing written</span>
          </span>
        </div>
      )}
    </div>
  );
}
