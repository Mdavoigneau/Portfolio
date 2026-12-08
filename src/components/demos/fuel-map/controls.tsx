/* Shared atoms for the fuel-map miniature: focus ring, panels, the worked-sum row, the tabs,
   form fields, and the marks that show a station's network and price third. */

import * as React from "react";
import { cn } from "@/lib/cn";
import type { Network, Tier } from "./logic";

export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
export const BTN = "h-8 px-3 text-xs";

export const TH = "whitespace-nowrap px-2 py-2 text-left font-mono text-[9px] font-normal uppercase tracking-[0.12em] text-ink-3";
export const THR = cn(TH, "text-right");
export const TD = "px-2 py-2 align-top";
export const TDR = cn(TD, "tnum text-right font-mono");
export const TABLE_WRAP = "overflow-x-auto rounded-lg border border-line bg-surface";

/** The series gold, darkened for text so it keeps AA contrast on white. */
export const AMBER_TEXT = "text-[color-mix(in_srgb,var(--color-series-2)_65%,black)]";

export const TIER_WORD: Record<Tier, string> = { cheap: "cheap", mid: "mid", dear: "dear" };
export const TIER_LONG: Record<Tier, string> = {
  cheap: "cheapest third",
  mid: "middle third",
  dear: "dearest third",
};
export const TIER_FILL: Record<Tier, string> = { cheap: "bg-pos", mid: "bg-series-2", dear: "bg-neg" };
export const TIER_BORDER: Record<Tier, string> = { cheap: "border-pos", mid: "border-series-2", dear: "border-neg" };
export const TIER_TEXT: Record<Tier, string> = { cheap: "text-pos", mid: AMBER_TEXT, dear: "text-neg" };

export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-2 font-mono text-[10px] uppercase tracking-wider text-ink-3", className)}>{children}</div>
  );
}

export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-line bg-elevated px-4 py-3.5", className)}>{children}</div>;
}

/** A row of a worked sum: the operator, the label, the figure. */
export function CalcRow({
  op,
  label,
  value,
  strong = false,
  muted = false,
}: {
  op?: string;
  label: React.ReactNode;
  value: React.ReactNode;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline gap-2 py-1 text-xs",
        strong ? "border-t border-line-strong pt-1.5 font-semibold text-ink" : muted ? "text-ink-3" : "text-ink-2"
      )}
    >
      <span className="w-4 shrink-0 text-center font-mono text-ink-3">{op ?? ""}</span>
      <span className="min-w-0 flex-1">{label}</span>
      <span className="tnum shrink-0 text-right font-mono">{value}</span>
    </div>
  );
}

export interface TabDef<T extends string> {
  id: T;
  label: string;
  icon: React.ReactNode;
}

/** The miniature's tabs. Arrow keys move along them, as a tablist should. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  idPrefix,
  label,
}: {
  tabs: ReadonlyArray<TabDef<T>>;
  value: T;
  onChange: (id: T) => void;
  idPrefix: string;
  label: string;
}) {
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : step ? (i + step + tabs.length) % tabs.length : -1;
    const tab = tabs[to];
    if (!tab) return;
    e.preventDefault();
    onChange(tab.id);
    refs.current[to]?.focus();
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
            id={`${idPrefix}-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-1.5 py-1.5 text-[12px] font-medium leading-tight transition-colors @md:px-2 @md:text-[13px] [&_svg]:size-3.5 [&_svg]:shrink-0",
              FOCUS_RING,
              selected ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
            )}
          >
            <span aria-hidden className={cn("hidden @md:inline", selected ? "text-brand-700" : "text-ink-3")}>
              {t.icon}
            </span>
            <span className="text-balance text-center @md:truncate">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export const selectClass = cn(
  "h-8 w-full min-w-0 rounded-md border border-line-strong bg-surface px-2 text-xs text-ink",
  FOCUS_RING
);

/** A labelled native select. */
export function SelectField({
  id,
  label,
  value,
  onChange,
  children,
  className,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-ink-3">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
        {children}
      </select>
    </div>
  );
}

/** A labelled range input that shows its value, and says it in words to a screen reader. */
export function Slider({
  id,
  label,
  value,
  min,
  max,
  step,
  shown,
  spoken,
  onChange,
  note,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: string;
  spoken: string;
  onChange: (value: number) => void;
  note?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-ink">
          {label}
        </label>
        <span className="tnum font-mono text-xs text-ink">{shown}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={spoken}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn("mt-1 w-full accent-brand", FOCUS_RING)}
      />
      {note ? <div className="font-mono text-[10px] text-ink-3">{note}</div> : null}
    </div>
  );
}

/** The pin's shape for each network, so the network never rests on colour alone. */
export const NETWORK_SHAPE: Record<Network, string> = {
  A: "rounded-full",
  B: "rounded-[2px]",
  card: "rotate-45 scale-[0.85] rounded-[1px]",
};

/** A small mark in a network's shape, in the given fill. */
export function ShapeMark({ network, fill, className }: { network: Network; fill: string; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0", NETWORK_SHAPE[network], fill, className)} />;
}

const NETWORK_BADGE: Record<Network, string> = {
  A: "bg-sunken text-ink-2",
  B: "border border-line-strong text-ink-2",
  card: "bg-brand-tint text-brand-700",
};

/** The station's network, as the list and the sum show it. */
export function NetworkBadge({ network, label }: { network: Network; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none",
        NETWORK_BADGE[network]
      )}
    >
      <ShapeMark network={network} fill="bg-current" className="size-1.5 opacity-70" />
      {label}
    </span>
  );
}

/** A price's third: a swatch and the word, so it never rests on colour alone. */
export function TierMark({ tier, long = false }: { tier: Tier; long?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1 font-mono text-[10px]", TIER_TEXT[tier])}>
      <span aria-hidden className={cn("inline-block size-1.5 rounded-full", TIER_FILL[tier])} />
      {long ? TIER_LONG[tier] : TIER_WORD[tier]}
    </span>
  );
}
