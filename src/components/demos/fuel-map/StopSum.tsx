/* Under the map: the all-in sum for one stop, worked line by line, and the links that hand the
   stop to a map app. */

import { CircleAlert, Clock, ExternalLink } from "lucide-react";
import { cn } from "@/lib/cn";
import { CARD, CARD_SETTINGS, CLASS_LABEL, NOW, SOURCES } from "./data";
import {
  appLinks,
  dayMonth,
  detourParts,
  fmt,
  limitedHours,
  pumpFrom,
  tier,
  type AppLinks,
  type DieselStation,
  type Network,
  type Ranked,
  type Truck,
} from "./logic";
import { CalcRow, FOCUS_RING, NetworkBadge, Panel, SectionLabel, selectClass, TierMark } from "./controls";
import { feedTime, money, perLitre, three, two } from "./format";

export type App = keyof AppLinks;
const APPS: { id: App; label: string }[] = [
  { id: "google", label: "Google Maps" },
  { id: "apple", label: "Apple Maps" },
  { id: "waze", label: "Waze" },
];

const GROUPS: { network: Network; label: string }[] = [
  { network: "A", label: "Supplier A" },
  { network: "B", label: "Supplier B" },
  { network: "card", label: "Fuel card" },
];

export interface StopSumProps {
  station: DieselStation;
  /** the station's row in the current ranking, if it is ranked */
  row: Ranked | null;
  /** why it is not ranked, when it isn't */
  unranked: string;
  truck: Truck;
  tiers: readonly [number, number];
  stations: readonly DieselStation[];
  onSelect: (id: string) => void;
  app: App | null;
  onApp: (app: App) => void;
  idPrefix: string;
}

