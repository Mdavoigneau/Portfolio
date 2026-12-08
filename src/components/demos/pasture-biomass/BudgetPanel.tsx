/* The forage budget for the selected paddock, on its estimate for the chosen
   date: grazing days for a herd (the Days budget) and the carrying capacity
   over a period (the Stock budget), through the ported feed_budget.py, row
   first, then the outcomes panel. Each head counts as one adult equivalent,
   eating 8.5 kg DM a day. */

import * as React from "react";
import { AE_KG_PER_DAY, available, daysOutcomes, daysRow, stockOutcomes, stockRow, toFixed } from "./logic";
import { fmtDate, fmtHa, fmtInt, fmtNum } from "./format";
import type { PaddockView } from "./season";
import { CalcRow, Figure, SectionLabel, fieldClass } from "./controls";

/** The form keeps what was typed; the budget reads it through num(). */
export interface BudgetForm {
  head: string;
  wastage: string;
  unusable: string;
  growth: string;
  residual: string;
  period: string;
}

export const BUDGET_START: BudgetForm = {
  head: "150",
  wastage: "20",
  unusable: "10",
  growth: "0",
  residual: "1000",
  period: "90",
};

/** Production's utilisation default in the Stock budget. */
const UTILISATION = 30;

const FIELDS: readonly { key: keyof BudgetForm; label: string; unit: string; max: number; step: number }[] = [
  { key: "head", label: "Herd", unit: "head", max: 20000, step: 10 },
  { key: "wastage", label: "Wastage", unit: "%", max: 100, step: 1 },
  { key: "unusable", label: "Unusable", unit: "% of the rest", max: 100, step: 1 },
  { key: "growth", label: "Growth", unit: "kg DM/ha, period", max: 10000, step: 50 },
  { key: "residual", label: "Residual", unit: "kg DM/ha left", max: 10000, step: 50 },
  { key: "period", label: "Period", unit: "days", max: 730, step: 1 },
];

/** A typed field as a number: blank or junk reads as 0, and it stays in range. */
function num(text: string, max: number): number {
  const n = Number(text);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0;
}

export default function BudgetPanel({
  view,
  form,
  onForm,
}: {
  view: PaddockView;
  form: BudgetForm;
  onForm: (form: BudgetForm) => void;
}) {
  const ids = React.useId();
  const value = (key: keyof BudgetForm): number => num(form[key], FIELDS.find((f) => f.key === key)?.max ?? 0);
  const head = value("head");
  const period = value("period");

  if (view.tsdm === null) {
    return <p className="text-xs text-ink-2">No estimate for {view.paddock.name} on this date, so nothing to budget.</p>;
  }

  const biomass = view.tsdm;
  const size = view.areaHa;
  const shared = {
    wastage: value("wastage"),
    unusable: value("unusable"),
    growth: value("growth"),
    minResidual: value("residual"),
    unpalatable3ps: 0, // the 3Ps share has no input here, so it stays at 0%
    feedDemand: AE_KG_PER_DAY,
  };
  const days = daysRow(size, biomass, { ...shared, head });
  const stock = stockRow(size, biomass, { ...shared, utilisation: UTILISATION, grazingDays: period });
  // One paddock is one ticked row; the outcomes panel adds the rows up.
  const daysOut = daysOutcomes([days]);
  const stockOut = stockOutcomes([stock]);
  const parts = available(
    size,
    biomass,
    shared.wastage,
    shared.unusable,
    shared.growth,
    shared.minResidual,
    shared.unpalatable3ps
  );
  // Production's own test, on the unrounded figure: is anything above the residual?
  const noFeed = !(parts.avail > 0);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-ink-2">
        {view.paddock.name}, {fmtHa(size)} ha, on its estimate for {fmtDate(view.date)}:{" "}
        <span className="tnum font-mono font-semibold text-ink">{fmtInt(biomass)} kg DM/ha</span>.
      </p>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 @sm:grid-cols-3">
        {FIELDS.map((f) => (
          <label key={f.key} htmlFor={`${ids}-${f.key}`} className="flex min-w-0 flex-col justify-between gap-1">
            <span className="text-[11px] leading-tight text-ink-2">
              {f.label} <span className="text-ink-3">{f.unit}</span>
            </span>
            <input
              id={`${ids}-${f.key}`}
              type="number"
              inputMode="decimal"
              min={0}
              max={f.max}
              step={f.step}
              value={form[f.key]}
              onChange={(e) => onForm({ ...form, [f.key]: e.target.value })}
              className={fieldClass}
            />
          </label>
        ))}
      </div>

      <div role="status" className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-elevated px-3.5 py-3">
        <Figure
          label="Grazing days"
          value={`${fmtInt(daysOut?.grazingDays ?? 0)} ${daysOut?.grazingDays === 1 ? "day" : "days"}`}
          hint={`for ${fmtNum(head)} head at ${AE_KG_PER_DAY} kg DM a day; ${fmtInt(daysOut?.totalStockDays ?? 0)} AE days of feed in all`}
        />
        <Figure
          label="Carrying capacity"
          value={`${fmtInt(stockOut?.atResidual ?? 0)} AE`}
          hint={`for ${fmtNum(period)} ${period === 1 ? "day" : "days"} down to the residual, or ${fmtInt(stockOut?.atUtilisation ?? 0)} AE at ${UTILISATION}% utilisation`}
        />
        {noFeed ? (
          <p className="col-span-2 text-[11px] leading-snug text-neg">
            Nothing above the residual on this estimate, so no grazing days and no stock at the residual.
          </p>
        ) : null}
      </div>

      <div>
        <SectionLabel>Worked, as the budget rounds it</SectionLabel>
        <CalcRow label={`Estimate for ${fmtDate(view.date)}`} value={fmtInt(biomass)} />
        <CalcRow op="−" label={`Wastage, ${fmtNum(shared.wastage)}%`} value={fmtInt(toFixed(parts.wastageKg, 0))} />
        <CalcRow
          op="−"
          label={`Unusable, ${fmtNum(shared.unusable)}% of the rest`}
          value={fmtInt(toFixed(parts.unusableKg, 0))}
        />
        <CalcRow op="+" label="Growth over the period" value={fmtNum(shared.growth)} />
        <CalcRow op="=" label="Useful pasture, kg DM/ha" value={fmtInt(days.usefulPasture)} strong />
        <CalcRow op="−" label="Residual left standing" value={fmtNum(shared.minResidual)} />
        <CalcRow op="=" label="Available, kg DM/ha" value={fmtInt(days.totalAvailable)} strong />
        <CalcRow op="×" label={`${fmtHa(size)} ha, kg DM`} value={fmtInt(days.totalKg)} />
        {shared.growth !== 0 && !noFeed && head !== 0 ? (
          <CalcRow op="+" label="Growth again, onto the kg total, as production adds it" value={fmtNum(shared.growth)} />
        ) : null}
        <CalcRow
          op="÷"
          label={`${fmtNum(head)} head × ${AE_KG_PER_DAY} kg a day, days`}
          value={fmtInt(days.grazingDays)}
          strong
        />
      </div>
    </div>
  );
}
