/* The farm's Hectare Log, its Dockets sheet as Excel shows it: column letters, row numbers, the
   headings in row 1 and a row per docket under them. Grey cells hold the log's own formulas. A row
   Confirm wrote is tinted where it typed, and its formula cells were copied down from the last
   docket's row; the office's own column, Crop, is left for the office. */

import * as React from "react";
import { cn } from "@/lib/cn";
import type { Farm } from "./data";
import { columnLetter, formatCell, toA1, type Sheet } from "./sheet";
import { FOCUS_RING, TABLE_WRAP } from "./controls";

/** Dockets shown until all are asked for. */
const SHOWN = 4;

/** "A, B and C". */
function joinAnd(items: string[]): string {
  return items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

function Toggle({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
        pressed ? "border-brand-line bg-brand-tint text-brand-700" : "border-line-strong bg-surface text-ink-2 hover:text-ink",
        FOCUS_RING
      )}
    >
      {children}
    </button>
  );
}

export interface LogTableProps {
  farm: Farm;
  sheet: Sheet;
  /** The rows Confirm has written, as Excel numbers them. */
  written: number[];
}

export default function LogTable({ farm, sheet, written }: LogTableProps) {
  const [formulas, setFormulas] = React.useState(false);
  const [all, setAll] = React.useState(false);
  const cols = Array.from({ length: sheet.values[0]?.length ?? 0 }, (_, c) => c);
  const dockets = sheet.values.length - 1;
  const from = all ? 1 : Math.max(1, sheet.values.length - SHOWN);
  const rows = Array.from({ length: sheet.values.length - from }, (_, i) => from + i);
  const latest = written.length ? Math.max(...written) - 1 : null;
  const heading = (c: number) => String(sheet.values[0]?.[c] ?? "");

  // What Confirm did to its latest row: the cells it typed, the formulas it copied down, and what it
  // left alone.
  let story: React.ReactNode = null;
  if (latest !== null) {
    const typed = cols.filter((c) => !sheet.formulas[latest]?.[c] && String(sheet.values[latest]?.[c] ?? "") !== "");
    const copied = cols.filter((c) => sheet.formulas[latest]?.[c]);
    const left = cols.filter((c) => !sheet.formulas[latest]?.[c] && String(sheet.values[latest]?.[c] ?? "") === "");
    const n = latest + 1;
    story = (
      <p className="font-mono text-[10.5px] leading-relaxed text-ink-3">
        Row {n}: Confirm typed {joinAnd(typed.map(columnLetter))}; {joinAnd(copied.map(columnLetter))}{" "}
        {copied.length === 1 ? "is the log\u2019s formula" : "are the log\u2019s formulas"}, copied down:{" "}
        {copied.map((c, i) => (
          <span key={c} className="whitespace-nowrap text-ink-2">
            {i ? ", " : ""}
            {columnLetter(c)}
            {n} {toA1(sheet.formulas[latest]?.[c] ?? "", latest, c)}
          </span>
        ))}
        .
        {left.length
          ? ` ${joinAnd(left.map((c) => `${columnLetter(c)} (${heading(c)})`))} ${left.length === 1 ? "is" : "are"} left for the office.`
          : ""}
      </p>
    );
  }

  return (
    <section aria-label={`${farm} Hectare Log`} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
            Hectare Log · {farm} · Dockets sheet
          </div>
          <div className="mt-0.5 text-[11px] text-ink-3">
            {dockets} dockets. Grey cells are the log&rsquo;s own formulas; tinted cells are what Confirm wrote.
          </div>
        </div>
        <div className="flex gap-1.5">
          <Toggle pressed={formulas} onClick={() => setFormulas((f) => !f)}>
            Show formulas
          </Toggle>
          <Toggle pressed={all} onClick={() => setAll((a) => !a)}>
            Show all rows
          </Toggle>
        </div>
      </div>
      <div className={TABLE_WRAP}>
        <table className="w-full border-collapse font-mono text-[11px]">
          <caption className="sr-only">
            {farm} Hectare Log, Dockets sheet{formulas ? ", with formulas shown" : ""}
          </caption>
          <thead>
            <tr aria-hidden className="bg-sunken text-[9.5px] text-ink-3">
              <td className="w-7 border-b border-r border-line" />
              {cols.map((c) => (
                <td key={c} className="border-b border-r border-line px-2 py-0.5 text-center last:border-r-0">
                  {columnLetter(c)}
                </td>
              ))}
            </tr>
            <tr>
              <td className="border-r border-line bg-sunken px-1.5 py-1 text-center text-[9.5px] text-ink-3">1</td>
              {cols.map((c) => (
                <th
                  key={c}
                  scope="col"
                  className="whitespace-nowrap border-r border-line px-2 py-1 text-left font-sans text-[10.5px] font-semibold text-ink last:border-r-0"
                >
                  {heading(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {from > 1 ? (
              <tr>
                <td className="border-r border-t border-line bg-sunken" />
                <td colSpan={cols.length} className="border-t border-line px-2 py-1 font-sans text-[10.5px] text-ink-3">
                  {from === 2 ? "Row 2 is above." : `Rows 2 to ${from} are above.`}
                </td>
              </tr>
            ) : null}
            {rows.map((r) => {
              const isNew = written.indexOf(r + 1) >= 0;
              return (
                <tr key={r}>
                  <th
                    scope="row"
                    className={cn(
                      "border-r border-t border-line bg-sunken px-1.5 py-1 text-center text-[9.5px] font-normal text-ink-3",
                      isNew && "font-semibold text-brand-700"
                    )}
                  >
                    {r + 1}
                  </th>
                  {cols.map((c) => {
                    const formula = sheet.formulas[r]?.[c] ?? "";
                    const value = sheet.values[r]?.[c] ?? "";
                    return (
                      <td
                        key={c}
                        className={cn(
                          "whitespace-nowrap border-r border-t border-line px-2 py-1 last:border-r-0",
                          typeof value === "number" && !(formula && formulas) ? "tnum text-right" : "text-left",
                          formula ? "bg-sunken text-ink-2" : isNew && value !== "" ? "bg-brand-tint text-ink" : "text-ink"
                        )}
                      >
                        {formula && formulas ? toA1(formula, r, c) : formatCell(value, sheet.formats[r]?.[c] ?? "General")}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {story}
    </section>
  );
}
