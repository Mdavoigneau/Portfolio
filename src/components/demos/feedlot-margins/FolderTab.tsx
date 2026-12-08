/* The output folder Power BI reads, after the last run: what it wrote and
   how, what it replaced, and what it only warned about. */

import { ArrowRight, FilePlus, FolderOpen, Trash2, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { findOverlapping, longDate, plural, type FolderFile, type FolderOp, type RunResult } from "./logic";
import { AMBER_TEXT, Pill, ROW, SectionLabel, TABLE, TABLE_WRAP, TD, TDR, TH, THR } from "./controls";

const OP_ICON: Record<FolderOp["kind"], typeof FilePlus> = { write: FilePlus, rename: ArrowRight, remove: Trash2 };

export default function FolderTab({ folder, result }: { folder: readonly FolderFile[]; result: RunResult | null }) {
  const ops = result?.ops ?? [];
  const written = new Set(ops.flatMap((op) => (op.kind === "rename" ? [op.to] : op.kind === "write" ? [op.name] : [])));
  const removed = ops.filter((op): op is Extract<FolderOp, { kind: "remove" }> => op.kind === "remove");
  const clashes = result?.ok ? findOverlapping(folder, result.window) : [];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <FolderOpen aria-hidden className="size-4 text-ink-3" />
        <span className="text-xs font-medium text-ink">The output folder</span>
        <span className="font-mono text-[11px] text-ink-3">{plural(folder.length, "file")}, the folder the Power BI report reads</span>
      </div>
      {!result ? (
        <p className="text-[11.5px] leading-snug text-ink-3">
          Three earlier conversions, each run after its month closed: January and February on kill dates, March on
          move dates. Each wrote an anomalies breakdown beside it.
        </p>
      ) : null}

      <div className={TABLE_WRAP}>
        <table className={cn(TABLE, "min-w-[36rem]")}>
          <thead>
            <tr>
              <th className={TH}>File</th>
              <th className={TH}>Modified</th>
              <th className={THR}>Rows</th>
              <th className={TH}>Last run</th>
            </tr>
          </thead>
          <tbody>
            {folder.map((f) => (
              <tr key={f.name} className={cn(ROW, written.has(f.name) && "bg-mint/60")}>
                <td className={cn(TD, "whitespace-nowrap font-mono text-[11px] text-ink")}>{f.name}</td>
                <td className={cn(TD, "whitespace-nowrap text-ink-2")}>{longDate(f.modified)}</td>
                <td className={cn(TDR, "font-mono text-ink-2")}>{f.rows === null ? "log" : f.rows}</td>
                <td className={TD}>
                  <span className="flex flex-wrap gap-1">
                    {written.has(f.name) ? <Pill tone="pos">written</Pill> : null}
                    {f.provisional ? <Pill tone="amber">PROVISIONAL</Pill> : null}
                    {clashes.includes(f.name) ? (
                      <Pill tone="amber">
                        <TriangleAlert aria-hidden className="size-3" />
                        overlaps
                      </Pill>
                    ) : null}
                  </span>
                </td>
              </tr>
            ))}
            {removed.map((op) => (
              <tr key={`gone-${op.name}`} className={ROW}>
                <td className={cn(TD, "whitespace-nowrap font-mono text-[11px] text-ink-3 line-through")}>{op.name}</td>
                <td className={cn(TD, "text-ink-3")} colSpan={2}>
                  {op.note}
                </td>
                <td className={TD}>
                  <Pill tone="neg">removed</Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {clashes.length ? (
        <p className={cn("flex gap-1.5 text-[11.5px] leading-snug", AMBER_TEXT)}>
          <TriangleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
          <span>
            {clashes.length === 1 ? "One file covers" : `${clashes.length} files cover`} some of the same days as{" "}
            <span className="font-mono text-[11px]">{result?.outputName}</span>. If Power BI combines this folder, those
            days are counted twice. The converter cannot know which file you want, so it warns and leaves{" "}
            {clashes.length === 1 ? "it" : "them"} alone; only a file for exactly the same period is replaced.
          </span>
        </p>
      ) : null}

      {ops.length ? (
        <div>
          <SectionLabel>What the last run did, in order</SectionLabel>
          <ol className="flex flex-col gap-1.5">
            {ops.map((op, i) => {
              const Icon = OP_ICON[op.kind];
              return (
                <li key={`${op.kind}-${op.name}-${i}`} className="flex gap-2 text-[12px] leading-snug text-ink-2">
                  <span className="tnum w-4 shrink-0 text-right font-mono text-[11px] text-ink-3">{i + 1}.</span>
                  <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
                  <span className="min-w-0">
                    {op.kind === "write" ? "Write " : op.kind === "rename" ? "Rename " : "Remove "}
                    <span className="break-all font-mono text-[11px] text-ink">{op.name}</span>
                    {op.kind === "rename" ? (
                      <>
                        {" "}to <span className="break-all font-mono text-[11px] text-ink">{op.to}</span>
                      </>
                    ) : null}
                    : {op.note}.
                  </span>
                </li>
              );
            })}
          </ol>
          {result?.ok ? (
            <p className="mt-2 text-[11px] leading-snug text-ink-3">
              The CSV is written beside its final name and appears in one rename, so Power BI never reads a
              half-written file. Only then is the same period&rsquo;s other file cleared away.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
