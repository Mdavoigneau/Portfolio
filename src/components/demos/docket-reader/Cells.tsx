/* The 13 cells beside the photo: machine, operator, paddock and date, then the meters laid out as
   the docket lays them out. An amber cell is one the checks ask about, with production's Why lines
   under it; a cell the reader doubted that a list or the log then answered says what answered it.
   Names type ahead from the farm's list, each meter's finish and start can be swapped, and finish
   less start is worked out live, as the log's own formula will work it out. */

import * as React from "react";
import { ArrowLeftRight, Check, CheckCheck, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { fixed2, METERS, REVIEW_BELOW, type Flag } from "./logic";
import {
  cellView,
  LABEL,
  METER_LABEL,
  meterTotals,
  NAME_CELLS,
  nameOptions,
  type CellView,
  type NameCell,
  type Reviewed,
} from "./review";
import { AMBER_FIELD, AMBER_TEXT, FOCUS_RING, inputClass, Pill, TABLE, TABLE_WRAP, TH } from "./controls";

const READINGS = ["finish", "start", "total"] as const;
const READING_LABEL: Record<(typeof READINGS)[number], string> = { finish: "Finish", start: "Start", total: "Total" };

export interface CellsProps {
  v: Reviewed;
  /** A docket already in the log: shown as filed, not edited. */
  readOnly: boolean;
  onEdit: (field: string, text: string) => void;
  onSwap: (meter: string) => void;
  onFocusField: (field: string | null) => void;
}

/** One of production's Why lines, in its own words: amber while a cell it is about is asked. */
function WhyLine({ flag, asked }: { flag: Flag; asked: boolean }) {
  return (
    <li className={cn("flex items-start gap-1.5 font-mono text-[10.5px] leading-snug", asked ? AMBER_TEXT : "text-ink-3")}>
      {asked ? (
        <TriangleAlert className="mt-px size-3 shrink-0" aria-hidden />
      ) : (
        <span aria-hidden className="mt-[5px] size-1 shrink-0 rounded-full bg-current" />
      )}
      <span>{flag.why}</span>
    </li>
  );
}

/** A small line in the miniature's own words. */
function Note({ children, tone = "plain" }: { children: React.ReactNode; tone?: "plain" | "amber" | "settled" }) {
  return (
    <li className={cn("flex items-start gap-1.5 text-[11px] leading-snug", tone === "amber" ? AMBER_TEXT : "text-ink-3")}>
      {tone === "settled" ? <CheckCheck className="mt-px size-3 shrink-0" aria-hidden /> : null}
      {tone === "amber" ? <TriangleAlert className="mt-px size-3 shrink-0" aria-hidden /> : null}
      <span>{children}</span>
    </li>
  );
}

/** The notes under a cell, after production's Why lines: what the photo was read as (for a cell that
    matters: asked, settled, typed over, or read unsurely), the rule that asked when no Why line
    says, and what settled a doubt. */
function cellNotes(c: CellView, asked: boolean, label = ""): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const unsure = c.conf !== null && c.conf < REVIEW_BELOW;
  if (c.read !== null && (c.asked || c.settled !== null || c.typed !== null || unsure)) {
    out.push(
      <Note key={`${c.field}-read`}>
        {label ? `${label} read as ` : "read as "}
        <span className="font-mono text-ink-2">&ldquo;{c.read}&rdquo;</span>
        {c.conf !== null ? ` at ${fixed2(c.conf)}` : ""}
      </Note>
    );
  }
  if (c.quiet !== null) {
    out.push(
      <Note key={`${c.field}-quiet`} tone={asked ? "amber" : "plain"}>
        {label ? `${label} asked: ` : "asked: "}
        {c.quiet}
      </Note>
    );
  }
  if (c.settled !== null) {
    out.push(
      <Note key={`${c.field}-settled`} tone="settled">
        {label ? `${label} settled by ` : "settled by "}
        {c.settled}
      </Note>
    );
  }
  return out;
}

function CellState({ c, readOnly }: { c: CellView; readOnly: boolean }) {
  if (readOnly) return null;
  if (c.asked) {
    return (
      <Pill tone="amber">
        <TriangleAlert className="size-3" aria-hidden />
        Asked
      </Pill>
    );
  }
  if (c.settled !== null) {
    return (
      <Pill tone="neutral">
        <CheckCheck className="size-3" aria-hidden />
        Settled
      </Pill>
    );
  }
  return null;
}

function NameRow({ f, c, props }: { f: NameCell | "date"; c: CellView; props: CellsProps }) {
  const id = React.useId();
  const asked = c.asked && !props.readOnly;
  const options = f === "date" ? [] : nameOptions(props.v.photo.farm, f);
  const filedAs = c.typed !== null && c.value !== "" && c.value !== c.typed.trim();
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-x-2">
      <label htmlFor={`${id}-input`} className="pt-1.5 text-xs font-medium text-ink-2">
        {LABEL[f]}
      </label>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <input
            id={`${id}-input`}
            className={cn(inputClass, asked && AMBER_FIELD)}
            value={c.typed ?? c.value}
            list={options.length ? `${id}-names` : undefined}
            placeholder={f === "date" ? "d/mm/yyyy" : "blank"}
            autoComplete="off"
            spellCheck={false}
            readOnly={props.readOnly}
            aria-describedby={`${id}-notes`}
            onChange={(e) => props.onEdit(f, e.target.value)}
            onFocus={() => props.onFocusField(f)}
            onBlur={() => props.onFocusField(null)}
          />
          <CellState c={c} readOnly={props.readOnly} />
        </div>
        {options.length ? (
          <datalist id={`${id}-names`}>
            {options.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        ) : null}
        <ul id={`${id}-notes`} className="mt-1 space-y-0.5 empty:hidden">
          {filedAs ? (
            <Note>
              filed as <span className="font-medium text-ink-2">{c.value}</span>
            </Note>
          ) : null}
          {c.lines.map((fl) => (
            <WhyLine key={fl.why} flag={fl} asked={asked} />
          ))}
          {c.match !== null ? <Note>{c.match}</Note> : null}
          {cellNotes(c, asked)}
        </ul>
      </div>
    </div>
  );
}

