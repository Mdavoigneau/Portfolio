/* What the map shows: a box of the invented region in km, always 10 by 7, standing in for the
   pan and zoom of the production map. Pure helpers, no React. */

import { at, REGION, TOWNS, xy, type TownId } from "./data";
import type { Bounds, LatLng, Pt } from "./logic";

export interface KmBox {
  x: number; // km east of the region's west edge
  y: number; // km south of its north edge
  w: number;
  h: number;
}

export const ASPECT = 10 / 7;

/** A box w km wide around a point, slid back inside the region where it would hang over. */
export function boxAround(cx: number, cy: number, w: number): KmBox {
  const width = Math.min(w, REGION.w);
  const h = width / ASPECT;
  const x = Math.min(Math.max(cx - width / 2, 0), REGION.w - width);
  const y = Math.min(Math.max(cy - h / 2, 0), REGION.h - h);
  return { x, y, w: width, h };
}

export const WHOLE_REGION: KmBox = { x: 0, y: 0, w: REGION.w, h: REGION.h };

/** The box that fits a route with room around it, as production fits the map to a new route. */
export function fitRoute(pts: readonly Pt[], padKm = 16): KmBox {
  const km = pts.map(([lat, lng]) => xy({ lat, lng }));
  const xs = km.map((p) => p[0]);
  const ys = km.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs) + 2 * padKm;
  const h = Math.max(...ys) - Math.min(...ys) + 2 * padKm;
  const width = Math.max(w, h * ASPECT, 90);
  return boxAround((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, width);
}

/** The views to rank in when there is no destination, standing in for panning and zooming. */
export type ViewId = "around" | "quillabar" | "region";
export const VIEWS: { id: ViewId; label: string }[] = [
  { id: "around", label: "Around you, 120 km across" },
  { id: "quillabar", label: "Around Quillabar, 120 km across" },
  { id: "region", label: "The whole region" },
];

export function viewBox(id: ViewId, me: TownId): KmBox {
  if (id === "region") return WHOLE_REGION;
  const centre = TOWNS[id === "around" ? me : "quillabar"];
  return boxAround(centre.x, centre.y, 120);
}

/** The box as the map's bounds in degrees, which is what rankInView() reads. */
export function boundsOf(box: KmBox): Bounds {
  const nw = at(box.x, box.y);
  const se = at(box.x + box.w, box.y + box.h);
  return { north: nw.lat, west: nw.lng, south: se.lat, east: se.lng };
}

/** The drawing's coordinates: a fixed 600 by 420 canvas that the box fills. */
export const CANVAS = { w: 600, h: 420 };

export function project(box: KmBox) {
  const s = CANVAS.w / box.w;
  return {
    /** canvas units per km */
    s,
    km: (x: number, y: number): [number, number] => [(x - box.x) * s, (y - box.y) * s],
    ll: (p: LatLng): [number, number] => {
      const [x, y] = xy(p);
      return [(x - box.x) * s, (y - box.y) * s];
    },
  };
}
