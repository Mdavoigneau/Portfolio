/* One docket at the desk: the photo beside its 13 cells, and the buttons that send it on. Confirm
   hands the docket to production's writeDocket, which writes it into the farm's Hectare Log below;
   Ignore takes it off Dockets To Check; the ghost button sends it to writeDocket with nobody's
   Confirm, to show that it is refused. A docket already in the log is shown as filed. */

import { Check, EyeOff, Info, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import DocketPhoto from "./DocketPhoto";
import Cells from "./Cells";
import { askedFields, docketLines, type Answer, type Reviewed, type Status } from "./review";
import { AMBER_TEXT, BTN, Pill, WriteLine } from "./controls";

/** A docket's place in Dockets To Check, as a pill: word and icon, not colour alone. */
export function DocketState({ v, status }: { v: Reviewed; status: Status }) {
  if (status.kind === "written") {
    return (
      <Pill tone="done">
        <Check className="size-3" aria-hidden />
        written, row {status.row}
      </Pill>
    );
  }
  if (status.kind === "ignored") {
    return <Pill tone="neutral">ignored</Pill>;
  }
  const n = askedFields(v).length;
  return n ? (
    <Pill tone="amber">
      <TriangleAlert className="size-3" aria-hidden />
      {n} to check
    </Pill>
  ) : (
    <Pill tone="brand">
      <Check className="size-3" aria-hidden />
      nothing to check
    </Pill>
  );
}

export interface CheckerProps {
  v: Reviewed;
  status: Status;
  answer: Answer | undefined;
  /** The cell being edited, boxed on the photo. */
  active: string | null;
  onEdit: (field: string, text: string) => void;
  onSwap: (meter: string) => void;
  onFocusField: (field: string | null) => void;
  onConfirm: () => void;
  onWriteUnconfirmed: () => void;
  onIgnore: () => void;
}

export default function Checker(props: CheckerProps) {
  const { v, status } = props;
  const written = status.kind === "written";
  const asked = askedFields(v);
  const lines = docketLines(v);
  const against = v.rec.checked_against;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="font-mono text-[10.5px] text-ink-3">
          Docket {v.row.Title} · {v.photo.farm} folder ·{" "}
          {against ? `checked against docket ${against}` : "no earlier docket of this machine"}
        </div>
        <DocketState v={v} status={status} />
      </div>

      {lines.length ? (
        <ul className="space-y-1 rounded-lg border border-line bg-sunken px-3 py-2">
          {lines.map((fl) => (
            <li key={fl.why} className="flex items-start gap-1.5 font-mono text-[10.5px] leading-snug text-ink-2">
              <Info className="mt-px size-3 shrink-0" aria-hidden />
              <span>{fl.why}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <DocketPhoto photo={v.photo} asked={written ? [] : asked} active={props.active} />
        <Cells
          v={v}
          readOnly={written}
          onEdit={props.onEdit}
          onSwap={props.onSwap}
          onFocusField={props.onFocusField}
        />
      </div>

      <div className="flex flex-col gap-2 border-t border-line pt-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="status" className="min-h-5 text-xs">
          {written ? null : asked.length ? (
            <span className={cn("inline-flex items-center gap-1.5", AMBER_TEXT)}>
              <TriangleAlert className="size-3.5" aria-hidden />
              {asked.length === 1 ? "1 cell to check" : `${asked.length} cells to check`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-pos">
              <Check className="size-3.5" aria-hidden />
              Nothing to check
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" className={BTN} onClick={props.onWriteUnconfirmed}>
            Write without Confirm
          </Button>
          {written ? null : (
            <Button variant="outline" className={BTN} onClick={props.onIgnore}>
              <EyeOff aria-hidden />
              Ignore
            </Button>
          )}
          <Button className={BTN} onClick={props.onConfirm}>
            <Check aria-hidden />
            Confirm
          </Button>
        </div>
      </div>

      <WriteLine result={props.answer?.result} seq={props.answer?.seq ?? 0} />
    </div>
  );
}
