/* Shared atoms for the news digest miniature: table classes, panels, pills,
   figures, a switch, a slider, a segmented choice, a "show more" toggle, a
   keyboard-driven tab list and the day-change cell. The look follows the
   other miniatures. */

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { num, type ChangeCell } from "./logic";

export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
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

/** Small explanatory copy under a panel's heading. */
export const NOTE = "text-[12px] leading-relaxed text-ink-2";

/** Thousands separators, as the email and the figures print counts. */
export const count = (n: number): string => num(n, 0);

export const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;

export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mb-2 font-mono text-[10px] uppercase tracking-wider text-ink-3", className)}>{children}</div>;
}

export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-line bg-elevated px-4 py-3.5", className)}>{children}</div>;
}

export type PillTone = "draft" | "done" | "pending" | "blocked" | "brand" | "amber";

const PILL: Record<PillTone, string> = {
  draft: "bg-sunken text-ink-2",
  done: "bg-pos/10 text-pos",
  pending: "border border-line-strong text-ink-2",
  blocked: "bg-neg/10 text-neg",
  brand: "bg-brand-tint text-brand-700",
  amber: cn("bg-series-2/15", AMBER_TEXT),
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
      <div className="tnum mt-0.5 truncate text-[13px] font-semibold text-ink">{value}</div>
      {hint ? <div className="mt-0.5 text-[11px] leading-snug text-ink-3">{hint}</div> : null}
    </div>
  );
}

/** An on/off control. The state is said in words beside the track, not by colour alone. */
export function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
}) {
  const hintId = React.useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={hint ? hintId : undefined}
      onClick={() => onChange(!checked)}
      className={cn("flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-sunken", FOCUS_RING)}
    >
      <span
        aria-hidden
        className={cn(
          "relative mt-0.5 inline-flex h-4 w-7 shrink-0 rounded-full border motion-safe:transition-colors",
          checked ? "border-brand bg-brand" : "border-line-strong bg-sunken"
        )}
      >
        <span
          className={cn(
            "absolute top-[1px] size-3 rounded-full bg-surface shadow-card motion-safe:transition-transform",
            checked ? "translate-x-[13px]" : "translate-x-[1px]"
          )}
        />
      </span>
      <span className="min-w-0">
        <span className="flex items-baseline gap-1.5 text-xs font-medium text-ink">
          {label}
          <span aria-hidden className={cn("font-mono text-[10px] font-normal", checked ? "text-brand-700" : "text-ink-3")}>
            {checked ? "on" : "off"}
          </span>
        </span>
        {hint ? (
          <span id={hintId} className="mt-0.5 block text-[11px] leading-snug text-ink-3">
            {hint}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** A labelled range input with its value shown beside the label. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (next: number) => void;
  hint?: React.ReactNode;
}) {
  const id = React.useId();
  const hintId = React.useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-ink">
          {label}
        </label>
        <span aria-hidden className="tnum font-mono text-xs text-ink">
          {display}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={display}
        aria-describedby={hint ? hintId : undefined}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn("mt-1.5 w-full cursor-pointer accent-brand", FOCUS_RING)}
      />
      {hint ? (
        <div id={hintId} className="mt-1 text-[11px] leading-snug text-ink-3">
          {hint}
        </div>
      ) : null}
    </div>
  );
}

/** A small one-of-several choice: toggle buttons that say which one is pressed. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly { readonly id: T; readonly label: React.ReactNode }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex flex-wrap gap-0.5 rounded-lg border border-line bg-sunken p-0.5", className)}>
      {options.map((o) => {
        const pressed = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(o.id)}
            className={cn(
              "rounded-md px-2.5 py-1 text-[11.5px] font-medium motion-safe:transition-colors",
              FOCUS_RING,
              pressed ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** A disclosure toggle for a long list. */
export function MoreButton({
  open,
  onToggle,
  controls,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  controls: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className={cn("inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-[11.5px] font-medium text-brand-700 hover:underline", FOCUS_RING)}
    >
      <ChevronDown aria-hidden className={cn("size-3.5 motion-safe:transition-transform", open && "rotate-180")} />
      {children}
    </button>
  );
}

/** A model answer or a log, as the program sees it: monospace, scrolling sideways if it must. */
export function CodeBlock({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-sunken px-3 py-2.5">
      <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.12em] text-ink-3">{label}</div>
      <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-ink-2">{children}</pre>
    </div>
  );
}

/** template.py's day-change cell: an arrow and the move, or UNCH. The direction is also said in words. */
export function Change({ cell, className }: { cell: ChangeCell; className?: string }) {
  if (cell.kind === "none") return <span className={cn("text-ink-3", className)}>n/a</span>;
  if (cell.kind === "unch") return <span className={cn("font-mono text-[10px] tracking-wider text-ink-3", className)}>UNCH</span>;
  const up = cell.kind === "up";
  return (
    <span className={cn("tnum inline-flex items-baseline gap-1 whitespace-nowrap font-semibold", up ? "text-pos" : "text-neg", className)}>
      <span aria-hidden className="text-[8px]">
        {up ? "▲" : "▼"}
      </span>
      <span className="sr-only">{up ? "up" : "down"}</span>
      {cell.shown}
    </span>
  );
}

export interface TabDef {
  readonly id: string;
  readonly content: React.ReactNode;
}

/**
 * A tab list with roving focus: Tab enters at the selected tab, the arrow
 * keys move between tabs and select them, Home and End jump to the ends.
 * Every tab controls the one panel, whose content follows the selection.
 */
export function TabList({
  label,
  tabs,
  value,
  onChange,
  panelId,
  className,
  tabClassName,
}: {
  label: string;
  tabs: readonly TabDef[];
  value: string;
  onChange: (id: string) => void;
  panelId: string;
  className?: string;
  tabClassName: (selected: boolean) => string;
}) {
  const refs = React.useRef(new Map<string, HTMLButtonElement>());

  function onKeyDown(e: React.KeyboardEvent, index: number) {
    const last = tabs.length - 1;
    const next =
      e.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : e.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    const tab = next === null ? undefined : tabs[next];
    if (!tab) return;
    e.preventDefault();
    onChange(tab.id);
    refs.current.get(tab.id)?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className={className}>
      {tabs.map((t, i) => {
        const selected = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              if (el) refs.current.set(t.id, el);
              else refs.current.delete(t.id);
            }}
            id={`${panelId}-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(tabClassName(selected), FOCUS_RING)}
          >
            {t.content}
          </button>
        );
      })}
    </div>
  );
}
