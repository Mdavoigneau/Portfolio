/* Shared atoms for the Invoice Payments miniature: table classes, pills, the figure, the tabs, the
   result line every action renders, and the small cells the tables share. */

import * as React from "react";
import { AlertTriangle, ArrowRight, Check, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { TAB_LABEL, longDate, writtenKeys, type Outcome, type TabId } from "./logic";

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
export const INPUT = cn(
  "h-8 min-w-0 rounded-md border border-line-strong bg-surface px-2 text-xs text-ink placeholder:text-ink-3",
  FOCUS_RING
);
export const CHECK = cn("size-3.5 cursor-pointer accent-brand-600", FOCUS_RING);

/** The series gold, darkened for text so it keeps AA contrast on white. */
export const AMBER_TEXT = "text-[color-mix(in_srgb,var(--color-series-2)_65%,black)]";

export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-3", className)}>{children}</div>
  );
}

export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-line bg-elevated px-3.5 py-3", className)}>{children}</div>;
}

type PillTone = "neutral" | "pos" | "neg" | "wait" | "brand" | "outline";

const PILL: Record<PillTone, string> = {
  neutral: "bg-sunken text-ink-2",
  pos: "bg-pos/10 text-pos",
  neg: "bg-neg/10 text-neg",
  wait: cn("bg-series-2/15", AMBER_TEXT),
  brand: "bg-brand-tint text-brand-700",
  outline: "border border-line-strong text-ink-2",
};

export function Pill({ tone, children }: { tone: PillTone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-medium leading-none [&_svg]:size-3",
        PILL[tone]
      )}
    >
      {children}
    </span>
  );
}

/** A labelled figure, mono value. */
export function Figure({
  label,
  value,
  hint,
  alert = false,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  alert?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-3">{label}</div>
      <div
        className={cn(
          "tnum mt-0.5 flex items-center gap-1 truncate text-[13px] font-semibold",
          alert ? "text-neg" : "text-ink"
        )}
      >
        {alert ? <AlertTriangle className="size-3.5 shrink-0" aria-hidden /> : null}
        {value}
      </div>
      {hint ? <div className="mt-0.5 text-[11px] leading-snug text-ink-3">{hint}</div> : null}
    </div>
  );
}

export interface TabDef {
  id: TabId;
  label: string;
  count: number | null;
}

