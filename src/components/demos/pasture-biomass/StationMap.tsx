/* The station map, hand-drawn SVG: each paddock filled by the class of its
   estimate on this date, this pass's cloud hatched over the top, and signal
   bars on every paddock. Click a paddock to select it; the list beside the
   map does the same from the keyboard. */

import * as React from "react";
import { cn } from "@/lib/cn";
import { CREEK_PATH, MAP_VIEWBOX, PADDOCKS, STATION_NAME } from "./data";
import { legendLabel, TSDM_CLASSES, type Signal } from "./logic";
import { ringPath, type Ellipse } from "./geometry";
import { fmtDate, fmtInt } from "./format";
import type { PaddockView } from "./season";
import { CLASS_FILLS, FOCUS_RING, SIGNAL_LEVEL, SIGNAL_WORD, SignalBars, classFill, useWidth } from "./controls";

const SIGNALS: readonly Signal[] = ["good", "low", "poor", "none"];

const PATHS: Record<string, string> = Object.fromEntries(PADDOCKS.map((p) => [p.id, ringPath(p.ring)]));

/** Signal bars drawn in map units, centred on (x, y). */
function MapBars({ x, y, size, signal }: { x: number; y: number; size: number; signal: Signal }) {
  const level = SIGNAL_LEVEL[signal];
  const bar = size * 0.24;
  const gap = size * 0.14;
  const left = x - (3 * bar + 2 * gap) / 2;
  return (
    <g>
      {[0, 1, 2].map((i) => {
        const h = size * (0.34 + 0.33 * i);
        return (
          <rect
            key={i}
            x={left + i * (bar + gap)}
            y={y + size / 2 - h}
            width={bar}
            height={h}
            rx={bar * 0.25}
            fill={i < level ? "var(--color-ink)" : "none"}
            stroke="var(--color-ink)"
            strokeWidth={size * 0.07}
            opacity={i < level ? 0.9 : 0.35}
          />
        );
      })}
    </g>
  );
}

function CloudSwatch({ hatchId }: { hatchId: string }) {
  return (
    <svg viewBox="0 0 16 10" className="h-2.5 w-4 shrink-0 rounded-[2px] border border-line-strong" aria-hidden>
      <rect width="16" height="10" fill="var(--color-surface)" />
      <rect width="16" height="10" fill={`url(#${hatchId})`} />
    </svg>
  );
}

/** Ticks under the ramp: a break every other class, where the labels have room. */
const RAMP_TICKS = [2, 4, 6, 8, 10];

function ClassLegend({ selected }: { selected: PaddockView }) {
  const n = TSDM_CLASSES.length;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 font-mono text-[10px] text-ink-3">
        <span>Estimate, kg DM/ha</span>
        <span className="text-ink-2">
          {selected.paddock.name}: {selected.classIndex === null ? "no estimate" : legendLabel(selected.classIndex)}
        </span>
      </div>
      <div className="mt-1 flex h-3 gap-px" aria-hidden>
        {CLASS_FILLS.map((fill, i) => (
          <div
            key={i}
            title={legendLabel(i)}
            className={cn(
              "flex-1 first:rounded-l-sm last:rounded-r-sm",
              i === selected.classIndex ? "ring-2 ring-ink ring-offset-1 ring-offset-surface" : ""
            )}
            style={{ backgroundColor: fill }}
          />
        ))}
      </div>
      <div className="relative mt-0.5 h-3.5 font-mono text-[9.5px] text-ink-3" aria-hidden>
        <span className="absolute left-0">0</span>
        {RAMP_TICKS.map((i) => (
          <span key={i} className="absolute -translate-x-1/2" style={{ left: `${(i / n) * 100}%` }}>
            {fmtInt(TSDM_CLASSES[i]?.[0] ?? 0)}
          </span>
        ))}
      </div>
      <ul className="sr-only">
        {TSDM_CLASSES.map((_, i) => (
          <li key={i}>{`Map class ${i + 1}, kg DM/ha: ${legendLabel(i)}`}</li>
        ))}
      </ul>
    </div>
  );
}

