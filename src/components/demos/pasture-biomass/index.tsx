/* Scrub the season: an invented station's paddocks through a dry season into
   the first storms of the wet, one satellite pass at a time, as the prototype
   pipeline reports them, with a forage budget on the selected paddock.
   Composition only: the production rules are in logic.ts, the invented
   station and its passes in data.ts, the season worked out in season.ts. */

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { PADDOCKS, PASS_EVERY_DAYS, STATION_NAME, TODAY } from "./data";
import { fmtDate, fmtHa } from "./format";
import {
  DEFAULT_PADDOCK,
  LAST_INDEX,
  PADDOCKS_BY_NAME,
  STATION_HA,
  cloudsAt,
  signalCounts,
  stationAt,
  viewAt,
} from "./season";
import { BTN, FOCUS_RING, Tabs, fieldClass, type TabDef } from "./controls";
import UncalibratedBanner from "./UncalibratedBanner";
import Scrubber from "./Scrubber";
import StationMap from "./StationMap";
import PaddockPanel from "./PaddockPanel";
import BudgetPanel, { BUDGET_START, type BudgetForm } from "./BudgetPanel";
import PaddockTable from "./PaddockTable";

type TabId = "paddock" | "budget" | "all";

const TABS: readonly TabDef<TabId>[] = [
  { id: "paddock", label: "Paddock" },
  { id: "budget", label: "Forage budget" },
  { id: "all", label: "All paddocks" },
];

export default function PastureBiomass() {
  const [index, setIndex] = React.useState(LAST_INDEX);
  const [paddockId, setPaddockId] = React.useState(DEFAULT_PADDOCK);
  const [tab, setTab] = React.useState<TabId>("paddock");
  const [budget, setBudget] = React.useState<BudgetForm>(BUDGET_START);
  const [showCloud, setShowCloud] = React.useState(true);
  const ids = React.useId();

  const station = React.useMemo(() => stationAt(index), [index]);
  const selected = React.useMemo(() => viewAt(paddockId, index), [paddockId, index]);

  function reset() {
    setIndex(LAST_INDEX);
    setPaddockId(DEFAULT_PADDOCK);
    setTab("paddock");
    setBudget(BUDGET_START);
    setShowCloud(true);
  }

  function openPaddock(id: string) {
    setPaddockId(id);
    setTab("paddock");
  }

  return (
    <div className="@container flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-serif text-lg leading-tight text-ink">{STATION_NAME}</div>
          <div className="mt-0.5 font-mono text-[10.5px] text-ink-3">
            {PADDOCKS.length} paddocks · {fmtHa(STATION_HA)} ha · a Sentinel-2 pass every {PASS_EVERY_DAYS} days ·
            built from public sources
          </div>
        </div>
        <Button variant="ghost" className={BTN} onClick={reset}>
          <RotateCcw aria-hidden />
          Reset the season
        </Button>
      </div>

      <UncalibratedBanner />

      <Scrubber index={index} onIndex={setIndex} signals={signalCounts(station)} />

      <div className="grid gap-4 @2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <StationMap
          station={station}
          selected={selected}
          onSelect={setPaddockId}
          clouds={cloudsAt(index)}
          showCloud={showCloud}
          onShowCloud={setShowCloud}
        />

        <div className="@container flex min-w-0 flex-col gap-3">
          <label htmlFor={`${ids}-paddock`} className="flex flex-col gap-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-ink-3">Paddock</span>
            <select
              id={`${ids}-paddock`}
              value={paddockId}
              onChange={(e) => setPaddockId(e.target.value)}
              className={fieldClass}
            >
              {PADDOCKS_BY_NAME.map((p) => (
                <option key={p.paddockId} value={p.paddockId}>
                  {p.paddockName}, {fmtHa(p.areaHa)} ha
                </option>
              ))}
            </select>
          </label>

          <Tabs tabs={TABS} value={tab} onChange={setTab} label="What to show" idBase={ids} />

          <div
            role="tabpanel"
            id={`${ids}-panel`}
            aria-labelledby={`${ids}-tab-${tab}`}
            tabIndex={0}
            className={cn("rounded-sm", FOCUS_RING)}
          >
            {tab === "paddock" ? <PaddockPanel view={selected} index={index} onIndex={setIndex} /> : null}
            {tab === "budget" ? <BudgetPanel view={selected} form={budget} onForm={setBudget} /> : null}
            {tab === "all" ? <PaddockTable station={station} selectedId={paddockId} onOpen={openPaddock} /> : null}
          </div>
        </div>
      </div>

      <p className="font-mono text-[11px] leading-relaxed text-ink-3">
        Synthetic station, paddocks, passes and cloud throughout, with the day fixed at {fmtDate(TODAY)}. Ported from
        the prototype&rsquo;s code, not imitated: smooth() with its 15 and 45 day windows and 10% seen rule, the
        weighted line across gaps clipped to 0.75 to 1.25 times the range seen, the good, low and poor signal and the
        5 kg DM/ha a day trend rule; Python&rsquo;s rounding; the cover proxy, capped at 6,000 kg, and the green and
        dead split; the twelve map classes; dropping a pass under 5% clear, with a lead-in of earlier passes; and the
        forage budget&rsquo;s rows and outcomes with their toFixed rounding, quirks kept, such as growth counted twice
        in grazing days. Every smoothed figure on this season matches the production Python value for
        value, and the budget matches it on its reference cases and on 4,000 random budgets. Simulated: the ground
        cover is invented, one green, dead and bare split per paddock per pass, where production runs a fractional
        cover model on every clear pixel and takes the median; cloud is drawn as shapes and counted on a 150 m grid.
        Left out: fetching and masking the imagery, the cover model itself, the haze check, calibration against field
        cuts, composites and change maps, and the unpalatable share, held at 0%. The map and the season chart are
        hand-drawn SVG in the site&rsquo;s colours; production draws its map with Leaflet and its own colour ramp.
      </p>
    </div>
  );
}
