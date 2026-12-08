/* The map: the invented region drawn as SVG (no tiles, no map library), with the stations,
   the driver and the destination laid over it as HTML, so they stay the same size at any
   width and every pin is a real button. */

import * as React from "react";
import { Flag } from "lucide-react";
import { cn } from "@/lib/cn";
import { ROADS, TERRAIN, TOWNS, type TownId } from "./data";
import { CORRIDOR_KM, fmt, tier, type DieselStation, type LatLng, type Pt, type Ranked } from "./logic";
import { CANVAS, project, type KmBox } from "./view";
import { planLabels, shift } from "./labels";
import { NETWORK_SHAPE, ShapeMark, TIER_BORDER, TIER_FILL, TIER_LONG } from "./controls";

export interface MapViewProps {
  box: KmBox;
  stations: readonly DieselStation[];
  tiers: readonly [number, number];
  /** the current ranking: the first three pins carry their rank and price, as in production */
  ranked: readonly Ranked[];
  /** route mode: the route is drawn and the stations off it are dimmed */
  route: { key: string; pts: readonly Pt[] } | null;
  /** the driver, when the phone knows where they are, and the town they are in */
  me: LatLng | null;
  home: TownId | null;
  destination: TownId | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  label: string;
}

const pct = ([x, y]: readonly [number, number]): React.CSSProperties => ({
  left: `${(x / CANVAS.w) * 100}%`,
  top: `${(y / CANVAS.h) * 100}%`,
});

const inside = ([x, y]: readonly [number, number], margin = 8) =>
  x >= -margin && x <= CANVAS.w + margin && y >= -margin && y <= CANVAS.h + margin;