export default function StopSum({ station: s, row, unranked, truck, tiers, stations, onSelect, app, onApp, idPrefix }: StopSumProps) {
  const site = s.network === "card" ? CARD.find((c) => c.id === s.id) : undefined;
  const pump = site ? pumpFrom(site.feed, NOW) : null;
  const source = SOURCES.find((src) => src.supplier === s.supplier);
  const hours = limitedHours(s);
  const parts = row && row.kind ? detourParts(s, row.detour, truck) : null;
  const straight = row ? row.detour / 2 / truck.roadFactor : 0;
  const links = appLinks(s);

  return (
    <div className="grid gap-4 @xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <Panel className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
          <SectionLabel className="mb-0">The sum for one stop</SectionLabel>
          <div className="w-full max-w-[15rem]">
            <label htmlFor={`${idPrefix}-station`} className="sr-only">
              Station
            </label>
            <select id={`${idPrefix}-station`} value={s.id} onChange={(e) => onSelect(e.target.value)} className={selectClass}>
              {GROUPS.map((g) => (
                <optgroup key={g.network} label={g.label}>
                  {stations
                    .filter((o) => o.network === g.network)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}, {fmt(o.prices.diesel)}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-serif text-[15px] leading-tight text-ink">{s.name}</span>
          <NetworkBadge network={s.network} label={s.supplier} />
          <TierMark tier={tier(s, tiers)} long />
        </div>
        {hours ? (
          <div className="mt-1 flex items-center gap-1 text-[11px] text-ink-3">
            <Clock aria-hidden className="size-3" /> Open {hours}
          </div>
        ) : null}
        {s.check ? (
          <div className="mt-1.5 flex items-start gap-1.5 rounded-md bg-neg/10 px-2 py-1.5 text-[11px] leading-snug text-neg">
            <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
            <span>
              <b className="font-semibold">Location not confirmed.</b> {s.check}
            </span>
          </div>
        ) : null}

        <div className="mt-2.5">
          {site && pump ? (
            <>
              <CalcRow
                label={`Pump price in the feed${pump.premiumDiesel ? ", premium diesel (all it sells)" : ""}, ${feedTime(pump.at)}`}
                value={fmt(pump.diesel ?? 0)}
              />
              <CalcRow op="−" label={`${CLASS_LABEL[site.class]} class discount on the card`} value={fmt(CARD_SETTINGS.rates[site.class].diesel)} />
              <CalcRow op="=" label="Price on the map, to 0.1 c" value={fmt(s.prices.diesel)} />
            </>
          ) : (
            <CalcRow
              label={`Price in ${s.supplier}'s file of ${source ? dayMonth(source.asOf) : "this week"}, a contract price with no class discount`}
              value={fmt(s.prices.diesel)}
            />
          )}

          {row && parts ? (
            <>
              <div className="mt-2 mb-0.5 font-mono text-[10.5px] leading-relaxed text-ink-3">
                {row.kind === "detour"
                  ? `Detour: 2 × ${three(straight)} km off the route × ${truck.roadFactor} for roads = ${three(row.detour)} km`
                  : `Round trip: 2 × ${three(straight)} km away × ${truck.roadFactor} for roads = ${three(row.detour)} km`}
              </div>
              <CalcRow
                op="+"
                label={`Fuel: ${three(row.detour)} km × ${truck.litresPer100km} L/100 km × ${perLitre(s.prices.diesel)}/L = ${money(parts.fuelDollars)}, over ${truck.fillLitres} L`}
                value={two(parts.fuelCpl)}
              />
              <CalcRow
                op="+"
                label={`Driver time: ${three(row.detour)} km ÷ ${truck.kmh} km/h × $${truck.driverPerHour}/h = ${money(parts.timeDollars)}, over ${truck.fillLitres} L`}
                value={two(parts.timeCpl)}
              />
              <CalcRow op="=" label="All in, c/L" value={two(row.cost)} strong />
            </>
          ) : row ? (
            <CalcRow op="=" label="All in, c/L: ranked on price alone" value={fmt(row.cost)} strong />
          ) : (
            <p className="mt-2 font-mono text-[10.5px] leading-relaxed text-ink-3">{unranked}</p>
          )}
        </div>

        {row && row.kind === "detour" ? (
          <p className="mt-2 font-mono text-[10.5px] leading-relaxed text-ink-3">
            As the phone says it: {row.note}. Detour ~{Math.round(row.detour)} km, adds {fmt(row.extra)} c/L (over {truck.fillLitres} L).
          </p>
        ) : null}
        {site ? (
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
            The phone is sent {fmt(s.prices.diesel)} alone: the pump price and the discount stay on the server.
          </p>
        ) : null}
      </Panel>

      <Panel className="min-w-0">
        <SectionLabel>Hand off to a map app</SectionLabel>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Show the link for ${s.name}`}>
          {APPS.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={app === a.id}
              onClick={() => onApp(a.id)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                FOCUS_RING,
                app === a.id ? "border-brand-line bg-brand-tint text-brand-700" : "border-line-strong bg-surface text-ink hover:bg-sunken"
              )}
            >
              <ExternalLink aria-hidden className="size-3.5" />
              {a.label}
            </button>
          ))}
        </div>
        <div role="status" className="mt-2.5">
          {app ? (
            <>
              <code className="block break-all rounded-md border border-line bg-surface px-2 py-1.5 font-mono text-[10.5px] leading-relaxed text-ink-2">
                {links[app]}
              </code>
              <p className="mt-1.5 text-[11px] leading-relaxed text-ink-3">
                The link a driver&rsquo;s tap opens. Shown here, not opened: the region is invented.
              </p>
            </>
          ) : (
            <p className="text-[11px] leading-relaxed text-ink-3">
              In production each stop opens in the driver&rsquo;s map app for opening hours and directions. Pick one to see the link
              for {s.name}.
            </p>
          )}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
          {s.network === "card" && s.listing
            ? "A fuel-card site opens as a search for its listing and address, so the app shows its own page."
            : s.listing
              ? "It opens at its listing's name and address, with the pin as a hint."
              : "It opens at the pin, named by supplier and station."}
        </p>
      </Panel>
    </div>
  );
}
