/**
 * The weekday agriculture news digest, as one invented morning:
 *   fetch > dedupe > 24-hour cutoff > triage > scrape > summarise > rank > render > send
 * Every control changes the run's settings, and ./morning.ts runs the whole
 * morning again through production's pipeline in ./logic.ts. The model's
 * answers are precomputed in ./data.ts, beside the invented feeds and prices.
 */

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { FEED_SOURCES, STORED_ROWS } from "./data";
import { BRAND, dateLabel, timeLabel } from "./logic";
import { DEFAULT_SETTINGS, runMorning, type Settings } from "./morning";
import Controls from "./Controls";
import Pipeline from "./Pipeline";
import TokenMeter from "./TokenMeter";
import FeedPanel from "./FeedPanel";
import TriagePanel from "./TriagePanel";
import SummariesPanel from "./SummariesPanel";
import RankPanel from "./RankPanel";
import MarketsPanel from "./MarketsPanel";
import EmailPreview from "./EmailPreview";
import { BTN, TabList } from "./ui";

type TabId = "feed" | "triage" | "summaries" | "rank" | "markets" | "email";

const TABS: readonly { readonly id: TabId; readonly label: string }[] = [
  { id: "feed", label: "Feed" },
  { id: "triage", label: "Triage" },
  { id: "summaries", label: "Summaries" },
  { id: "rank", label: "Rank" },
  { id: "markets", label: "Markets" },
  { id: "email", label: "Email" },
];

const SOURCES = new Set(FEED_SOURCES.map((s) => s.feed.source)).size;

export default function NewsDigestDemo() {
  const [settings, setSettings] = React.useState<Settings>(DEFAULT_SETTINGS);
  const [tab, setTab] = React.useState<TabId>("email");
  const [resetKey, setResetKey] = React.useState(0);
  const panelId = React.useId();
  const morning = React.useMemo(() => runMorning(settings), [settings]);
  const { digest } = morning;

  function reset() {
    setSettings(DEFAULT_SETTINGS);
    setTab("email");
    setResetKey((k) => k + 1);
  }

  return (
    <div className="@container flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-serif text-lg leading-tight text-ink">{BRAND}</div>
          <div className="mt-0.5 font-mono text-[10.5px] text-ink-3">
            {dateLabel(digest.now, true)} · run at {timeLabel(digest.now)} AEST · {FEED_SOURCES.length} invented feeds
            from {SOURCES} sources · model answers precomputed
          </div>
        </div>
        <Button variant="ghost" className={BTN} onClick={reset}>
          <RotateCcw aria-hidden />
          Reset the morning
        </Button>
      </div>

      <Controls settings={settings} onChange={setSettings} />
      <Pipeline morning={morning} />
      <TokenMeter morning={morning} />

      <TabList
        label="Look inside a step"
        tabs={TABS.map((t) => ({ id: t.id, content: t.label }))}
        value={tab}
        onChange={(id) => setTab(id as TabId)}
        panelId={panelId}
        className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-sunken p-1 @xl:grid-cols-6"
        tabClassName={(selected) =>
          cn(
            "rounded-lg px-2.5 py-1.5 text-[13px] font-medium motion-safe:transition-colors",
            selected ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
          )
        }
      />

      <div
        key={`${tab}-${resetKey}`}
        role="tabpanel"
        id={panelId}
        aria-labelledby={`${panelId}-tab-${tab}`}
        tabIndex={0}
        className="min-h-[20rem] rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-600"
      >
        {tab === "feed" ? <FeedPanel fetched={digest.fetched} now={digest.now} cutoff={digest.cutoff} /> : null}
        {tab === "triage" ? <TriagePanel inWindow={digest.fetched.items} triage={digest.triage} settings={settings} /> : null}
        {tab === "summaries" ? <SummariesPanel summaries={digest.summaries} scrape={digest.scrape} /> : null}
        {tab === "rank" ? <RankPanel candidates={digest.triage?.candidates ?? []} rank={digest.rank} /> : null}
        {tab === "markets" ? (
          <MarketsPanel markets={digest.markets} histories={digest.histories} saved={morning.saved} stored={STORED_ROWS.length} />
        ) : null}
        {tab === "email" ? (
          <EmailPreview
            digest={digest}
            saved={morning.saved}
            quietDay={settings.quietDay}
            onQuietDay={(quietDay) => setSettings((s) => ({ ...s, quietDay }))}
          />
        ) : null}
      </div>

      <p className="font-mono text-[11px] leading-relaxed text-ink-3">
        Synthetic throughout: invented feeds, sources, headlines, article pages, prices and price sources, with the run
        fixed at 09:10 AEST on Wed 16 Sep 2026. Ported from production, not imitated: parse_date and its fix for a source
        that writes Sept; fetch_feeds&rsquo; dedupe on the link without its query string, in feed priority order, and the
        24-hour cutoff; triage&rsquo;s limit of round(max stories × triage factor), its skip when nothing needs cutting
        and its fail-open; scrape_bodies&rsquo; scrapable-only rule and the 7,000-character cap; summarise_one&rsquo;s
        120-character skip and how it reads tags and the policy flag; shorten&rsquo;s 30 words plus 3 of grace; rank&rsquo;s
        same-event duplicates and its fallback when the call fails; subject_for, render and render_text; _spark; Quote.change,
        the 14-day trend and the cattle reader&rsquo;s sale-day collapse; history.merge and save. Precomputed: every
        model answer (the triage keep list, each summary with its tags and policy flag, the rank order and the same-event
        groups), written once for this morning and parsed by production&rsquo;s code; the notes on why a story was kept
        when unsure or is not policy are a reader&rsquo;s, not the model&rsquo;s. Tokens are estimated from one real
        run&rsquo;s per-story rates, without the rank call. Simulated: the network, the Resend send and the git push.
        Left out: the prompts beyond the policy rule, the wheat, aviation and jet fuel boards, cotton&rsquo;s futures and
        grades, petrol and the city spread on the fuel board, and the email&rsquo;s HTML itself: the preview is React,
        and its charts are drawn by hand where production uses table-cell bars and a Pillow image.
      </p>
    </div>
  );
}
