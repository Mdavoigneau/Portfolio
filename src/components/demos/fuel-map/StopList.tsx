/* The list beside the map: the eight cheapest stops all in, as production lists them, with the
   price, the detour and the all-in figure side by side so the two orders can be compared. */

import * as React from "react";
import { CircleAlert, Clock } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmt, LIST_SIZE, limitedHours, pumpVersusAllIn, tier, type Ranked } from "./logic";
import { FOCUS_RING, NetworkBadge, TABLE_WRAP, TD, TDR, TH, THR, TierMark } from "./controls";
import { ordinal } from "./format";

export interface StopListProps {
  title: string;
  ranked: readonly Ranked[];
  tiers: readonly [number, number];
  selectedId: string | null;
  onSelect: (id: string) => void;
  empty: string;
  /** with no GPS fix the phone ranks on price alone */
  locationOff: boolean;
}

export default function StopList({ title, ranked, tiers, selectedId, onSelect, empty, locationOff }: StopListProps) {
  const best = ranked[0]?.s;
  const trip = ranked[0]?.kind === "round trip" ? "Round trip" : "Detour";
  return (
    <div className="min-w-0">
      <h3 className="font-serif text-[15px] leading-tight text-ink">{title}</h3>
      <p role="status" className="mt-1 min-h-4 font-mono text-[11px] text-ink-2">
        {best ? `Best: ${best.name} (${best.supplier}) · ${fmt(best.prices.diesel)}` : ""}
      </p>

      <div className={cn(TABLE_WRAP, "mt-2")}>
        <table className="w-full min-w-[17.5rem] border-collapse text-xs">
          <caption className="sr-only">
            {title}: the {LIST_SIZE} cheapest stops all in, with each one&rsquo;s price after discount, its {trip.toLowerCase()} and its all-in price in c/L
          </caption>
          <thead>
            <tr className="bg-elevated">
              <th scope="col" className={cn(TH, "w-6")}>
                #
              </th>
              <th scope="col" className={TH}>
                Station
              </th>
              <th scope="col" className={THR}>
                Price
              </th>
              <th scope="col" className={cn(THR, "whitespace-normal")}>
                {trip}
              </th>
              <th scope="col" className={THR}>
                All in
              </th>
            </tr>
          </thead>
          <tbody>
            {ranked.slice(0, LIST_SIZE).map((r, i) => {
              const selected = r.s.id === selectedId;
              const hours = limitedHours(r.s);
              return (
                <tr key={r.s.id} className={cn("border-t border-line", selected && "bg-brand-tint/60")}>
                  <td className={cn(TD, "font-mono text-ink-3")}>{i + 1}</td>
                  <td className={cn(TD, "min-w-0")}>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onSelect(r.s.id)}
                        className={cn(
                          "rounded-sm text-left font-medium leading-snug text-ink underline decoration-line-strong underline-offset-2 hover:decoration-brand-600",
                          FOCUS_RING
                        )}
                      >
                        {r.s.name}
                      </button>
                      <NetworkBadge network={r.s.network} label={r.s.supplier} />
                    </div>
                    {r.note || hours ? (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] leading-snug text-ink-3">
                        {r.note ? <span>{r.note}</span> : null}
                        {hours ? (
                          <span className="inline-flex items-center gap-1">
                            <Clock aria-hidden className="size-3" /> Open {hours}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    {r.s.check ? (
                      <div className="mt-0.5 flex items-center gap-1 text-[10.5px] font-medium text-neg">
                        <CircleAlert aria-hidden className="size-3" /> Location not confirmed: call first
                      </div>
                    ) : null}
                  </td>
                  <td className={TDR}>
                    <div className="text-ink">{fmt(r.s.prices.diesel)}</div>
                    <TierMark tier={tier(r.s, tiers)} />
                  </td>
                  <td className={cn(TDR, "text-ink-2")}>{r.kind ? `${Math.round(r.detour)} km` : "none"}</td>
                  <td className={TDR}>
                    <div className="font-semibold text-ink">{fmt(r.cost)}</div>
                    {r.extra >= 0.1 ? <div className="text-[10px] text-ink-3">+{fmt(r.extra)}</div> : null}
                  </td>
                </tr>
              );
            })}
            {ranked.length === 0 ? (
              <tr className="border-t border-line">
                <td colSpan={5} className="px-3 py-6 text-center text-xs text-ink-3">
                  {empty}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <PumpNote ranked={ranked} locationOff={locationOff} />
    </div>
  );
}

/** The line under the list: what the detour did to the station cheapest at the pump. */
function PumpNote({ ranked, locationOff }: { ranked: readonly Ranked[]; locationOff: boolean }) {
  const pv = pumpVersusAllIn(ranked);
  let text: React.ReactNode = null;
  if (locationOff) {
    text = "Location off: the stations in view are ranked on price alone, as the phone does without a GPS fix.";
  } else if (pv && pv.cheapest === pv.first) {
    const c = pv.cheapest;
    text = (
      <>
        <b className="font-semibold text-ink">{c.s.name}</b> is the cheapest at the pump, and even with its {Math.round(c.detour)} km{" "}
        {c.kind ?? "detour"} it is still the cheapest all in.
      </>
    );
  } else if (pv) {
    const { first, cheapest } = pv;
    const place = ranked.indexOf(cheapest) + 1;
    text = (
      <>
        <b className="font-semibold text-ink">{cheapest.s.name}</b> is {fmt(first.s.prices.diesel - cheapest.s.prices.diesel)} c/L cheaper at
        the pump than <b className="font-semibold text-ink">{first.s.name}</b>, but its {Math.round(cheapest.detour)} km {cheapest.kind ?? "detour"}{" "}
        adds {fmt(cheapest.extra)} c/L against {fmt(first.extra)}, so it ranks {ordinal(place)}.
        {cheapest.kind === "detour"
          ? " A bigger fill spreads the detour over more litres; lower fuel use or cheaper driver time shrinks it."
          : ""}
      </>
    );
  }
  return text ? <p className="mt-2 text-[11.5px] leading-relaxed text-ink-2">{text}</p> : null;
}
