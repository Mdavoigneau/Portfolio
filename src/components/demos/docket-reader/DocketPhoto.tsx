/* The docket "photo": a printed docket from an invented contractor's book, drawn as SVG from the
   invented values, with the operator's handwriting in a script face at a slight slant. The cells
   asked about are boxed in dashed gold; the cell being edited is boxed in teal. */

import * as React from "react";
import type { Photo } from "./data";
import { CONTRACTOR } from "./data";

const LEFT = 34;
const RIGHT = 366;
const HAND = '"Bradley Hand", "Segoe Print", "Chalkboard SE", "Comic Sans MS", cursive';
const INK = "var(--color-brand-deep)";
const PRINT = "var(--color-ink-2)";
const RULE = "var(--color-ink-3)";

/** The printed lines the names and the date are written on. */
const LINES: Record<string, { label: string; lx: number; from: number; y: number }> = {
  date: { label: "Date", lx: LEFT, from: 66, y: 114 },
  machine_id: { label: "Machine ID", lx: 204, from: 262, y: 114 },
  property: { label: "Property", lx: LEFT, from: 86, y: 150 },
  paddock: { label: "Paddock", lx: LEFT, from: 86, y: 186 },
  operator: { label: "Operator", lx: LEFT, from: 86, y: 222 },
};
const LINE_END: Record<string, number> = { date: 194 };

/** The meter grid: three columns of meters, three rows of readings. */
const GRID_TOP = 244;
const HEAD = 20;
const ROW_H = 38;
const COLS: Record<string, [number, number]> = { rotor: [108, 194], engine: [194, 280], area: [280, RIGHT] };
const ROWS = ["finish", "start", "total"] as const;
const rowTop = (row: string) => GRID_TOP + HEAD + ROWS.indexOf(row as (typeof ROWS)[number]) * ROW_H;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where each cell sits on the form. */
function boxOf(field: string, raised: boolean): Rect | null {
  const line = LINES[field];
  if (line) {
    const to = LINE_END[field] ?? RIGHT;
    return raised ? { x: line.from - 4, y: line.y - 38, w: to - line.from + 8, h: 42 } :
      { x: line.from - 4, y: line.y - 23, w: to - line.from + 8, h: 27 };
  }
  const [meter = "", row = ""] = field.split("_");
  const col = COLS[meter];
  if (!col) return null;
  return { x: col[0] + 3, y: rowTop(row) + 3, w: col[1] - col[0] - 6, h: ROW_H - 6 };
}

/** A small, steady slant for each box, so the writing doesn't sit like type. */
function slant(field: string): number {
  let n = 0;
  for (const c of field) n += c.charCodeAt(0);
  return ((n % 7) - 3) * 0.55;
}

const CHAR = 0.5; // a handwritten character's width, in ems, near enough to place a smudge

function Smudge({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g aria-hidden>
      <ellipse cx={x} cy={y - size * 0.32} rx={size * 0.55} ry={size * 0.5} fill="var(--color-ink-3)" opacity={0.42} />
      <ellipse cx={x + size * 0.22} cy={y - size * 0.18} rx={size * 0.5} ry={size * 0.34} fill="var(--color-ink-2)" opacity={0.22} />
    </g>
  );
}

