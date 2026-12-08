/* Shared atoms for the invoice-filer miniature, after the unit-trust pattern: table cell
   classes, panels, pills, the figure strip and the tabs. */

import * as React from "react";
import { cn } from "@/lib/cn";

export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
export const REVEAL = "motion-safe:[animation:reveal_0.45s_var(--ease-out-soft)_both]";

export const TH = "px-2.5 py-2 text-left font-mono text-[9px] font-normal uppercase tracking-[0.12em] text-ink-3";
export const THR = cn(TH, "text-right");
export const TD = "px-2.5 py-2 align-top";
export const TDR = cn(TD, "tnum text-right");
export const TABLE = "w-full border-collapse text-xs";
export const TABLE_WRAP = "overflow-x-auto rounded-lg border border-line bg-surface";
export const ROW = "border-t border-line";

export const BTN = "h-8 px-3 text-xs";

/** The series gold, darkened for text so it keeps AA contrast on white. */
export const AMBER_TEXT = "text-[color-mix(in_srgb,var(--color-series-2)_65%,black)]";

export const fieldClass = cn(
  "h-8 rounded-md border border-line-strong bg-surface px-2 font-mono text-xs text-ink tnum",
  "aria-[invalid=true]:border-neg",
  FOCUS_RING
);

export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-3", className)}>{children}</div>
  );
}

export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-line bg-elevated px-4 py-3.5", className)}>{children}</div>;
}

export type PillTone = "done" | "wait" | "copy" | "aside" | "brand";

const PILL: Record<PillTone, string> = {
  done: "bg-pos/10 text-pos",
  wait: cn("bg-series-2/12", AMBER_TEXT),
  copy: "bg-sunken text-ink-2",
  aside: "border border-line-strong text-ink-2",
  brand: "bg-brand-tint text-brand-700",
};

export function Pill({ tone, children }: { tone: PillTone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-medium leading-none",
        PILL[tone]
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
      <div className="tnum mt-0.5 truncate text-[13px] font-semibold text-ink">{value}</div>
      {hint ? <div className="mt-0.5 text-[11px] leading-snug text-ink-3">{hint}</div> : null}
    </div>
  );
}

export interface TabDef {
  id: string;
  label: string;
  count?: number | undefined;
}

/** Tabs as the ARIA pattern has them: arrow keys, Home and End move between them. */
export function Tabs({
  tabs,
  value,
  onChange,
  label,
  idBase,
}: {
  tabs: ReadonlyArray<TabDef>;
  value: string;
  onChange: (id: string) => void;
  label: string;
  idBase: string;
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const last = tabs.length - 1;
    const next =
      e.key === "ArrowRight" ? (i === last ? 0 : i + 1)
      : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : -1;
    const tab = tabs[next];
    if (!tab) return;
    e.preventDefault();
    onChange(tab.id);
    refs.current[next]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-sunken p-1">
      {tabs.map((t, i) => {
        const selected = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={tabId(idBase, t.id)}
            aria-controls={panelId(idBase, t.id)}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-medium transition-colors",
              FOCUS_RING,
              selected ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
            )}
          >
            <span className="truncate">{t.label}</span>
            {t.count !== undefined ? (
              <span className={cn("tnum font-mono text-[10px]", selected ? "text-brand-700" : "text-ink-3")}>{t.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export const tabId = (base: string, id: string) => `${base}-tab-${id}`;
export const panelId = (base: string, id: string) => `${base}-panel-${id}`;