function MeterInput({ c, props, describedBy }: { c: CellView; props: CellsProps; describedBy: string }) {
  const id = React.useId();
  const asked = c.asked && !props.readOnly;
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {LABEL[c.field] ?? c.field}
        {asked ? ", asked" : ""}
      </label>
      <input
        id={id}
        className={cn(inputClass, "min-w-[4.25rem] text-right", asked && cn(AMBER_FIELD, "pl-5"))}
        value={c.typed ?? c.value}
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        readOnly={props.readOnly}
        aria-describedby={describedBy}
        onChange={(e) => props.onEdit(c.field, e.target.value)}
        onFocus={() => props.onFocusField(c.field)}
        onBlur={() => props.onFocusField(null)}
      />
      {asked ? (
        <TriangleAlert
          className={cn("pointer-events-none absolute left-1.5 top-1/2 size-3 -translate-y-1/2", AMBER_TEXT)}
          aria-hidden
        />
      ) : null}
    </div>
  );
}

/** Finish less start for one meter, and whether the written total agrees, within production's 0.051. */
function Less({ less, agrees }: { less: number | null; agrees: boolean | null }) {
  if (less === null) return <span className="text-ink-3">none</span>;
  return (
    <span className="inline-flex flex-col items-end leading-tight">
      <span className="tnum font-mono text-ink">{String(less)}</span>
      {agrees === true ? (
        <span className="inline-flex items-center gap-0.5 text-[10.5px] text-pos">
          <Check className="size-3" aria-hidden />
          agrees
        </span>
      ) : agrees === false ? (
        <span className={cn("inline-flex items-center gap-0.5 text-[10.5px]", AMBER_TEXT)}>
          <X className="size-3" aria-hidden />
          not the total
        </span>
      ) : null}
    </span>
  );
}

function MeterGrid({ props }: { props: CellsProps }) {
  const { v } = props;
  const notesId = React.useId();
  const totals = meterTotals(v.rec);
  const views: Record<string, CellView> = {};
  for (const m of METERS) {
    for (const r of READINGS) {
      views[`${m}_${r}`] = cellView(v, `${m}_${r}`);
    }
  }
  const view = (f: string): CellView => views[f] ?? cellView(v, f);
  // Each Why line about the meters once, in meter order, each followed by its cells' own notes.
  const seen = new Set<string>();
  const notes: React.ReactNode[] = [];
  for (const m of METERS) {
    const fields = READINGS.map((r) => `${m}_${r}`);
    for (const fl of v.rec.flags) {
      if (seen.has(fl.why) || !fl.about.some((f) => fields.indexOf(f) >= 0)) continue;
      seen.add(fl.why);
      const asked = !props.readOnly && fl.about.some((f) => v.rec.needs_review.indexOf(f) >= 0);
      notes.push(<WhyLine key={fl.why} flag={fl} asked={asked} />);
    }
    for (const f of fields) {
      const c = view(f);
      notes.push(...cellNotes(c, c.asked && !props.readOnly, LABEL[f]));
    }
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <caption className="sr-only">
            The meters as the docket lays them out: the finish, start and written total of each, then finish less
            start, worked out as the log&rsquo;s formula will
          </caption>
          <thead>
            <tr>
              <td className={TH}>
                <span className="sr-only">Reading</span>
              </td>
              {METERS.map((m) => (
                <th key={m} scope="col" className={cn(TH, "px-1 text-right")}>
                  {METER_LABEL[m]?.name ?? m} <span className="normal-case tracking-normal">{METER_LABEL[m]?.unit}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {READINGS.map((r) => (
              <tr key={r}>
                <th scope="row" className="py-1 pl-2 pr-1 text-left text-xs font-medium text-ink-2">
                  {READING_LABEL[r]}
                </th>
                {METERS.map((m) => (
                  <td key={m} className="px-1 py-1">
                    <MeterInput c={view(`${m}_${r}`)} props={props} describedBy={notesId} />
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-line">
              <th scope="row" className="py-1.5 pl-2 pr-1 text-left text-[11px] font-normal leading-tight text-ink-3">
                Finish less start
              </th>
              {totals.map((t) => (
                <td key={t.meter} className="px-2 py-1.5 text-right align-top">
                  <Less less={t.less} agrees={t.agrees} />
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className="pl-2 pr-1">
                <span className="sr-only">Swap finish and start</span>
              </th>
              {METERS.map((m) => {
                const name = (METER_LABEL[m]?.name ?? m).toLowerCase();
                return (
                  <td key={m} className="px-1 pb-1.5 text-right">
                    <button
                      type="button"
                      onClick={() => props.onSwap(m)}
                      disabled={props.readOnly}
                      aria-label={`Swap ${name} finish and start`}
                      className={cn(
                        "inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] text-ink-2 hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-40",
                        FOCUS_RING
                      )}
                    >
                      <ArrowLeftRight className="size-3.5" aria-hidden />
                      Swap
                    </button>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
      <ul id={notesId} className="space-y-0.5 empty:hidden">
        {notes}
      </ul>
    </div>
  );
}

export default function Cells(props: CellsProps) {
  const { v } = props;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-2.5">
        {[...NAME_CELLS, "date" as const].map((f) => (
          <NameRow key={f} f={f} c={cellView(v, f)} props={props} />
        ))}
      </div>
      <MeterGrid props={props} />
    </div>
  );
}