function Writing({ photo }: { photo: Photo }) {
  const h = photo.written;
  const out: React.ReactNode[] = [];
  for (const [field, text] of Object.entries(h.values)) {
    const line = LINES[field];
    const size = line ? 15 : 14;
    const smudge = h.smudged?.[field];
    const above = h.above?.[field];
    const crossed = h.crossed?.[field];
    let x: number;
    let y: number;
    let anchor: "start" | "middle";
    if (line) {
      x = line.from + 6;
      y = line.y - 5;
      anchor = "start";
    } else {
      const [meter = "", row = ""] = field.split("_");
      const col = COLS[meter];
      if (!col) continue;
      x = (col[0] + col[1]) / 2 + (crossed ? 16 : 0);
      y = rowTop(row) + ROW_H - 12;
      anchor = "middle";
    }
    const start = anchor === "start" ? x : x - (text.length * CHAR * size) / 2;
    out.push(
      <g key={field} transform={`rotate(${slant(field)} ${x} ${y})`}>
        {crossed ? (
          <g>
            <text x={x - 38} y={y} textAnchor="middle" fontSize={size} fill={INK} style={{ fontFamily: HAND }}>
              {crossed}
            </text>
            <line x1={x - 54} y1={y - 5} x2={x - 22} y2={y - 4} stroke={INK} strokeWidth={1.4} />
          </g>
        ) : null}
        <text x={x} y={y} textAnchor={anchor} fontSize={size} fill={INK} style={{ fontFamily: HAND }}>
          {text}
        </text>
        {above ? (
          <g>
            <line x1={x - 2} y1={y - 5} x2={x + text.length * CHAR * size + 2} y2={y - 6} stroke={INK} strokeWidth={1.3} />
            <text x={x + 18} y={y - 19} fontSize={13} fill={INK} style={{ fontFamily: HAND }}>
              {above}
            </text>
          </g>
        ) : null}
        {smudge ? (
          <Smudge x={start + ((smudge[0] + smudge[1] + 1) / 2) * CHAR * size} y={y} size={size * (1 + (smudge[1] - smudge[0]) * 0.45)} />
        ) : null}
      </g>
    );
  }
  return <g>{out}</g>;
}

function Form({ docketNo }: { docketNo: string }) {
  return (
    <g>
      <text x={LEFT} y={46} fontSize={13} fontWeight={600} fill="var(--color-ink)" style={{ fontFamily: "var(--font-serif)" }}>
        {CONTRACTOR}
      </text>
      <text x={LEFT} y={62} fontSize={8.5} fill={PRINT}>
        Contract harvesting · grain, pulses and oilseeds
      </text>
      <text x={RIGHT} y={42} fontSize={9} fill={PRINT} textAnchor="end" letterSpacing={1.6}>
        HARVEST DOCKET
      </text>
      <text x={RIGHT} y={66} fontSize={16} fill="var(--color-neg)" textAnchor="end" style={{ fontFamily: "var(--font-mono)" }}>
        No. {docketNo}
      </text>
      <line x1={LEFT} y1={78} x2={RIGHT} y2={78} stroke={PRINT} strokeWidth={1.2} />

      {Object.entries(LINES).map(([field, l]) => (
        <g key={field}>
          <text x={l.lx} y={l.y - 2} fontSize={9} fill={PRINT}>
            {l.label}
          </text>
          <line x1={l.from} y1={l.y} x2={LINE_END[field] ?? RIGHT} y2={l.y} stroke={RULE} strokeWidth={0.8} />
        </g>
      ))}

      <rect x={LEFT} y={GRID_TOP} width={RIGHT - LEFT} height={HEAD + ROW_H * 3} fill="none" stroke={RULE} strokeWidth={0.9} />
      <line x1={LEFT} y1={GRID_TOP + HEAD} x2={RIGHT} y2={GRID_TOP + HEAD} stroke={RULE} strokeWidth={0.9} />
      {Object.entries(COLS).map(([meter, [x0, x1]]) => (
        <g key={meter}>
          <line x1={x0} y1={GRID_TOP} x2={x0} y2={GRID_TOP + HEAD + ROW_H * 3} stroke={RULE} strokeWidth={0.9} />
          <text x={(x0 + x1) / 2} y={GRID_TOP + 13.5} fontSize={8} fill={PRINT} textAnchor="middle" letterSpacing={1}>
            {meter === "area" ? "AREA (HA)" : `${meter.toUpperCase()} HRS`}
          </text>
        </g>
      ))}
      {ROWS.map((row) => (
        <g key={row}>
          {row !== "finish" ? (
            <line x1={LEFT} y1={rowTop(row)} x2={RIGHT} y2={rowTop(row)} stroke={RULE} strokeWidth={0.6} />
          ) : null}
          <text x={LEFT + 8} y={rowTop(row) + 23} fontSize={8.5} fill={PRINT} letterSpacing={1}>
            {row.toUpperCase()}
          </text>
        </g>
      ))}

      <text x={LEFT} y={GRID_TOP + HEAD + ROW_H * 3 + 34} fontSize={9} fill={PRINT}>
        Comments
      </text>
      <line x1={92} y1={GRID_TOP + HEAD + ROW_H * 3 + 36} x2={RIGHT} y2={GRID_TOP + HEAD + ROW_H * 3 + 36} stroke={RULE} strokeWidth={0.8} />
      <text x={LEFT} y={452} fontSize={9} fill={PRINT}>
        Operator signature
      </text>
      <line x1={128} y1={454} x2={RIGHT} y2={454} stroke={RULE} strokeWidth={0.8} />
      <path d="M140 450 c6 -14 12 -14 10 -2 s8 -12 12 -6 s6 6 14 -4 s10 2 18 -3" fill="none" stroke={INK} strokeWidth={1.3} />
      <text x={LEFT} y={486} fontSize={7.5} fill={PRINT}>
        Hand this docket in at the end of each day. Office use: in the Hectare Log
      </text>
      <rect x={326} y={478} width={9} height={9} fill="none" stroke={PRINT} strokeWidth={0.8} />
    </g>
  );
}

