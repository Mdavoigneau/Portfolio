/* The boxes above the map. Production has a From box (blank means the GPS fix) and a To box
   with place search; here both pick from the invented towns. With no destination the phone
   ranks whatever the map shows, so that mode picks a view instead. */

import { ArrowLeftRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { PLACES, TOWNS, type TownId } from "./data";
import { VIEWS, type ViewId } from "./view";
import { FOCUS_RING, SelectField } from "./controls";

const placeOptions = (skip?: TownId) =>
  PLACES.filter((p) => p !== skip).map((p) => (
    <option key={p} value={p}>
      {TOWNS[p].name}
    </option>
  ));

export function RouteForm({
  from,
  to,
  onFrom,
  onTo,
  onSwap,
  idPrefix,
}: {
  from: TownId;
  to: TownId;
  onFrom: (t: TownId) => void;
  onTo: (t: TownId) => void;
  onSwap: () => void;
  idPrefix: string;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 @lg:max-w-[30rem]">
      <SelectField id={`${idPrefix}-from`} label="From, where you are" value={from} onChange={(v) => onFrom(v as TownId)}>
        {placeOptions()}
      </SelectField>
      <button
        type="button"
        onClick={onSwap}
        aria-label="Swap from and to"
        title="Swap from and to"
        className={cn("grid size-8 place-items-center rounded-md border border-line-strong bg-surface text-ink-2 hover:bg-sunken", FOCUS_RING)}
      >
        <ArrowLeftRight aria-hidden className="size-3.5" />
      </button>
      <SelectField id={`${idPrefix}-to`} label="To" value={to} onChange={(v) => onTo(v as TownId)}>
        {placeOptions(from)}
      </SelectField>
    </div>
  );
}

export function AreaForm({
  from,
  view,
  located,
  onFrom,
  onView,
  onLocated,
  idPrefix,
}: {
  from: TownId;
  view: ViewId;
  located: boolean;
  onFrom: (t: TownId) => void;
  onView: (v: ViewId) => void;
  onLocated: (on: boolean) => void;
  idPrefix: string;
}) {
  return (
    <div className="grid items-end gap-2 @lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] @lg:gap-3">
      <SelectField id={`${idPrefix}-me`} label="You are at" value={from} onChange={(v) => onFrom(v as TownId)}>
        {placeOptions()}
      </SelectField>
      <SelectField id={`${idPrefix}-view`} label="The map shows" value={view} onChange={(v) => onView(v as ViewId)}>
        {VIEWS.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </SelectField>
      <label className="flex h-8 items-center gap-2 text-xs text-ink">
        <input
          type="checkbox"
          checked={located}
          onChange={(e) => onLocated(e.target.checked)}
          className={cn("size-3.5 accent-brand", FOCUS_RING)}
        />
        The phone knows where I am
      </label>
    </div>
  );
}
