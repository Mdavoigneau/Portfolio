/* "2. Where it goes", the Convert button and the status line: the file a run
   would write, what it would replace, what it overlaps, and after a run the
   one coloured line the converter ends on. */

import { ArrowRight, CircleCheck, OctagonX, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  BASIS_TITLE,
  findOverlapping,
  findSameWindow,
  outputNameFor,
  parseOutputName,
  type Basis,
  type FolderFile,
  type RunResult,
  type Tone,
  type Window,
} from "./logic";
import { AMBER_TEXT, BTN, Pill, REVEAL, SectionLabel } from "./controls";

export default function RunPanel({
  window: w,
  basis,
  folder,
  result,
  runs,
  onConvert,
  onConvertAnyway,
}: {
  window: Window | null;
  basis: Basis;
  folder: readonly FolderFile[];
  result: RunResult | null;
  /** how many runs this visit, so a repeated result still re-announces */
  runs: number;
  onConvert: () => void;
  onConvertAnyway: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <SectionLabel>2. Where it goes</SectionLabel>
        {w ? <Target w={w} basis={basis} folder={folder} /> : <p className="text-xs text-ink-3">Nothing to write until the range is valid.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button className={BTN} onClick={onConvert} disabled={!w}>
          Convert
        </Button>
        <span className="text-[11.5px] text-ink-3">
          Reads the period from the database, checks it, and writes the CSV into the output folder.
        </span>
      </div>
      <StatusLine result={result} runs={runs} onConvertAnyway={onConvertAnyway} />
    </div>
  );
}

/** csv_converter.refresh's file and overlap labels */
function Target({ w, basis, folder }: { w: Window; basis: Basis; folder: readonly FolderFile[] }) {
  const name = outputNameFor(w, basis);
  const exists = folder.some((f) => f.name === name);
  const same = findSameWindow(folder, w, basis);
  const clashes = findOverlapping(folder, w);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <ArrowRight aria-hidden className="size-3.5 text-ink-3" />
        <span className="break-all font-mono text-[12px] font-medium text-ink">{name}</span>
        {exists ? <span className="text-[11.5px] text-ink-3">replaces the existing file</span> : null}
      </p>
      {same.map((other) => {
        const otherBasis = parseOutputName(other)?.basis ?? null;
        return (
          <p key={other} className="pl-5 text-[11.5px] text-ink-2">
            Replaces <span className="break-all font-mono text-[11px]">{other}</span>:{" "}
            {otherBasis !== null && otherBasis !== basis
              ? `the same period on ${BASIS_TITLE[otherBasis].toLowerCase()}.`
              : "the same period under another name."}{" "}
            One file per period, so the folder never counts these days twice.
          </p>
        );
      })}
      {clashes.length ? (
        <p className={cn("flex gap-1.5 pl-5 text-[11.5px] leading-snug", AMBER_TEXT)}>
          <TriangleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
          <span>
            Note: <span className="break-all font-mono text-[11px]">{clashes.slice(0, 3).join(", ")}</span>
            {clashes.length > 3 ? " and more" : ""} already {clashes.length === 1 ? "covers" : "cover"} some of the same
            dates. If Power BI combines this folder, those days will be counted twice.
          </span>
        </p>
      ) : null}
    </div>
  );
}

const TONE_STYLE: Record<Tone, { box: string; icon: typeof CircleCheck; iconClass: string; word: string }> = {
  ok: { box: "border-pos/30 bg-pos/5", icon: CircleCheck, iconClass: "text-pos", word: "Done" },
  warn: { box: "border-series-2/45 bg-series-2/8", icon: TriangleAlert, iconClass: AMBER_TEXT, word: "Done, with notes" },
  error: { box: "border-neg/30 bg-neg/5", icon: OctagonX, iconClass: "text-neg", word: "Stopped" },
};

/** csv_converter._finish and _set_status: green, amber or red, and the extra
    button, which offers "Convert anyway" only after the pending gate stopped
    a run. The status region stays mounted, so every new result is announced. */
function StatusLine({ result, runs, onConvertAnyway }: { result: RunResult | null; runs: number; onConvertAnyway: () => void }) {
  const t = result ? TONE_STYLE[result.tone] : null;
  const Icon = t?.icon ?? CircleCheck;
  return (
    <div className={cn("rounded-lg border px-3.5", t ? cn("py-3", t.box) : "border-dashed border-line-strong py-2.5")}>
      <div role="status">
        {result && t ? (
          <div key={runs} className={cn("flex gap-2.5", REVEAL)}>
            <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", t.iconClass)} />
            <div className="min-w-0">
              <p className="text-[13px] leading-snug text-ink">
                <span className={cn("font-semibold", t.iconClass)}>{t.word}.</span> {result.message}
                {result.provisional ? (
                  <Pill tone="amber" className="ml-1.5 align-[1px]">
                    PROVISIONAL
                  </Pill>
                ) : null}
              </p>
              {result.explanation.map((p) => (
                <p key={p} className="mt-1.5 text-[12px] leading-snug text-ink-2">
                  {p}
                </p>
              ))}
              <p className="mt-1.5 font-mono text-[10.5px] text-ink-3">
                {result.window.title} · {BASIS_TITLE[result.basis].toLowerCase()} · exit code {result.exitCode}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-ink-3">
            Nothing converted yet. The output folder already holds three earlier exports, listed under Folder below.
          </p>
        )}
      </div>
      {result?.pendingBlocked ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-6">
          <Button variant="outline" className={BTN} onClick={onConvertAnyway}>
            Convert anyway
          </Button>
          <span className="text-[11.5px] text-ink-3">
            Runs {result.window.span} on {BASIS_TITLE[result.basis].toLowerCase()} again with the pending check off.
          </span>
        </div>
      ) : null}
    </div>
  );
}