export default function StationMap({
  station,
  selected,
  onSelect,
  clouds,
  showCloud,
  onShowCloud,
}: {
  station: readonly PaddockView[];
  selected: PaddockView;
  onSelect: (id: string) => void;
  clouds: readonly Ellipse[];
  showCloud: boolean;
  onShowCloud: (show: boolean) => void;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const ids = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const clipId = `${ids}-station`;
  const hatchId = `${ids}-hatch`;

  // Labels are sized in screen pixels, whatever the map's width.
  const scale = width > 0 ? width / MAP_VIEWBOX.width : 1;
  const font = 10.5 / scale;
  const bars = 9 / scale;
  const showFigures = scale >= 0.55;

  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2.5">
      <div ref={box} className="overflow-hidden rounded-lg border border-line bg-elevated">
        <svg
          viewBox={`${MAP_VIEWBOX.x} ${MAP_VIEWBOX.y} ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}`}
          className="block h-auto w-full"
          role="img"
          aria-label={`Map of ${STATION_NAME} on ${fmtDate(selected.date)}: ${station.length} paddocks coloured by estimated kg DM/ha${showCloud && clouds.length > 0 ? ", with this pass's cloud hatched over them" : ""}. ${selected.paddock.name} is selected.`}
        >
          <defs>
            <clipPath id={clipId}>
              {PADDOCKS.map((p) => (
                <path key={p.id} d={PATHS[p.id]} />
              ))}
            </clipPath>
            <pattern id={hatchId} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="7" stroke="var(--color-ink-3)" strokeWidth="1.6" opacity="0.55" />
            </pattern>
          </defs>

          {station.map((v) => (
            <path
              key={v.paddock.id}
              d={PATHS[v.paddock.id]}
              stroke="var(--color-surface)"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
              className="cursor-pointer hover:[stroke:var(--color-ink)] motion-safe:transition-[fill] motion-safe:duration-300"
              style={{ fill: classFill(v.classIndex) }}
              onClick={() => onSelect(v.paddock.id)}
            >
              <title>
                {`${v.paddock.name}: ${v.tsdm === null ? "no estimate" : `${fmtInt(v.tsdm)} kg DM/ha`}, signal ${SIGNAL_WORD[v.signal].toLowerCase()}`}
              </title>
            </path>
          ))}

          <path
            d={CREEK_PATH}
            clipPath={`url(#${clipId})`}
            fill="none"
            stroke="var(--color-series-3)"
            strokeWidth={2}
            strokeOpacity={0.55}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />

          {showCloud && clouds.length > 0 ? (
            <g clipPath={`url(#${clipId})`} pointerEvents="none">
              <g opacity={0.62}>
                {clouds.map((c, i) => (
                  <ellipse
                    key={i}
                    cx={c.cx}
                    cy={c.cy}
                    rx={c.rx}
                    ry={c.ry}
                    transform={`rotate(${c.rotate} ${c.cx} ${c.cy})`}
                    fill="var(--color-surface)"
                  />
                ))}
              </g>
              {clouds.map((c, i) => (
                <ellipse
                  key={i}
                  cx={c.cx}
                  cy={c.cy}
                  rx={c.rx}
                  ry={c.ry}
                  transform={`rotate(${c.rotate} ${c.cx} ${c.cy})`}
                  fill={`url(#${hatchId})`}
                />
              ))}
            </g>
          ) : null}

          <path
            d={PATHS[selected.paddock.id]}
            fill="none"
            stroke="var(--color-ink)"
            strokeWidth={2.5}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />

          <g pointerEvents="none">
            {station.map((v) => {
              const [x, y] = v.paddock.label;
              const text = v.tsdm === null ? "" : fmtInt(v.tsdm);
              const textWidth = text.length * font * 0.62;
              const pad = font * 0.45;
              const full = showFigures && text !== "";
              const w = full ? bars + pad * 3 + textWidth : bars + pad * 2;
              const h = Math.max(bars, font) + pad * 1.3;
              const roomy = w < (v.paddock.bounds.x1 - v.paddock.bounds.x0) * 0.8;
              const withText = full && roomy;
              const boxW = withText ? w : bars + pad * 2;
              const left = x - boxW / 2;
              return (
                <g key={v.paddock.id}>
                  <rect
                    x={left}
                    y={y - h / 2}
                    width={boxW}
                    height={h}
                    rx={h / 2}
                    fill="var(--color-surface)"
                    opacity={0.9}
                  />
                  <MapBars x={left + pad + bars / 2} y={y} size={bars} signal={v.signal} />
                  {withText ? (
                    <text
                      x={left + pad * 2 + bars}
                      y={y}
                      dy="0.35em"
                      fontSize={font}
                      className="tnum fill-[var(--color-ink)] font-mono"
                    >
                      {text}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <figcaption className="flex flex-col gap-2">
        <ClassLegend selected={selected} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-ink-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={showCloud}
              onChange={(e) => onShowCloud(e.target.checked)}
              className={cn("size-3.5 accent-[var(--color-brand)]", FOCUS_RING)}
            />
            <CloudSwatch hatchId={hatchId} />
            Cloud on this pass
          </label>
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-ink-3">Signal</span>
            {SIGNALS.map((s) => (
              <span key={s} className="inline-flex items-center gap-1">
                <SignalBars signal={s} />
                {SIGNAL_WORD[s].toLowerCase()}
              </span>
            ))}
          </span>
        </div>
      </figcaption>
    </figure>
  );
}