/** The app's tabs, with how many invoices each lists. Arrow keys, Home and End move between them. */
export function Tabs({
  tabs,
  value,
  onChange,
  idBase,
}: {
  tabs: ReadonlyArray<TabDef>;
  value: TabId;
  onChange: (id: TabId) => void;
  idBase: string;
}) {
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const last = tabs.length - 1;
    const next =
      e.key === "ArrowRight" ? (i === last ? 0 : i + 1)
      : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : -1;
    const tab = tabs[next];
    if (tab === undefined) return;
    e.preventDefault();
    onChange(tab.id);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label="Invoice Payments screens"
      className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-sunken p-1 sm:flex"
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
            aria-controls={`${idBase}-panel-${t.id}`}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onKeyDown={(e) => onKeyDown(e, i)}
            onClick={() => onChange(t.id)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-medium motion-safe:transition-colors sm:flex-auto",
              i === 0 && "col-span-2 sm:col-span-1",
              FOCUS_RING,
              selected ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
            )}
          >
            <span className="text-center leading-tight">{t.label}</span>
            {t.count !== null ? (
              <span
                className={cn(
                  "tnum rounded-full px-1.5 font-mono text-[10px] leading-4",
                  selected ? "bg-brand-tint text-brand-700" : "bg-surface text-ink-3"
                )}
              >
                {t.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** The line under every action: what moved, or why nothing was written. Always in the page, so screen
    readers hear each new result. */
export function ResultLine({
  outcome,
  goLabel,
  onGo,
}: {
  outcome: Outcome | undefined;
  goLabel?: string | undefined;
  onGo?: (() => void) | undefined;
}) {
  return (
    <div role="status" aria-live="polite">
      {outcome === undefined ? null : outcome.ok ? (
        <div className={cn("flex flex-wrap items-start gap-x-1.5 font-mono text-[11px] leading-relaxed text-pos", REVEAL)}>
          <Check className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">{outcome.message}</span>
          {onGo !== undefined && goLabel !== undefined ? (
            <button
              type="button"
              onClick={onGo}
              className={cn(
                "inline-flex items-center gap-1 rounded-sm font-sans text-[11.5px] font-medium text-brand-700 underline decoration-brand-line underline-offset-2 hover:decoration-brand-600",
                FOCUS_RING
              )}
            >
              {goLabel}
              <ArrowRight className="size-3" aria-hidden />
            </button>
          ) : null}
        </div>
      ) : (
        <div className={cn("flex items-start gap-1.5 font-mono text-[11px] leading-relaxed text-neg", REVEAL)}>
          <X className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            {outcome.message}
            <span className="text-ink-3"> Nothing was written.</span>
          </span>
        </div>
      )}
    </div>
  );
}

/** A tab's result line, with a link to the tab the invoices moved to, opening the first of them. */
export function TabResult({
  result,
  here,
  goTo,
}: {
  result: Outcome | undefined;
  here: TabId;
  goTo: (tab: TabId, open?: string | null) => void;
}) {
  const target = result?.ok === true && result.goTo !== null && result.goTo !== here ? result.goTo : null;
  const first = result?.ok === true ? (writtenKeys(result.write)[0] ?? null) : null;
  return (
    <ResultLine
      outcome={result}
      goLabel={target === null ? undefined : `Open ${TAB_LABEL[target]}`}
      onGo={target === null ? undefined : () => goTo(target, first)}
    />
  );
}

/** A question asked before a write, in the page rather than in a modal, as production's dialogs ask it. */
export function Confirm({
  title,
  children,
  yes,
  onYes,
  onNo,
}: {
  title: string;
  children: React.ReactNode;
  yes: string;
  onYes: () => void;
  onNo: () => void;
}) {
  const yesRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => yesRef.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label={title}
      className={cn("rounded-lg border border-line-strong bg-surface px-3.5 py-3 shadow-card", REVEAL)}
    >
      <div className="text-[13px] font-semibold text-ink">{title}</div>
      <div className="mt-1 text-xs leading-relaxed text-ink-2">{children}</div>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button ref={yesRef} className={BTN} onClick={onYes}>
          {yes}
        </Button>
        <Button variant="ghost" className={BTN} onClick={onNo}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** A comment with its leading bracket marked, since the bracket is the label the app reads. */
export function CommentText({ text, className }: { text: string; className?: string }) {
  if (text === "") return <span className="text-ink-3">(empty)</span>;
  const end = text.startsWith("[") ? text.indexOf("]") : -1;
  if (end < 0) return <span className={className}>{text}</span>;
  return (
    <span className={className}>
      <mark className="rounded-[3px] bg-brand-tint px-0.5 text-brand-700">{text.slice(0, end + 1)}</mark>
      {text.slice(end + 1)}
    </span>
  );
}

/** The site code, with the business unit's name for anyone who hovers or reads it out. */
export function SiteCode({ code, name }: { code: string; name: string }) {
  return (
    <abbr title={name} className="font-mono text-[10.5px] font-semibold text-ink-2 no-underline">
      {code}
    </abbr>
  );
}

/** A due date; one before today is marked overdue in words as well as in red. */
export function Due({ due, today, plain = false }: { due: string | null; today: string; plain?: boolean }) {
  if (due === null) return <span className="text-neg">no due date</span>;
  const overdue = !plain && due < today;
  return (
    <span className={cn("whitespace-nowrap", overdue ? "font-semibold text-neg" : "text-ink-2")}>
      {longDate(due)}
      {overdue ? (
        <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] font-medium">
          <AlertTriangle className="size-3" aria-hidden />
          overdue
        </span>
      ) : null}
    </span>
  );
}

/** The file name, as the button that opens or closes the invoice's detail row. */
export function NameToggle({
  name,
  open,
  controls,
  onToggle,
  warn = false,
}: {
  name: string;
  open: boolean;
  controls: string;
  onToggle: () => void;
  warn?: boolean;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className={cn(
        "inline-flex max-w-[15rem] items-start gap-1 rounded-sm text-left text-ink hover:text-brand-700",
        FOCUS_RING
      )}
    >
      <ChevronRight
        className={cn("mt-0.5 size-3 shrink-0 text-ink-3 motion-safe:transition-transform", open && "rotate-90")}
        aria-hidden
      />
      {warn ? <AlertTriangle className="mt-0.5 size-3 shrink-0 text-neg" aria-hidden /> : null}
      <span className="break-words">
        {warn ? <span className="sr-only">No approval comment: </span> : null}
        {name}
      </span>
    </button>
  );
}

/** A plain ghost text button for the small table tools (Select all, Clear). */
export function ToolButton({
  children,
  onClick,
  disabled = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button variant="ghost" className="h-7 rounded-full px-2.5 text-[11.5px]" onClick={onClick} disabled={disabled}>
      {children}
    </Button>
  );
}
