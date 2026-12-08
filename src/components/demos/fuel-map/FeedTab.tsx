/* The fuel-card tab: this morning's public price feed for the card's sites, what pumpFrom()
   keeps of it, and the card price each site goes on the map at. */

import * as React from "react";
import { cn } from "@/lib/cn";
import { CARD, CARD_SETTINGS, CLASS_LABEL, NOW } from "./data";
import { cardStation, fmt, OLDEST_PRICE_DAYS, pumpFrom, type CardSite } from "./logic";
import { FOCUS_RING, Panel, SectionLabel, TABLE_WRAP, TD, TDR, TH, THR } from "./controls";
import { daysAgo, localDay } from "./format";

type Verdict = "stale" | "no price" | "premium" | "kept";

interface FeedRow {
  site: CardSite;
  raw: number | string | undefined;
  updated: string;
  verdict: Verdict;
  why: string;
  discount: number;
  price: number | undefined;
}

/** Each site through the production rules, with the reason in words. pumpFrom() itself only
    answers with prices or with nothing; the reason is worked out here, for the table. */
function rows(): FeedRow[] {
  return CARD.map((site): FeedRow => {
    const pump = pumpFrom(site.feed, NOW);
    const station = cardStation(site, CARD_SETTINGS, pump, NOW);
    const updated = typeof site.feed._updated === "string" ? site.feed._updated : "";
    const raw = site.feed.Diesel ?? site.feed["Premium Diesel"];
    const base = { site, raw, updated, discount: CARD_SETTINGS.rates[site.class].diesel, price: station?.prices.diesel };
    if (!pump && updated && daysAgo(updated) > OLDEST_PRICE_DAYS) {
      return { ...base, verdict: "stale", why: `Unchanged for ${daysAgo(updated)} days: the site has stopped reporting, so it is left off` };
    }
    if (!pump) {
      const slip = typeof raw === "number" && raw <= 30 ? `${raw} looks like dollars, not cents` : "no usable diesel price";
      return { ...base, verdict: "no price", why: `Not above 30 and below 700 c/L (${slip}), so it is left off` };
    }
    if (pump.premiumDiesel) return { ...base, verdict: "premium", why: "Premium diesel only, so that price stands in for diesel" };
    return { ...base, verdict: "kept", why: "Kept, to 0.1 c" };
  });
}

const ORDER: Record<Verdict, number> = { stale: 0, "no price": 1, premium: 2, kept: 3 };
const ALL = rows().sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || a.site.name.localeCompare(b.site.name));
const FIRST = 7;

export default function FeedTab() {
  const [all, setAll] = React.useState(false);
  const shown = all ? ALL : ALL.slice(0, FIRST);
  const left = ALL.filter((r) => r.price === undefined).length;

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[44rem] text-[13px] leading-relaxed text-ink-2">
        The card sends no price file. A driver pays the pump price less a discount set by the site&rsquo;s class on the card&rsquo;s rate
        sheet, so every 15 minutes production reads the public price feeds for the card&rsquo;s sites and works the card price out on
        the server. Below is this morning&rsquo;s feed, fixed at 7:30 am.
      </p>

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-line bg-surface px-4 py-3 @lg:grid-cols-4">
        {(Object.keys(CLASS_LABEL) as (keyof typeof CLASS_LABEL)[]).map((c) => (
          <div key={c} className="min-w-0">
            <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-3">{CLASS_LABEL[c]} class</div>
            <div className="tnum mt-0.5 text-[13px] font-semibold text-ink">
              {fmt(CARD_SETTINGS.rates[c].diesel)} <span className="font-normal text-ink-3">c/L off</span>
            </div>
          </div>
        ))}
      </div>

      <div>
        <SectionLabel>
          {ALL.length} sites in the feed, {ALL.length - left} on the map, {left} left off
        </SectionLabel>
        <div className={TABLE_WRAP}>
          <table className="w-full min-w-[36rem] border-collapse text-xs">
            <caption className="sr-only">The fuel card&rsquo;s sites in this morning&rsquo;s feed, and what the map makes of each</caption>
            <thead>
              <tr className="bg-elevated">
                <th scope="col" className={TH}>
                  Site
                </th>
                <th scope="col" className={TH}>
                  Class
                </th>
                <th scope="col" className={THR}>
                  Diesel in feed
                </th>
                <th scope="col" className={TH}>
                  Changed
                </th>
                <th scope="col" className={TH}>
                  pumpFrom()
                </th>
                <th scope="col" className={THR}>
                  Discount
                </th>
                <th scope="col" className={THR}>
                  On the map
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const off = r.price === undefined;
                return (
                  <tr key={r.site.id} className={cn("border-t border-line", off && "bg-neg/5")}>
                    <td className={cn(TD, "font-medium text-ink")}>{r.site.name}</td>
                    <td className={cn(TD, "text-ink-2")}>{CLASS_LABEL[r.site.class]}</td>
                    <td className={cn(TDR, off ? "text-neg" : "text-ink")}>
                      {r.raw ?? "none"}
                      {r.verdict === "premium" ? <div className="text-[10px] text-ink-3">premium</div> : null}
                    </td>
                    <td className={cn(TD, "whitespace-nowrap font-mono text-ink-2")}>{r.updated ? localDay(r.updated) : ""}</td>
                    <td className={cn(TD, "max-w-[13rem] text-[11px] leading-snug", off ? "text-neg" : r.verdict === "premium" ? "text-ink" : "text-ink-3")}>
                      {r.why}
                    </td>
                    <td className={cn(TDR, "text-ink-2")}>{off ? "" : `−${fmt(r.discount)}`}</td>
                    <td className={cn(TDR, off ? "text-neg" : "font-semibold text-ink")}>{off ? "left off" : fmt(r.price ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {ALL.length > FIRST ? (
          <button
            type="button"
            aria-expanded={all}
            onClick={() => setAll((v) => !v)}
            className={cn("mt-2 rounded-sm text-xs font-medium text-brand-700 underline decoration-brand-line underline-offset-4", FOCUS_RING)}
          >
            {all ? "Show the first seven" : `Show all ${ALL.length} sites`}
          </button>
        ) : null}
      </div>

      <Panel>
        <SectionLabel>The rules, from the fuel-card module</SectionLabel>
        <ul className="list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-ink-2">
          <li>A price counts only above 30 and below 700 c/L, and is kept to 0.1 c.</li>
          <li>A site whose prices have not changed for {OLDEST_PRICE_DAYS} days has stopped reporting, and goes off the map.</li>
          <li>Where a site sells only premium diesel, that price stands in for diesel.</li>
          <li>The card price is the pump price less the discount for the site&rsquo;s class, kept to 0.1 c.</li>
        </ul>
      </Panel>
    </div>
  );
}
