/* Dashboard: per site, what is missing (nfSiteStats), the most to fix first. A tile is a lens: choose one
   and that gap sorts first (gal_SitesDash). Each card's split bar is drawn by hand here, as production
   draws it in SVG. */

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/cn";
import { andList, dashboardOrder, longDate, type Gap, type SiteStats } from "./logic";
import { FOCUS_RING, ROW, TABLE, TABLE_WRAP, TD, TDR, TH, THR } from "./controls";
import type { TabProps } from "./types";

const GAPS: { id: Gap; label: string; caption: string }[] = [
  { id: "noStatus", label: "No status", caption: "not sorted yet" },
  { id: "noSupplier", label: "No supplier", caption: "any status" },
  { id: "noDue", label: "No due date", caption: "any status" },
  { id: "noComment", label: "No comment", caption: "any status" },
  { id: "overdue", label: "Overdue", caption: "past its due date" },
];

const STAGES = [
  { key: "noStatus", label: "no status", fill: "var(--color-series-3)" },
  { key: "pending", label: "pending", fill: "var(--color-series-2)" },
  { key: "approved", label: "approved", fill: "var(--color-series-1)" },
  { key: "done", label: "done", fill: "var(--color-series-4)" },
] as const;

/** The card's four-part split: no status, pending (Pending Approval or Hold), approved, done. */
function Split({ s }: { s: SiteStats }) {
  const W = 84;
  const total = STAGES.reduce((sum, st) => sum + s[st.key], 0);
  let x = 0;
  const bars = STAGES.map((st) => {
    const w = total === 0 ? 0 : (s[st.key] / total) * W;
    const bar = { ...st, x, w };
    x += w;
    return bar;
  }).filter((b) => b.w > 0);
  return (
    <>
      <svg width={W} height={8} viewBox={`0 0 ${W} 8`} className="block" aria-hidden>
        {bars.map((b) => (
          <rect key={b.key} x={b.x} y={0} width={Math.max(1, b.w - 1.5)} height={8} rx={1.5} fill={b.fill} />
        ))}
      </svg>
      <span className="sr-only">{STAGES.map((st) => `${s[st.key]} ${st.label}`).join(", ")}</span>
    </>
  );
}

function GapCell({ n, lit, alert = false }: { n: number; lit: boolean; alert?: boolean }) {
  return (
    <td className={cn(TDR, lit && "bg-brand-tint/50")}>
      {n === 0 ? (
        <span className="text-ink-3">0</span>
      ) : (
        <span className="inline-flex items-center gap-0.5 font-semibold text-neg">
          {alert ? <AlertTriangle className="size-3" aria-hidden /> : null}
          {n}
        </span>
      )}
    </td>
  );
}

export default function DashboardTab({ state, v }: TabProps) {
  const [lens, setLens] = React.useState<Gap | null>(null);
  const sites = dashboardOrder(v.stats, lens);
  const sum = (g: Gap) => v.stats.reduce((a, s) => a + s[g], 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {GAPS.map((g) => {
          const n = sum(g.id);
          const on = lens === g.id;
          const alert = g.id === "overdue" && n > 0;
          return (
            <button
              key={g.id}
              type="button"
              aria-pressed={on}
              onClick={() => setLens(on ? null : g.id)}
              className={cn(
                "flex flex-col items-start rounded-lg border px-3 py-2 text-left motion-safe:transition-colors",
                FOCUS_RING,
                on ? "border-brand-line bg-brand-tint" : alert ? "border-neg/30 bg-neg/5 hover:bg-neg/10" : "border-line bg-surface hover:bg-sunken",
                g.id === "overdue" && "col-span-2 sm:col-span-1"
              )}
            >
              <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-3">{g.label}</span>
              <span
                className={cn(
                  "tnum mt-0.5 inline-flex items-center gap-1 text-[17px] font-semibold leading-tight",
                  n > 0 ? "text-neg" : "text-ink-2"
                )}
              >
                {alert ? <AlertTriangle className="size-4" aria-hidden /> : null}
                {n}
              </span>
              <span className="text-[10.5px] text-ink-3">{on ? "sorted first" : g.caption}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-3">
        <span className="font-mono uppercase tracking-wider">Split</span>
        {STAGES.map((st) => (
          <span key={st.key} className="inline-flex items-center gap-1">
            <svg width={8} height={8} aria-hidden>
              <rect width={8} height={8} rx={1.5} fill={st.fill} />
            </svg>
            {st.label}
          </span>
        ))}
      </div>

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <caption className="sr-only">
            Sites ranked by the five gap counts{lens === null ? "" : `, ${GAPS.find((g) => g.id === lens)?.label ?? ""} first`}
          </caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>Site</th>
              <th scope="col" className={THR}>Files</th>
              <th scope="col" className={TH}>Split</th>
              {GAPS.map((g) => (
                <th key={g.id} scope="col" className={cn(THR, lens === g.id && "bg-brand-tint/50 text-brand-700")}>
                  {g.label}
                </th>
              ))}
              <th scope="col" className={THR}>Gaps</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => (
              <tr key={s.code} className={ROW}>
                <th scope="row" className={cn(TD, "text-left font-normal")}>
                  <span className="font-mono text-[10.5px] font-semibold text-ink-2">{s.code}</span>
                  <span className="block whitespace-nowrap text-ink">{s.name}</span>
                </th>
                <td className={TDR}>{s.files}</td>
                <td className={cn(TD, "align-middle")}>
                  <Split s={s} />
                </td>
                {GAPS.map((g) => (
                  <GapCell key={g.id} n={s[g.id]} lit={lens === g.id} alert={g.id === "overdue"} />
                ))}
                <td className={cn(TDR, "font-semibold text-ink")}>{s.rank}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] leading-relaxed text-ink-3">
        Ranked by the five gaps added up, the most to fix first; a tile puts its gap first. Overdue means due before{" "}
        {longDate(state.config.today)} with any status except {andList(state.config.overdueIgnore)}, the statuses
        Settings ignores. Production counts a quick scan of each site&rsquo;s invoice folders; here, every file in the
        five libraries.
      </p>
    </div>
  );
}
