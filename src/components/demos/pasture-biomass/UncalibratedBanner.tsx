/* The warning production carries while the biomass model is the placeholder:
   the model names itself UNCALIBRATED and reports calibrated: false, so the
   kilograms are a stand-in. It goes away once a calibrated model is loaded. */

import { TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { TSDM_MODEL } from "./logic";
import { fmtInt } from "./format";
import { AMBER_BG, AMBER_BORDER, AMBER_TEXT } from "./controls";

/** What the proxy reads for a paddock half covered, green and dead alike: 800. */
const HALF_COVER = TSDM_MODEL.predict({ bare: 50, green: 25, dead: 25 });

export default function UncalibratedBanner() {
  if (TSDM_MODEL.calibrated) return null;
  return (
    <div role="note" className={cn("flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5", AMBER_BG, AMBER_BORDER)}>
      <TriangleAlert className={cn("mt-0.5 size-4 shrink-0", AMBER_TEXT)} aria-hidden />
      <div className="min-w-0 text-xs leading-relaxed text-ink-2">
        <span className={cn("font-semibold", AMBER_TEXT)}>Uncalibrated biomass.</span> The kilograms come from a
        placeholder curve on ground cover, where half cover reads as {fmtInt(HALF_COVER)} kg DM/ha, until field cuts
        calibrate it. Compare paddock with paddock and pass with pass rather than trusting a figure to the kilogram.
        The forage budget arithmetic is the verified part.
        <div className="mt-1 font-mono text-[10.5px] text-ink-3">model: {TSDM_MODEL.name}</div>
      </div>
    </div>
  );
}
