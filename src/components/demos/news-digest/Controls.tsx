/* The run's settings. The two sliders are production's app settings,
   DIGEST_MAX_ITEMS and DIGEST_TRIAGE_FACTOR; the switches make a model call
   fail, or swap in a morning with nothing new in it. */

import { pyRound } from "./logic";
import type { Settings } from "./morning";
import { Slider, Switch } from "./ui";

/** 1.5 as "1.5", 2 as "2", 1.25 as "1.25". */
export const factor = (f: number): string => String(Number(f.toFixed(2)));

export default function Controls({ settings, onChange }: { settings: Settings; onChange: (next: Settings) => void }) {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  const n = pyRound(settings.maxItems * settings.triageFactor);

  return (
    <div className="grid gap-x-6 gap-y-3 rounded-lg border border-line bg-surface px-4 py-3.5 @lg:grid-cols-2">
      <div className="flex flex-col gap-3.5">
        <Slider
          label="Max stories"
          value={settings.maxItems}
          min={4}
          max={20}
          step={1}
          display={String(settings.maxItems)}
          onChange={(maxItems) => set({ maxItems })}
          hint="How many stories the email carries, after ranking."
        />
        <Slider
          label="Triage factor"
          value={settings.triageFactor}
          min={1}
          max={3}
          step={0.25}
          display={`${factor(settings.triageFactor)}×`}
          onChange={(triageFactor) => set({ triageFactor })}
          hint={
            <>
              Triage keeps up to{" "}
              <span className="font-mono text-ink-2">
                round({settings.maxItems} × {factor(settings.triageFactor)}) = {n}
              </span>{" "}
              for summarising.
            </>
          }
        />
      </div>
      <div className="flex flex-col gap-0.5 @lg:-mt-1">
        <Switch
          label="Triage call fails"
          checked={settings.triageFails}
          onChange={(triageFails) => set({ triageFails })}
          hint="It fails open: every story in the window goes on to be summarised."
        />
        <Switch
          label="Rank call fails"
          checked={settings.rankFails}
          onChange={(rankFails) => set({ rankFails })}
          hint="The first candidates go out in the order they arrived, with no duplicates removed."
        />
        <Switch
          label="Quiet day"
          checked={settings.quietDay}
          onChange={(quietDay) => set({ quietDay })}
          hint="Swaps in a thin feed with nothing from the last 24 hours."
        />
      </div>
    </div>
  );
}