export default function DocketPhoto({ photo, asked, active }: { photo: Photo; asked: string[]; active: string | null }) {
  const titleId = React.useId();
  const above = photo.written.above ?? {};
  const rect = (field: string) => boxOf(field, field in above);
  const on = active !== null ? rect(active) : null;
  return (
    <figure className="m-0">
      <svg viewBox="0 0 400 520" role="img" aria-labelledby={titleId} className="block h-auto w-full rounded-lg border border-line">
        <title id={titleId}>
          {`Photo of docket ${photo.written.docketNo} from ${photo.farm}${photo.note ? `, ${photo.note}` : ""}, drawn for the miniature`}
        </title>
        <rect width={400} height={520} fill="var(--color-sunken)" />
        <g transform={`rotate(${photo.tilt} 200 260)`}>
          <rect x={21} y={18} width={364} height={490} fill="var(--color-ink)" opacity={0.07} rx={2} />
          <rect x={18} y={14} width={364} height={490} fill="var(--color-surface)" stroke="var(--color-line-strong)" strokeWidth={0.6} rx={2} />
          <Form docketNo={photo.written.docketNo} />
          {asked.map((f) => {
            const r = rect(f);
            return r ? (
              <rect key={f} x={r.x} y={r.y} width={r.w} height={r.h} rx={3} fill="var(--color-series-2)" fillOpacity={0.1}
                stroke="var(--color-series-2)" strokeWidth={1.6} strokeDasharray="4 3" />
            ) : null;
          })}
          {on ? (
            <rect x={on.x - 1} y={on.y - 1} width={on.w + 2} height={on.h + 2} rx={3} fill="var(--color-brand)"
              fillOpacity={0.08} stroke="var(--color-brand)" strokeWidth={2} />
          ) : null}
          <Writing photo={photo} />
          {photo.shade ? (
            <g aria-hidden>
              <rect x={18} y={14} width={364} height={490} fill="var(--color-ink)" opacity={0.05} />
              <polygon points="18,250 262,504 18,504" fill="var(--color-ink)" opacity={0.08} />
            </g>
          ) : null}
        </g>
      </svg>
      <figcaption className="mt-1.5 text-[11px] leading-snug text-ink-3">
        The photo, drawn from the invented docket. Dashed gold: asked. Teal: the cell you are on.
      </figcaption>
    </figure>
  );
}
