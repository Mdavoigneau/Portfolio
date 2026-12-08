/* Shared atoms for the CSV Converter miniature: focus ring, table cell
   classes, pills, panels and the tab strip, so every part reads the same way
   as the rest of the site. */

import * as React from "react";
import { cn } from "@/lib/cn";

export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
export const REVEAL = "motion-safe:[animation:reveal_0.45s_var(--ease-out-soft)_both]";

export const TH = "px-2.5 py-2 text-left font-mono text-[9px] font-normal uppercase tracking-[0.12em] text-ink-3";
export const THR = cn(TH, "text-right");
export const TD = "px-2.5 py-1.5 align-top";
export const TDR = cn(TD, "tnum text-right");
export const TABLE = "w-full border-collapse text-xs";
export const TABLE_WRAP = "overflow-x-auto rounded-lg border border-line bg-surface";
export const ROW = "border-t border-line";

export const BTN = "h-8 px-3 text-xs";

/** The series gold, darkened for text so it keeps AA contrast on white. */
export const AMBER_TEXT = "text-[color-mix(in_srgb,var(--color-series-2)_65%,black)]";
export const AMBER_BG = "bg-series-2/12";
/** the same gold for SVG text */
export const AMBER_FILL = "fill-[color-mix(in_srgb,var(--color-series-2)_65%,black)]";

export function SectionLabel({ children, className, id }: { children: React.ReactNode; className?: string; id?: string }) {
  return (
    <div id={id} className={cn("mb-2 font-mono text-[10px] uppercase tracking-wider text-ink-3", className)}>
      {children}
    </div>
  );
}

export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-line bg-elevated px-3.5 py-3", className)}>{children}</div>;
}

export type PillTone = "neutral" | "pos" | "neg" | "amber" | "brand" | "outline";

const PILL: Record<PillTone, string> = {
  neutral: "bg-sunken text-ink-2",
  pos: "bg-pos/10 text-pos",
  neg: "bg-neg/10 text-neg",
  amber: cn(AMBER_BG, AMBER_TEXT),
  brand: "bg-brand-tint text-brand-700",
  outline: "border border-line-strong text-ink-2",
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

export interface TabDef {
  id: string;
  label: string;
  count?: number | null;
}

/** The output tabs: a tablist whose panels are rendered by the caller with
    the matching ids. Arrow keys move between tabs, as a tablist should. */
export function TabStrip({
  tabs,
  value,
  onChange,
  idBase,
  label,
}: {
  tabs: ReadonlyArray<TabDef>;
  value: string;
  onChange: (id: string) => void;
  idBase: string;
  label: string;
}) {
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    if (!next) return;
    onChange(next.id);
    refs.current[next.id]?.focus();
  }
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line">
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
            aria-controls={`${idBase}-panel-${t.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 pb-2 pt-1 text-xs font-medium transition-colors",
              FOCUS_RING,
              selected ? "border-brand-600 text-brand-700" : "border-transparent text-ink-3 hover:text-ink-2"
            )}
          >
            {t.label}
            {t.count !== undefined && t.count !== null ? (
              <span className="tnum rounded-full bg-sunken px-1.5 py-px font-mono text-[10px] text-ink-2">{t.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  idBase,
  id,
  children,
}: {
  idBase: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <div role="tabpanel" id={`${idBase}-panel-${id}`} aria-labelledby={`${idBase}-tab-${id}`} tabIndex={0} className={cn("pt-3", FOCUS_RING)}>
      {children}
    </div>
  );
}

/** Empty state for a tab with nothing to show yet. */
export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-line-strong px-3 py-6 text-center text-xs text-ink-3">{children}</p>
  );
}
