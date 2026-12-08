/**
 * The diesel map for an agricultural group's truck drivers, on an invented region:
 *   pick where you are and where you are going, and the stops within 15 km of the route are
 *   ranked by what they really cost: the price after discount, plus the detour;
 *   with no destination, the stations in view are ranked instead;
 *   the fuel-card tab shows how the card's prices get onto the map.
 *
 * ./logic.ts ports the production rules; ./data.ts is the invented region; ./view.ts frames the
 * map. This file holds the state and puts the pieces together.
 */

import * as React from "react";
import { Fuel, LocateFixed, RotateCcw, Route } from "lucide-react";
import { Button } from "@/components/ui/button";
import { at, CARD, CARD_SETTINGS, CONTRACT, NOW, routePoints, SOURCES, TODAY, TOWNS, type TownId } from "./data";
import {
  CORRIDOR_KM,
  lengthKm,
  mapStations,
  OLDEST_PRICE_DAYS,
  rankAlong,
  rankInView,
  showSources,
  tiersOf,
  TRUCK,
  type Truck,
} from "./logic";
import { boundsOf, fitRoute, viewBox, VIEWS, type ViewId } from "./view";
import { BTN, Tabs, type TabDef } from "./controls";
import { AreaForm, RouteForm } from "./TripForm";
import MapView, { MapLegend } from "./MapView";
import TruckPanel from "./TruckPanel";
import StopList from "./StopList";
import StopSum, { type App } from "./StopSum";
import FeedTab from "./FeedTab";

/** What the phone is sent this morning: every station with a diesel price, and the price thirds. */
const STATIONS = mapStations(CONTRACT, CARD, CARD_SETTINGS, NOW);
const TIERS = tiersOf(STATIONS);
const SOURCE_LINE = showSources(SOURCES, NOW);

type Mode = "route" | "area" | "feed";
const TABS: TabDef<Mode>[] = [
  { id: "route", label: "Along a route", icon: <Route /> },
  { id: "area", label: "In this area", icon: <LocateFixed /> },
  { id: "feed", label: "Fuel-card prices", icon: <Fuel /> },
];

const START = { mode: "route" as Mode, from: "tarrowin" as TownId, to: "harlow" as TownId, view: "around" as ViewId };

