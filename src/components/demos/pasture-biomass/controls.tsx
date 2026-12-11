/* Shared atoms for the pasture miniature: class colours, table cells, pills,
   the signal bars, labelled figures, worked-calculation rows and the tabs. */

import * as React from "react";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Signal, Trend } from "./logic";

export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
export const REVEAL = "motion-safe:[animation:reveal_0.45s_var(--ease-out-soft)_both]";

export const TH = "px-2.5 py-2 text-left font-mono text-[9px] font-normal uppercase tracking-[0.12em] text-ink-3";
export const THR = cn(TH, "text-right");
export const TD = "px-2.5 py-1.5 align-middle";
export const TDR = cn(TD, "tnum text-right font-mono");
export const TABLE = "w-full border-collapse text-xs";
export const TABLE_WRAP = "overflow-x-auto rounded-lg border border-line bg-surface";
export const ROW = "border-t border-line";

export const BTN = "h-8 px-3 text-xs";

/** The series gold, darkened for text so it keeps AA contrast on a light ground. */
export const AMBER_TEXT = "text-[color-mix(in_srgb,var(--color-series-2)_62%,var(--color-ink))]";
export const AMBER_BG = "bg-[color-mix(in_srgb,var(--color-series-2)_10%,var(--color-surface))]";
export const AMBER_BORDER = "border-[color-mix(in_srgb,var(--color-series-2)_40%,var(--color-surface))]";

export const fieldClass = cn(
  "h-8 w-full rounded-md border border-line-strong bg-surface px-2 font-mono text-xs text-ink tnum",
  FOCUS_RING
);

/* ── The twelve map classes ──────────────────────────────────────────────── */

const mix = (a: string, share: number, b: string): string =>
  `color-mix(in srgb, var(--color-${a}) ${share}%, var(--color-${b}))`;

/** One colour per class of TSDM_CLASSES, bare brick through gold and pale
    green to deep evergreen, built from the site's palette. */
export const CLASS_FILLS: readonly string[] = [
  "var(--color-neg)",
  mix("neg", 55, "series-2"),
  "var(--color-series-2)",
  mix("series-2", 50, "surface"),
  mix("series-2", 22, "mint"),
  mix("pos", 28, "mint"),
  mix("pos", 52, "mint"),
  mix("pos", 78, "mint"),
  "var(--color-pos)",
  "var(--color-brand-700)",
  "var(--color-brand-deep)",
  mix("brand-deep", 45, "ink"),
];

export const NO_ESTIMATE_FILL = "var(--color-sunken)";

export function classFill(classIndex: number | null): string {
  return classIndex === null ? NO_ESTIMATE_FILL : (CLASS_FILLS[classIndex] ?? NO_ESTIMATE_FILL);
}

/* ── Small pieces ────────────────────────────────────────────────────────── */

export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-3", className)}>{children}</div>
  );
}

/** A labelled figure, mono value. */
export function Figure({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-3">{label}</div>
      <div className="tnum mt-0.5 text-[15px] font-semibold text-ink">{value}</div>
      {hint ? <div className="mt-0.5 text-[11px] leading-snug text-ink-3">{hint}</div> : null}
    </div>
  );
}

/** A row of a worked calculation: the operator, the label, the figure. */
export function CalcRow({
  op,
  label,
  value,
  strong = false,
}: {
  op?: string;
  label: React.ReactNode;
  value: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline gap-2 py-[3px] text-xs",
        strong ? "border-t border-line-strong pt-1 font-semibold text-ink" : "text-ink-2"
      )}
    >
      <span className="w-3.5 shrink-0 text-center font-mono text-ink-3">{op ?? ""}</span>
      <span className="min-w-0 flex-1">{label}</span>
      <span className="tnum shrink-0 text-right font-mono">{value}</span>
    </div>
  );
}

/* ── Signal and trend ────────────────────────────────────────────────────── */

export const SIGNAL_LEVEL: Record<Signal, number> = { good: 3, low: 2, poor: 1, none: 0 };
export const SIGNAL_WORD: Record<Signal, string> = { good: "Good", low: "Low", poor: "Poor", none: "None" };

const SIGNAL_TONE: Record<Signal, string> = {
  good: "bg-pos/10 text-pos",
  low: cn(AMBER_BG, AMBER_TEXT),
  poor: "bg-neg/10 text-neg",
  none: "bg-sunken text-ink-2",
};

/** Three bars, filled to the signal's level, like a phone's reception. */
export function SignalBars({ signal, className }: { signal: Signal; className?: string }) {
  const level = SIGNAL_LEVEL[signal];
  return (
    <svg viewBox="0 0 12 10" className={cn("h-2.5 w-3 shrink-0", className)} aria-hidden>
      {[0, 1, 2].map((i) => {
        const h = (i + 1) * 3.1;
        return (
          <rect
            key={i}
            x={i * 4 + 0.6}
            y={9.6 - h}
            width={2.8}
            height={h}
            rx={0.6}
            fill={i < level ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={0.8}
            opacity={i < level ? 1 : 0.4}
          />
        );
      })}
    </svg>
  );
}

export function SignalPill({ signal, children }: { signal: Signal; children?: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium leading-none",
        SIGNAL_TONE[signal]
      )}
    >
      <SignalBars signal={signal} />
      {children ?? SIGNAL_WORD[signal]}
    </span>
  );
}

const TREND_ICON: Record<Trend, typeof TrendingUp> = {
  Increasing: TrendingUp,
  Steady: Minus,
  Decreasing: TrendingDown,
};

export function TrendWord({ trend, className }: { trend: Trend | null; className?: string }) {
  if (trend === null) return <span className={cn("text-ink-3", className)}>No trend</span>;
  const Icon = TREND_ICON[trend];
  const tone = trend === "Increasing" ? "text-pos" : trend === "Decreasing" ? "text-neg" : "text-ink-2";
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", tone, className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {trend}
    </span>
  );
}

/* ── Tabs ────────────────────────────────────────────────────────────────── */

export interface TabDef<T extends string> {
  id: T;
  label: string;
}

/** A tab list with arrow keys between tabs, the selected one in the tab order. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idBase,
}: {
  tabs: readonly TabDef<T>[];
  value: T;
  onChange: (id: T) => void;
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
      : null;
    const tab = next === null ? undefined : tabs[next];
    if (next === null || tab === undefined) return;
    e.preventDefault();
    onChange(tab.id);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className="grid gap-1 rounded-xl border border-line bg-sunken p-1"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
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
            id={`${idBase}-tab-${t.id}`}
            aria-selected={selected}
            aria-controls={`${idBase}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "rounded-lg px-1.5 py-1.5 text-xs font-medium leading-tight motion-safe:transition-colors @sm:px-2 @sm:text-[13px]",
              FOCUS_RING,
              selected ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
            )}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/* ── Layout ──────────────────────────────────────────────────────────────── */

/** The rendered width of an element, kept current as it resizes. */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = React.useRef<T>(null);
  const [width, setWidth] = React.useState(0);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
