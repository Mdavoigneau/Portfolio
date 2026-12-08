/* The truck a detour is costed for. Production fixes these in its TRUCK constant; here the fill,
   the fuel use and the driver's rate are sliders, so the ranking beside them re-runs live. */

import { TRUCK, type Truck } from "./logic";
import { Panel, SectionLabel, Slider } from "./controls";
import { thousands } from "./format";

export default function TruckPanel({
  truck,
  onChange,
  idPrefix,
}: {
  truck: Truck;
  onChange: (update: (t: Truck) => Truck) => void;
  idPrefix: string;
}) {
  return (
    <Panel className="@container">
      <SectionLabel>The truck a detour is costed for</SectionLabel>
      <div className="grid gap-3.5 @md:grid-cols-3 @md:gap-4">
        <Slider
          id={`${idPrefix}-fill`}
          label="Fill at the stop"
          value={truck.fillLitres}
          min={200}
          max={1600}
          step={50}
          shown={`${thousands(truck.fillLitres)} L`}
          spoken={`${truck.fillLitres} litres`}
          note={`production: ${thousands(TRUCK.fillLitres)} L`}
          onChange={(v) => onChange((t) => ({ ...t, fillLitres: v }))}
        />
        <Slider
          id={`${idPrefix}-burn`}
          label="Fuel use"
          value={truck.litresPer100km}
          min={20}
          max={70}
          step={1}
          shown={`${truck.litresPer100km} L/100 km`}
          spoken={`${truck.litresPer100km} litres per 100 kilometres`}
          note={`production: ${TRUCK.litresPer100km} L/100 km`}
          onChange={(v) => onChange((t) => ({ ...t, litresPer100km: v }))}
        />
        <Slider
          id={`${idPrefix}-driver`}
          label="Driver time"
          value={truck.driverPerHour}
          min={0}
          max={100}
          step={5}
          shown={`$${truck.driverPerHour}/h`}
          spoken={`${truck.driverPerHour} dollars an hour`}
          note={`production: $${TRUCK.driverPerHour}/h`}
          onChange={(v) => onChange((t) => ({ ...t, driverPerHour: v }))}
        />
      </div>
      <p className="mt-3 font-mono text-[10px] leading-relaxed text-ink-3">
        Fixed, as in production: {TRUCK.kmh} km/h on a detour, roads {TRUCK.roadFactor} × the straight line.
      </p>
    </Panel>
  );
}
