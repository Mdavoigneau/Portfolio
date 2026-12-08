/* The converter's Details pane: the graded reconciliation, then the run log
   line for line as the extractor and the builder wrote it. */

import { cn } from "@/lib/cn";
import { MONEY_TOL, fmt0, fmt2, plural, resultLine, signed2, type Line, type RunResult, type Status } from "./logic";
import { Empty, Pill, ROW, SectionLabel, TABLE, TABLE_WRAP, TD, TDR, TH, THR, type PillTone } from "./controls";

const STATUS_TONE: Record<Status, PillTone> = {
  PASS: "pos",
  "KNOWN-VARIANCE": "brand",
  CHANGED: "amber",
  WARN: "amber",
  FAIL: "neg",
};

/** Lines that carry no comparison (a skipped grading, the graded scope)
    show their words and leave the figure columns empty. */
function figures(l: Line): { expected: string; actual: string; delta: string } {
  const f = (n: number) => (l.count ? fmt0(n) : fmt2(n));
  if (l.note.startsWith("SKIPPED") || l.metric.endsWith("not in range")) return { expected: "", actual: "", delta: "" };
  const money = (n: number) => (Math.abs(n) < MONEY_TOL ? "0.00" : signed2(n));
  if (l.metric === "Graded scope" || l.metric.startsWith("Rows with")) {
    return { expected: "", actual: plural(l.actual, "row"), delta: "" };
  }
  if (l.metric.startsWith("Stored feed cost")) return { expected: "", actual: "", delta: money(l.delta) };
  return { expected: f(l.expected), actual: f(l.actual), delta: l.count ? fmt0(l.delta) : money(l.delta) };
}

export default function DetailsTab({ result }: { result: RunResult | null }) {
  if (!result) return <Empty>The log of the last run appears here, with its reconciliation.</Empty>;
  return (
    <div className="flex flex-col gap-3">
      {result.lines.length ? (
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <SectionLabel>Reconciliation</SectionLabel>
            <span className="mb-2 font-mono text-[10.5px] text-ink-3">{resultLine(result.lines)}</span>
          </div>
          <div className={TABLE_WRAP}>
            <table className={cn(TABLE, "min-w-[40rem]")}>
              <thead>
                <tr>
                  <th className={TH}>Check</th>
                  <th className={THR}>Report</th>
                  <th className={THR}>This run</th>
                  <th className={THR}>Difference</th>
                  <th className={TH}>Grade</th>
                  <th className={TH}>Note</th>
                </tr>
              </thead>
              <tbody>
                {result.lines.map((l) => {
                  const v = figures(l);
                  return (
                    <tr key={l.metric} className={ROW}>
                      <td className={cn(TD, "min-w-[8.5rem] text-ink")}>{l.metric}</td>
                      <td className={cn(TDR, "whitespace-nowrap font-mono text-ink-2")}>{v.expected}</td>
                      <td className={cn(TDR, "whitespace-nowrap font-mono text-ink")}>{v.actual}</td>
                      <td className={cn(TDR, "whitespace-nowrap font-mono text-ink-2")}>{v.delta}</td>
                      <td className={TD}>
                        <Pill tone={STATUS_TONE[l.status]}>{l.status}</Pill>
                      </td>
                      <td className={cn(TD, "min-w-[13rem] text-[11px] leading-snug text-ink-3")}>{l.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-ink-3">
            Only a wrong-number condition fails a run. Data quality is a warning, and a reference month that no longer
            matches its printed report is reported as changed: the report is a snapshot and the database is live.
          </p>
        </div>
      ) : (
        <p className="text-[11.5px] text-ink-3">
          {result.pendingBlocked
            ? "The run stopped at the pending check, before a single figure was read, so there is nothing to reconcile."
            : "The run stopped before the builder, so there is nothing to reconcile."}
        </p>
      )}

      <div>
        <SectionLabel>Run log</SectionLabel>
        <pre
          tabIndex={0}
          aria-label="Run log"
          className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-elevated px-3 py-2.5 font-mono text-[10.5px] leading-relaxed text-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {result.log.join("\n")}
        </pre>
      </div>
    </div>
  );
}