/** The map's width on screen, so the labels can be laid out at the size they are drawn. */
function useWidth(ref: React.RefObject<HTMLElement | null>, initial: number) {
  const [width, setWidth] = React.useState(initial);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(Math.round(w / 8) * 8);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/** A halo in the map's own background, so names stay legible over roads. */
const HALO =
  "[text-shadow:0_0_2px_var(--color-sunken),0_0_2px_var(--color-sunken),0_0_3px_var(--color-sunken),0_0_4px_var(--color-sunken)]";

export default function MapView({ box, stations, tiers, ranked, route, me, home, destination, selectedId, onSelect, label }: MapViewProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const width = useWidth(ref, 400);
  const p = project(box);
  const line = (pts: ReadonlyArray<readonly [number, number]>) => pts.map(([x, y]) => p.km(x, y).map((v) => v.toFixed(1)).join(",")).join(" ");
  const routePath = route ? "M" + route.pts.map(([lat, lng]) => p.ll({ lat, lng }).map((v) => v.toFixed(1)).join(",")).join(" L") : "";
  const rankOf = new Map(ranked.map((r, i) => [r.s.id, i + 1]));
  const lake = p.km(TERRAIN.lake.x, TERRAIN.lake.y);
  const dest = destination ? TOWNS[destination] : null;
  const flag = dest ? p.km(dest.x, dest.y) : null;

  const pins = stations.map((s) => ({ s, at: p.ll(s) })).filter((pin) => inside(pin.at));
  const towns = Object.values(TOWNS)
    .map((t) => ({ t, at: p.km(t.x, t.y), texts: t.id === home ? [`${t.name} (you)`, t.name] : [t.name] }))
    .filter((town) => inside(town.at, -2));
  const plan = planLabels({
    px: CANVAS.w / Math.max(width, 160),
    canvas: CANVAS,
    pins: pins.map((pin) => pin.at),
    priced: pins
      .filter((pin) => (rankOf.get(pin.s.id) ?? 99) <= 3 || pin.s.id === selectedId)
      .sort((a, b) => (rankOf.get(a.s.id) ?? 99) - (rankOf.get(b.s.id) ?? 99))
      .map((pin) => ({ id: pin.s.id, at: pin.at, badge: (rankOf.get(pin.s.id) ?? 99) <= 3 })),
    towns: towns.map(({ t, at, texts }) => ({ id: t.id, at, texts, prefer: t.label, you: t.id === home, destination: t.id === destination })),
    me: me ? p.ll(me) : null,
    flag,
  });

  return (
    <div ref={ref} role="group" aria-label={label} className="relative aspect-[10/7] w-full overflow-hidden rounded-lg border border-line bg-sunken">
      <svg viewBox={`0 0 ${CANVAS.w} ${CANVAS.h}`} className="absolute inset-0 size-full" aria-hidden>
        {TERRAIN.forests.map((f, i) => (
          <polygon key={i} points={line(f)} className="fill-mint/70" />
        ))}
        <ellipse
          cx={lake[0]}
          cy={lake[1]}
          rx={TERRAIN.lake.rx * p.s}
          ry={TERRAIN.lake.ry * p.s}
          className="fill-surface stroke-line-strong"
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
        <polyline points={line(TERRAIN.river)} fill="none" className="stroke-brand-line" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />

        {/* Roads: a grey casing under a white fill; tracks dashed. */}
        {ROADS.map((r) =>
          r.kind === "track" ? (
            <polyline key={r.id} points={line(r.pts)} fill="none" className="stroke-ink-3/60" strokeWidth={1} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
          ) : (
            <polyline key={r.id} points={line(r.pts)} fill="none" className="stroke-line-strong" strokeWidth={r.kind === "highway" ? 5 : 3.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          )
        )}
        {ROADS.filter((r) => r.kind !== "track").map((r) => (
          <polyline key={`${r.id}-fill`} points={line(r.pts)} fill="none" className="stroke-surface" strokeWidth={r.kind === "highway" ? 3 : 1.8} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        ))}

        {/* The route, and the 15 km corridor either side of it drawn to scale. The line draws
            itself in when motion is allowed; otherwise it is simply there. */}
        {route ? (
          <g key={route.key}>
            <path d={routePath} fill="none" className="stroke-brand/10" strokeWidth={2 * CORRIDOR_KM * p.s} strokeLinejoin="round" strokeLinecap="round" />
            <path d={routePath} fill="none" className="stroke-surface" strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />
            <path
              d={routePath}
              fill="none"
              pathLength={1}
              className="stroke-brand motion-safe:[stroke-dasharray:1] motion-safe:[stroke-dashoffset:1] motion-safe:[animation:draw_0.9s_var(--ease-out-soft)_forwards]"
              strokeWidth={5}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </g>
        ) : null}

        {towns.map(({ t, at }) => (
          <circle key={t.id} cx={at[0]} cy={at[1]} r={3.2} className="fill-ink-3" />
        ))}
      </svg>

      {towns.map(({ t, at }) => {
        const placed = plan.town.get(t.id) ?? { side: t.label, gap: 5, text: t.name };
        return (
          <span
            key={t.id}
            aria-hidden
            style={{ ...pct(at), transform: shift(placed) }}
            className={cn(
              "pointer-events-none absolute whitespace-nowrap text-[10px] leading-none",
              HALO,
              t.id === home ? "font-semibold text-brand-700" : t.id === destination ? "font-semibold text-ink" : "font-medium text-ink-2"
            )}
          >
            {placed.text}
          </span>
        );
      })}

      {flag ? (
        <span aria-hidden style={pct(flag)} className="pointer-events-none absolute z-30 -translate-x-[2px] -translate-y-full text-ink">
          <Flag className="size-3.5 fill-surface" strokeWidth={2.2} />
        </span>
      ) : null}

      {pins.map(({ s, at }) => {
        const t = tier(s, tiers);
        const rank = rankOf.get(s.id);
        const selected = s.id === selectedId;
        const off = route !== null && rank === undefined;
        const side = plan.price.get(s.id);
        const name = [
          s.name,
          s.supplier,
          `${fmt(s.prices.diesel)} c/L, ${TIER_LONG[t]}`,
          rank !== undefined && rank <= 8 ? `ranked ${rank}` : off ? "off this route" : "",
          s.check ? "location not confirmed" : "",
        ]
          .filter(Boolean)
          .join(", ");
        return (
          <button
            key={s.id}
            type="button"
            tabIndex={-1}
            aria-label={name}
            aria-pressed={selected}
            title={name}
            onClick={() => onSelect(s.id)}
            style={{ ...pct(at), zIndex: selected ? 40 : side ? 30 - (rank ?? 0) : off ? 1 : 10 }}
            className={cn("absolute grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center", off && !selected && "opacity-35")}
          >
            <span
              className={cn(
                "block size-[9px] ring-[1.5px] ring-surface",
                NETWORK_SHAPE[s.network],
                TIER_FILL[t],
                s.check && "outline outline-1 outline-offset-[2px] outline-dashed outline-ink-2",
                selected && "ring-2 ring-brand-700"
              )}
            />
            {side ? (
              <span
                className={cn(
                  "absolute top-1/2 flex -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-md border bg-surface px-1 py-px font-mono text-[10px] leading-tight text-ink shadow-card tnum",
                  side === "right" ? "left-full ml-px" : "right-full mr-px",
                  selected ? "border-brand-700" : TIER_BORDER[t]
                )}
              >
                {rank !== undefined && rank <= 3 ? (
                  <b className="grid size-3.5 place-items-center rounded-full bg-ink text-[9px] font-semibold leading-none text-surface">{rank}</b>
                ) : null}
                {fmt(s.prices.diesel)}
              </span>
            ) : null}
          </button>
        );
      })}

      {me ? (
        <span aria-hidden style={pct(p.ll(me))} className="pointer-events-none absolute z-50 -translate-x-1/2 -translate-y-1/2">
          <span className="block size-3 rounded-full bg-brand ring-2 ring-surface outline outline-4 outline-brand/20" />
        </span>
      ) : null}
    </div>
  );
}

/** The key under the map: the networks' shapes, the price thirds' colours, and the marks. */
export function MapLegend({ showRoute, showMe }: { showRoute: boolean; showMe: boolean }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-3">
      <span className="inline-flex items-center gap-1">
        <ShapeMark network="A" fill="bg-ink-3" /> Supplier A
      </span>
      <span className="inline-flex items-center gap-1">
        <ShapeMark network="B" fill="bg-ink-3" /> Supplier B
      </span>
      <span className="inline-flex items-center gap-1">
        <ShapeMark network="card" fill="bg-ink-3" /> Fuel card
      </span>
      {(["cheap", "mid", "dear"] as const).map((t) => (
        <span key={t} className="inline-flex items-center gap-1">
          <span aria-hidden className={cn("inline-block size-2 rounded-full", TIER_FILL[t])} />
          {TIER_LONG[t]}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <span aria-hidden className="inline-block size-2 rounded-full outline outline-1 outline-offset-1 outline-dashed outline-ink-2" />
        location not confirmed
      </span>
      {showMe ? (
        <span className="inline-flex items-center gap-1">
          <span aria-hidden className="inline-block size-2 rounded-full bg-brand outline outline-2 outline-brand/20" />
          you
        </span>
      ) : null}
      {showRoute ? (
        <span className="inline-flex items-center gap-1">
          <span aria-hidden className="inline-block h-2 w-4 rounded-sm bg-brand/15" />
          {CORRIDOR_KM} km either side of the route
        </span>
      ) : null}
    </div>
  );
}
