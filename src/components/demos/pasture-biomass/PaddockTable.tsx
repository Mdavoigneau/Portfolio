/* Every paddock on the chosen date, as the report has it: the map in words,
   and a way to open any paddock from the keyboard. */

import { cn } from "@/lib/cn";
import { fmtDate, fmtHa, fmtInt, fmtPct } from "./format";
import type { PaddockView } from "./season";
import { FOCUS_RING, ROW, SignalPill, TABLE, TABLE_WRAP, TD, TDR, TH, THR, TrendWord, classFill } from "./controls";

export default function PaddockTable({
  station,
  selectedId,
  onOpen,
}: {
  station: readonly PaddockView[];
  selectedId: string;
  onOpen: (id: string) => void;
}) {
  const date = station[0]?.date ?? "";
  const area = station.reduce((total, v) => total + v.areaHa, 0);
  const estimated = station.filter((v) => v.foo !== null);
  const foo = estimated.reduce((total, v) => total + (v.foo ?? 0), 0);
  const across =
    estimated.length === station.length ? "across them" : `across the ${estimated.length} with an estimate`;
  return (
    <div className="flex flex-col gap-2">
      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <caption className="sr-only">Every paddock on {fmtDate(date)}</caption>
          <thead>
            <tr className="bg-elevated">
              <th scope="col" className={TH}>Paddock</th>
              <th scope="col" className={THR}>ha</th>
              <th scope="col" className={THR}>kg DM/ha</th>
              <th scope="col" className={TH}>Trend</th>
              <th scope="col" className={TH}>Signal</th>
              <th scope="col" className={THR}>Seen</th>
            </tr>
          </thead>
          <tbody>
            {station.map((v) => {
              const selected = v.paddock.id === selectedId;
              return (
                <tr key={v.paddock.id} className={cn(ROW, selected ? "bg-brand-tint/60" : "")}>
                  <th scope="row" className={cn(TD, "text-left font-normal")}>
                    <button
                      type="button"
                      onClick={() => onOpen(v.paddock.id)}
                      aria-current={selected ? "true" : undefined}
                      className={cn(
                        "whitespace-nowrap rounded-sm text-left font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-brand",
                        FOCUS_RING
                      )}
                    >
                      {v.paddock.name}
                    </button>
                  </th>
                  <td className={TDR}>{fmtHa(v.areaHa)}</td>
                  <td className={TDR}>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="size-2.5 shrink-0 rounded-[2px] border border-ink/10"
                        style={{ backgroundColor: classFill(v.classIndex) }}
                        aria-hidden
                      />
                      {v.tsdm === null ? "none" : fmtInt(v.tsdm)}
                    </span>
                  </td>
                  <td className={TD}>
                    <TrendWord trend={v.trend} />
                  </td>
                  <td className={TD}>
                    <SignalPill signal={v.signal} />
                  </td>
                  <td className={TDR}>{fmtPct(v.captured)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p role="status" className="font-mono text-[10.5px] leading-relaxed text-ink-3">
        {station.length} paddocks, {fmtHa(area)} ha. Feed on offer {across} on {fmtDate(date)}:{" "}
        {fmtInt(foo / 1000)} t DM. Seen is the share of each paddock this pass saw.
      </p>
    </div>
  );
}
