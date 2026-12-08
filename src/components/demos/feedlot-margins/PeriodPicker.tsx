/* "1. Which period?": the presets, a specific month, a custom range, and
   which date the window applies to, laid out as the converter lays them out.
   Native radios and date inputs, so the keyboard works as it does anywhere. */

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { BASIS_NOTE, BASIS_TITLE, MONTH_NAMES, type Basis, type IsoDate } from "./logic";
import { PRESETS, stepMonth, type PresetId, type Selection } from "./view";
import { FOCUS_RING, SectionLabel } from "./controls";

const RADIO = cn("size-3.5 shrink-0 accent-brand", FOCUS_RING);
const ROW = "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-1.5 py-1";
const PICKED = "bg-brand-tint/70";
const SPAN = "ml-auto font-mono text-[10.5px] text-ink-3";
const DATE_INPUT = cn(
  "h-7 rounded-md border border-line-strong bg-surface px-1.5 font-mono text-[11px] text-ink",
  FOCUS_RING
);

type Month = { year: number; month: number };

export default function PeriodPicker({
  sel,
  onChange,
  today,
  firstMonth,
  lastMonth,
  minDate,
}: {
  sel: Selection;
  onChange: (next: Selection) => void;
  today: IsoDate;
  firstMonth: Month;
  lastMonth: Month;
  minDate: IsoDate;
}) {
  const id = React.useId();
  const choose = (preset: PresetId) => onChange({ ...sel, preset });
  const step = (n: number) => onChange({ ...sel, preset: "pick", pick: stepMonth(sel.pick, n, firstMonth, lastMonth) });
  const at = (m: Month) => m.year * 12 + m.month;
  const pickLabel = `${MONTH_NAMES[sel.pick.month - 1] ?? ""} ${sel.pick.year}`;

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-labelledby={`${id}-period`}>
        <SectionLabel id={`${id}-period`}>1. Which period?</SectionLabel>
        <div className="flex flex-col gap-0.5">
          {PRESETS.map((p) => (
            <label key={p.id} className={cn(ROW, "cursor-pointer", sel.preset === p.id && PICKED)}>
              <input
                type="radio"
                name={`${id}-preset`}
                className={RADIO}
                checked={sel.preset === p.id}
                onChange={() => choose(p.id)}
              />
              <span className="text-xs text-ink">{p.label}</span>
              <span className={SPAN}>{p.window(today).span}</span>
            </label>
          ))}

          <div className={cn(ROW, "mt-1 border-t border-line pt-2", sel.preset === "pick" && PICKED)}>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name={`${id}-preset`}
                className={RADIO}
                checked={sel.preset === "pick"}
                onChange={() => choose("pick")}
              />
              <span className="text-xs text-ink">A specific month</span>
            </label>
            <div className="ml-auto flex items-center gap-1" role="group" aria-label="The specific month">
              <StepButton label="Previous month" disabled={at(sel.pick) <= at(firstMonth)} onClick={() => step(-1)}>
                <ChevronLeft aria-hidden className="size-3.5" />
              </StepButton>
              <span className="tnum w-[6.75rem] text-center font-mono text-[11px] text-ink" aria-live="polite">
                {pickLabel}
              </span>
              <StepButton label="Next month" disabled={at(sel.pick) >= at(lastMonth)} onClick={() => step(1)}>
                <ChevronRight aria-hidden className="size-3.5" />
              </StepButton>
            </div>
          </div>

          <div className={cn(ROW, sel.preset === "custom" && PICKED)}>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name={`${id}-preset`}
                className={RADIO}
                checked={sel.preset === "custom"}
                onChange={() => choose("custom")}
              />
              <span className="text-xs text-ink">Custom range</span>
            </label>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                aria-label="Custom range, first day"
                className={DATE_INPUT}
                value={sel.from}
                min={minDate}
                max={today}
                onChange={(e) => onChange({ ...sel, preset: "custom", from: e.target.value })}
              />
              <span className="text-[11px] text-ink-3">to</span>
              <input
                type="date"
                aria-label="Custom range, last day"
                className={DATE_INPUT}
                value={sel.to}
                min={minDate}
                max={today}
                onChange={(e) => onChange({ ...sel, preset: "custom", to: e.target.value })}
              />
            </div>
            <span className="w-full text-right font-mono text-[10px] text-ink-3">both days included</span>
          </div>
        </div>
      </div>

      <div role="radiogroup" aria-labelledby={`${id}-basis`}>
        <SectionLabel id={`${id}-basis`} className="mb-1.5">
          Dates are
        </SectionLabel>
        <div className="flex flex-wrap gap-1.5">
          {(["kill", "move"] as const).map((b: Basis) => (
            <label
              key={b}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs",
                sel.basis === b ? "border-brand-line bg-brand-tint/70 text-ink" : "border-line text-ink-2 hover:bg-sunken"
              )}
            >
              <input
                type="radio"
                name={`${id}-basis`}
                className={RADIO}
                checked={sel.basis === b}
                onChange={() => onChange({ ...sel, basis: b })}
              />
              {BASIS_TITLE[b]}
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-[11.5px] leading-snug text-ink-3">{sentence(BASIS_NOTE[sel.basis])}</p>
      </div>
    </div>
  );
}

function sentence(s: string): string {
  return `${s[0]?.toUpperCase() ?? ""}${s.slice(1)}.`;
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex size-7 items-center justify-center rounded-md border border-line-strong bg-surface text-ink-2 hover:bg-sunken disabled:opacity-40",
        FOCUS_RING
      )}
    >
      {children}
    </button>
  );
}