export default function FuelMapDemo() {
  const id = React.useId();
  const [mode, setMode] = React.useState<Mode>(START.mode);
  const [from, setFrom] = React.useState<TownId>(START.from);
  const [to, setTo] = React.useState<TownId>(START.to);
  const [view, setView] = React.useState<ViewId>(START.view);
  const [located, setLocated] = React.useState(true);
  const [truck, setTruck] = React.useState<Truck>(TRUCK);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [app, setApp] = React.useState<App | null>(null);

  const trip = React.useMemo(() => {
    const pts = routePoints(from, to);
    return { key: `${from}>${to}`, pts, km: lengthKm(pts), box: fitRoute(pts) };
  }, [from, to]);
  const me = React.useMemo(() => at(TOWNS[from].x, TOWNS[from].y), [from]);
  const area = viewBox(view, from);

  // The one ranking on screen: along the route, or of what is in view.
  const ranked = React.useMemo(
    () =>
      mode === "route"
        ? rankAlong(trip.pts, STATIONS, truck)
        : rankInView(boundsOf(viewBox(view, from)), located ? me : null, STATIONS, truck),
    [mode, trip, view, from, me, located, truck]
  );

  const selectedId = picked ?? ranked[0]?.s.id ?? STATIONS[0]?.id;
  const selected = STATIONS.find((s) => s.id === selectedId);
  const row = ranked.find((r) => r.s.id === selectedId) ?? null;

  /** A new question starts from its best answer. */
  function fresh<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setPicked(null);
    };
  }
  function changeFrom(next: TownId) {
    if (next === to) setTo(from);
    setFrom(next);
    setPicked(null);
  }
  function swap() {
    setFrom(to);
    setTo(from);
    setPicked(null);
  }
  function reset() {
    setMode(START.mode);
    setFrom(START.from);
    setTo(START.to);
    setView(START.view);
    setLocated(true);
    setTruck(TRUCK);
    setPicked(null);
    setApp(null);
  }

  const onRoute = mode === "route";
  const viewLabel = VIEWS.find((v) => v.id === view)?.label.toLowerCase() ?? "the view";

  return (
    <div className="@container flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-serif text-lg leading-tight text-ink">Where should I fill up on the way?</div>
          <div className="mt-0.5 font-mono text-[10.5px] text-ink-3">
            {TODAY} · {STATIONS.length} diesel stations, three networks · an invented region
          </div>
        </div>
        <Button variant="ghost" className={BTN} onClick={reset}>
          <RotateCcw aria-hidden />
          Reset the map
        </Button>
      </div>

      <p className="-mt-2 font-mono text-[10.5px] leading-relaxed text-ink-3">
        Prices in c/L after the group&rsquo;s discount:{" "}
        {SOURCE_LINE.map((src, i) => (
          <React.Fragment key={src.supplier}>
            {i > 0 ? " · " : ""}
            <span className={src.stale ? "text-neg" : undefined} title={src.stale ? "More than 3 days old" : undefined}>
              {src.supplier} {src.label}
              {src.stale ? " (old)" : ""}
            </span>
          </React.Fragment>
        ))}
      </p>

      <Tabs tabs={TABS} value={mode} onChange={fresh(setMode)} idPrefix={id} label="Fuel map views" />

      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${mode}`} className="flex flex-col gap-4">
        {mode === "feed" ? (
          <FeedTab />
        ) : (
          <>
            {onRoute ? (
              <RouteForm from={from} to={to} onFrom={changeFrom} onTo={fresh(setTo)} onSwap={swap} idPrefix={id} />
            ) : (
              <AreaForm
                from={from}
                view={view}
                located={located}
                onFrom={changeFrom}
                onView={fresh(setView)}
                onLocated={fresh(setLocated)}
                idPrefix={id}
              />
            )}

            <div className="grid gap-4 @2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <div className="flex min-w-0 flex-col gap-4">
                <div>
                  <MapView
                    box={onRoute ? trip.box : area}
                    stations={STATIONS}
                    tiers={TIERS}
                    ranked={ranked}
                    route={onRoute ? { key: trip.key, pts: trip.pts } : null}
                    me={onRoute || located ? me : null}
                    home={onRoute || located ? from : null}
                    destination={onRoute ? to : null}
                    selectedId={selectedId ?? null}
                    onSelect={setPicked}
                    label={
                      onRoute
                        ? `Map of the invented region: the route from ${TOWNS[from].name} to ${TOWNS[to].name}, with ${ranked.length} stations within ${CORRIDOR_KM} km of it`
                        : `Map of the invented region, ${viewLabel}, with ${ranked.length} stations in view`
                    }
                  />
                  <MapLegend showRoute={onRoute} showMe={onRoute || located} />
                </div>
                <TruckPanel truck={truck} onChange={setTruck} idPrefix={id} />
              </div>
              <StopList
                title={onRoute ? `Along your route · ${Math.round(trip.km)} km` : "Cheapest diesel in this area"}
                ranked={ranked}
                tiers={TIERS}
                selectedId={selectedId ?? null}
                onSelect={setPicked}
                empty={onRoute ? `No stations within ${CORRIDOR_KM} km of this route.` : "No stations in view. Pick a wider view."}
                locationOff={!onRoute && !located}
              />
            </div>

            {selected ? (
              <StopSum
                station={selected}
                row={row}
                unranked={onRoute ? `More than ${CORRIDOR_KM} km off this route, so it is not ranked.` : "Outside this view, so it is not ranked."}
                truck={truck}
                tiers={TIERS}
                stations={STATIONS}
                onSelect={setPicked}
                app={app}
                onApp={setApp}
                idPrefix={id}
              />
            ) : null}
          </>
        )}
      </div>

      <p className="font-mono text-[11px] leading-relaxed text-ink-3">
        Synthetic towns, roads, stations, suppliers and prices throughout, on a region set out at sea so no point is a real place, with
        the day fixed at {TODAY}. Ported from the production code: allIn (the price after discount plus the detour&rsquo;s fuel and
        driver time, spread over the fill), the haversine km, closest (each station projected onto the route&rsquo;s segments),
        rankAlong (the {CORRIDOR_KM} km corridor, with a detour of twice the distance off the route times 1.3), rankInView (the round
        trip from the driver, or price alone with no GPS fix), the price thirds behind the pin colours, the list of eight, the hand-off
        links, the 3-day flag on an old price file, and from the fuel-card module pumpFrom (above 30 and below 700 c/L, a price
        unchanged for {OLDEST_PRICE_DAYS} days is stale, premium diesel standing in) and the card price (the pump price less the class
        discount, to 0.1 c). Simulated: the map is hand-drawn SVG where production draws MapLibre vector tiles, the routes are polylines
        worked out in advance where production asks a routing service, the driver&rsquo;s position is picked rather than read from GPS,
        and the price feed is one fixed snapshot. Left out: place search, tap-to-call, other fuels, the upload page and its emailed
        links, the card&rsquo;s site list, and the 15-minute refresh from the state feeds.
      </p>
    </div>
  );
}
