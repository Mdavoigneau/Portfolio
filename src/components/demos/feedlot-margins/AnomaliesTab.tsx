/* The anomaly scan's breakdown, as the anomalies CSV beside the output holds
   it: worth-a-look rows first, then rows that will carry blank cells, and a
   count of what is merely normal for its move type. */

import { FileText, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { QUALITY_NOTES, SECTION_OF, findingGroups, fmt2, listedFindings, plural, type RunResult, type Severity } from "./logic";
import { AMBER_TEXT, Empty, Pill, ROW, TABLE, TABLE_WRAP, TD, TH } from "./controls";

const SEVERITY: Record<Exclude<Severity, "expected">, { tone: "amber" | "neutral"; word: string; meaning: string }> = {
  odd: { tone: "amber", word: "odd", meaning: "self-inconsistent or impossible: a person should look" },
  blanks: { tone: "neutral", word: "blanks", meaning: "valid, but a column in the output will be empty because of it" },
};

export default function AnomaliesTab({ result }: { result: RunResult | null }) {
  if (!result) return <Empty>Convert a period to see what the anomaly scan finds in it.</Empty>;
  const q = result.quality;
  if (!q) return <Empty>This run stopped before any rows were read, so there was nothing to scan.</Empty>;
  if (q.findings.length === 0) {
    return <Empty>Nothing unusual in {plural(q.rows, "row")}, so no anomalies file was written.</Empty>;
  }
  const groups = findingGroups(q);
  const listed = listedFindings(q).length;
  const expected = groups.filter((g) => g.severity === "expected");
  const mat = q.materiality.feedIdentity;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <FileText aria-hidden className="size-4 text-ink-3" />
        <span className="break-all font-mono text-[12px] font-medium text-ink">{result.anomaliesName}</span>
        <span className="font-mono text-[11px] text-ink-3">
          {plural(listed, "row")} listed, worst first, from {plural(q.rows, "extract row")}
        </span>
      </div>
      <p className="text-[11.5px] leading-snug text-ink-3">
        The scan reads the raw extract, deads and transfers included, and never stops a run: it reports, and its file
        sits beside the output for whoever looks after the database.
      </p>

      {groups.map((g) => {
        if (g.severity === "expected") return null;
        const sev = SEVERITY[g.severity];
        return (
          <section key={`${g.check}-${g.severity}`} className="rounded-lg border border-line bg-elevated px-3.5 py-3">
            <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-xs font-normal leading-normal tracking-normal">
              <Pill tone={sev.tone}>
                {g.severity === "odd" ? <TriangleAlert aria-hidden className="size-3" /> : null}
                {sev.word}
              </Pill>
              <span className="font-mono text-[11.5px] font-medium text-ink">{g.check}</span>
              <span className="text-ink-3">{plural(g.hits.length, "row")}</span>
            </h3>
            <p className="mt-1 text-[11px] text-ink-3">{sev.meaning}.</p>
            <p className={cn("mt-1.5 text-[12px] leading-snug", g.severity === "odd" ? AMBER_TEXT : "text-ink-2")}>
              {QUALITY_NOTES[g.check]}
            </p>
            {g.check === "feed_identity" && mat ? (
              <p className="mt-1 font-mono text-[11px] text-ink-3">
                net {fmt2(mat[1])} against the feedlot cost total, {(mat[2] * 100).toFixed(4)}% of it
              </p>
            ) : null}
            <div className={cn(TABLE_WRAP, "mt-2")}>
              <table className={cn(TABLE, "min-w-[34rem]")}>
                <thead>
                  <tr>
                    <th className={TH}>Line</th>
                    <th className={TH}>Moved</th>
                    <th className={TH}>Section</th>
                    <th className={TH}>Advice</th>
                    <th className={TH}>Lot</th>
                    <th className={TH}>What the scan saw</th>
                  </tr>
                </thead>
                <tbody>
                  {[...g.hits]
                    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || a.line - b.line)
                    .map((f) => (
                      <tr key={`${f.line}-${f.check}`} className={ROW}>
                        <td className={cn(TD, "tnum font-mono text-ink-3")}>{f.line}</td>
                        <td className={cn(TD, "whitespace-nowrap font-mono text-ink-2")}>{f.moveDate}</td>
                        <td className={cn(TD, "whitespace-nowrap text-ink-2")}>{SECTION_OF[f.moveType] ?? f.moveType}</td>
                        <td className={cn(TD, "font-mono text-ink")}>{f.advice}</td>
                        <td className={cn(TD, "font-mono text-ink")}>{f.lot}</td>
                        <td className={cn(TD, "min-w-[14rem] text-ink-2")}>{f.detail}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {expected.length ? (
        <p className="text-[11.5px] leading-snug text-ink-3">
          Counted, not listed, because they are normal for their move type:{" "}
          {expected
            .map((g) => {
              const sections = [...new Set(g.hits.map((f) => SECTION_OF[f.moveType] ?? f.moveType))].sort().join(", ");
              return `${g.check} on ${plural(g.hits.length, "row")} (${sections})`;
            })
            .join("; ")}
          .
        </p>
      ) : null}
    </div>
  );
}
