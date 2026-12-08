/* The CSV the run wrote: twelve readable columns, every column of any one row
   with the exact text the file carries, and the file itself. */

import * as React from "react";
import { FileSpreadsheet, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { TARGET_COLUMNS, csvLine, csvValue, writeCsv, type GmRow, type RunResult } from "./logic";
import { COLUMN_GLOSS, PREVIEW_COLUMNS, RELATION_WORD, displayCell, relation, shortDate } from "./view";
import { Empty, FOCUS_RING, Pill, ROW, SectionLabel, TABLE, TABLE_WRAP, TD, TDR, TH, THR } from "./controls";

export default function CsvTab({ result }: { result: RunResult | null }) {
  const [open, setOpen] = React.useState<number | null>(null);
  const detailId = React.useId();
  if (!result) return <Empty>Convert a period to see the CSV it writes.</Empty>;
  if (!result.ok) {
    return <Empty>This run stopped before writing a file. Its log is under Details, and the folder keeps it.</Empty>;
  }
  const { rows, kept } = result;
  const selected = open !== null ? rows[open] : undefined;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <FileSpreadsheet aria-hidden className="size-4 text-ink-3" />
        <span className="break-all font-mono text-[12px] font-medium text-ink">{result.outputName}</span>
        <span className="tnum font-mono text-[11px] text-ink-3">
          {rows.length} rows × {TARGET_COLUMNS.length} columns
        </span>
        {result.provisional ? <Pill tone="amber">PROVISIONAL</Pill> : null}
      </div>
      <p className="text-[11.5px] leading-snug text-ink-3">
        Sale rows only, in the converter&rsquo;s sort order. The file has no date column, so the dates under each
        dispatch come from the extract. Figures are rounded here for reading; open a dispatch to see every column as
        the file writes it. An empty cell is a blank in the file, never a zero.
      </p>

      <div className={TABLE_WRAP}>
        <table className={cn(TABLE, "min-w-[46rem]")}>
          <thead>
            <tr>
              {PREVIEW_COLUMNS.map((c) => (
                <th
                  key={c}
                  className={cn(c === "Dispatch No." || c === "Group" || c === "Mob" || c === "Cattle Class" ? TH : THR, "whitespace-nowrap")}
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const rec = kept[i];
              const rel = rec ? relation(rec, result.window) : "both";
              const word = rel === "both" ? "" : RELATION_WORD[rel];
              return (
                <tr key={i} className={cn(ROW, open === i && "bg-brand-tint/60")}>
                  {PREVIEW_COLUMNS.map((c) =>
                    c === "Dispatch No." ? (
                      <td key={c} className={cn(TD, "whitespace-nowrap")}>
                        <button
                          type="button"
                          aria-expanded={open === i}
                          aria-controls={detailId}
                          aria-label={`All columns for dispatch ${row["Dispatch No."] ?? ""}, mob ${row.Mob ?? ""}`}
                          onClick={() => setOpen(open === i ? null : i)}
                          className={cn(
                            "rounded font-mono text-[11.5px] text-brand-700 underline decoration-brand-line decoration-dotted underline-offset-2 hover:decoration-brand-600",
                            FOCUS_RING
                          )}
                        >
                          {displayCell(c, row[c])}
                        </button>
                        {rec ? (
                          <span className="block font-mono text-[10px] leading-tight text-ink-3">
                            {shortDate(rec.moveDate)} to {rec.killDate ? shortDate(rec.killDate) : "no kill"}
                            {word ? <span className="font-semibold text-ink-2"> {word}</span> : null}
                          </span>
                        ) : null}
                      </td>
                    ) : (
                      <td
                        key={c}
                        className={cn(
                          c === "Group" || c === "Mob" || c === "Cattle Class" ? cn(TD, "whitespace-nowrap") : cn(TDR, "font-mono"),
                          "text-ink"
                        )}
                      >
                        {displayCell(c, row[c])}
                      </td>
                    )
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div id={detailId}>
        {selected && open !== null ? <RowDetail row={selected} line={open + 2} onClose={() => setOpen(null)} /> : null}
      </div>

      <details className="group rounded-lg border border-line bg-elevated">
        <summary className={cn("cursor-pointer select-none rounded-lg px-3 py-2 text-xs text-ink-2 hover:text-ink", FOCUS_RING)}>
          The file as written, header and all
        </summary>
        <pre className="max-h-64 overflow-auto border-t border-line px-3 py-2.5 font-mono text-[10.5px] leading-relaxed text-ink-2">
          {writeCsv(rows)}
        </pre>
      </details>
    </div>
  );
}

function RowDetail({ row, line, onClose }: { row: GmRow; line: number; onClose: () => void }) {
  return (
    <div className="rounded-lg border border-line bg-elevated px-3.5 py-3">
      <div className="flex items-start justify-between gap-3">
        <SectionLabel>
          Dispatch {row["Dispatch No."] ?? ""}, mob {row.Mob ?? ""}: all {TARGET_COLUMNS.length} columns, line {line} of
          the file
        </SectionLabel>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the row"
          className={cn("-mr-1 -mt-1 rounded-md p-1 text-ink-3 hover:bg-sunken hover:text-ink", FOCUS_RING)}
        >
          <X aria-hidden className="size-3.5" />
        </button>
      </div>
      <div className="max-h-80 overflow-auto rounded-lg border border-line bg-surface">
        <table className={TABLE}>
          <thead className="sticky top-0 bg-surface">
            <tr>
              <th className={TH}>Column</th>
              <th className={TH}>In the file</th>
              <th className={TH}>How it is worked out</th>
            </tr>
          </thead>
          <tbody>
            {TARGET_COLUMNS.map((c) => {
              const text = csvValue(c, row[c]);
              return (
                <tr key={c} className={ROW}>
                  <td className={cn(TD, "whitespace-nowrap font-mono text-[11px] text-ink")}>{c}</td>
                  <td className={cn(TD, "whitespace-nowrap font-mono text-[11px]")}>
                    {text === "" ? (
                      <span className="rounded border border-dashed border-line-strong px-1 text-[10px] text-ink-3">empty</span>
                    ) : (
                      <span className="text-ink">{text}</span>
                    )}
                  </td>
                  <td className={cn(TD, "min-w-[14rem] text-[11px] text-ink-3")}>{COLUMN_GLOSS[c]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2.5 text-[11px] text-ink-3">The line itself, as Python&rsquo;s csv writer leaves it:</p>
      <pre className="mt-1 overflow-x-auto rounded-md border border-line bg-surface px-2.5 py-2 font-mono text-[10.5px] text-ink-2">
        {csvLine(row)}
      </pre>
    </div>
  );
}
