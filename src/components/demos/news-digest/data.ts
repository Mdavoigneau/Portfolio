/**
 * One invented weekday morning for the digest: Wed 16 Sep 2026, 09:10 AEST.
 *
 * Every source, headline, link and price below is made up. The feeds are
 * listed in priority order, the way production lists its real ones: trade
 * press first, then industry bodies and a government department, general
 * news last. That order is the digest's Australian bias (there is no keyword
 * filter), and it decides which copy dedupe keeps when two feeds carry the
 * same link.
 *
 * The morning is written so that each rule has something to do:
 *   - the same link four times over, differing only by a query string or a
 *     trailing slash;
 *   - seven entries older than 24 hours, one of them a year old;
 *   - a source that writes September as "Sept";
 *   - three events covered by two sources each;
 *   - stories that look like policy but are not (lobbying, commentary, a
 *     court case, a call for action, company news, a review);
 *   - a transport bill whose headline hides what it does for farm freight.
 *
 * PRECOMPUTED, not live: TRIAGE_KEEP, ANSWERS, RANK_ORDER and SAME_EVENT are
 * the model's side of the morning, what its triage, summary and rank calls
 * answer. ./morning.ts serves them as JSON in place of the OpenAI client.
 * Market series are seeded (mulberry32), so every visit sees the same prices.
 */

import { addDays, weekdayIndex } from "./logic";
import type { Feed, FeedEntry, FeedSource, IndicatorRow, MarketSources, Page, Point, StoredRow } from "./logic";

/** The fixed run: 09:10 AEST on Wed 16 Sep 2026, which is 23:10 UTC the day before. */
export const NOW = Date.UTC(2026, 8, 15, 23, 10);
export const TODAY = "2026-09-16";

// ---------------------------------------------------------------- feeds

export const FEEDS = {
  ydNews: { id: "yd-news", url: "https://yardings.example/news/feed", source: "Yardings", kind: "Trade press", scrapable: true },
  gsNews: { id: "gs-news", url: "https://grainstack.example/news/feed", source: "Grainstack", kind: "Trade press", scrapable: true },
  rrNews: { id: "rr-news", url: "https://rowcropreview.example/feed", source: "Rowcrop Review", kind: "Trade press", scrapable: true },
  ppa: {
    id: "ppa",
    url: "https://pastoralproducers.example/media/rss",
    source: "Pastoral Producers Alliance",
    kind: "Industry body",
    scrapable: true,
    note: "Keeps a rolling year of items, and writes September as Sept.",
  },
  cc: {
    id: "cc",
    url: "https://wintercrop.example/news/feed",
    source: "Winter Crop Council",
    kind: "Industry body",
    scrapable: false,
    note: "Carries the full text in the feed, so nothing is scraped.",
  },
  drt: { id: "drt", url: "https://ruralmarkets.gov.example/media-releases/rss", source: "Department of Rural Markets", kind: "Government", scrapable: true },
  ydMarkets: { id: "yd-markets", url: "https://yardings.example/markets/feed", source: "Yardings", kind: "Trade press", scrapable: true },
  gsMarkets: { id: "gs-markets", url: "https://grainstack.example/markets/feed", source: "Grainstack", kind: "Trade press", scrapable: true },
  wbNational: { id: "wb-national", url: "https://wattlebird.example/rss/national", source: "Wattlebird News", kind: "General news", scrapable: true },
  wbBusiness: { id: "wb-business", url: "https://wattlebird.example/rss/business", source: "Wattlebird News", kind: "General news", scrapable: true },
  bwMarkets: {
    id: "bw-markets",
    url: "https://bellwether.example/rss/markets",
    source: "Bellwether Business",
    kind: "General news",
    scrapable: false,
    note: "Paywalled: pages are never fetched, and the feed gives one line.",
  },
} as const satisfies Record<string, Feed>;

// ---------------------------------------------------------------- stories

/** The JSON one summary call returns. Production asks for exactly these keys. */
export interface SummaryAnswer {
  readonly summary: string;
  readonly tags: readonly string[];
  readonly policy: boolean;
}

/** An entry as the feed sends it, plus what the rest of the morning knows about it. */
interface Story extends FeedEntry {
  /** the article page: HTTP status and the length of the text extracted from it */
  readonly page?: Page;
  /** PRECOMPUTED: what the summary call answers for this story */
  readonly answer?: SummaryAnswer;
  /** a reader's note, not model output: why a story that looks like policy is not flagged */
  readonly notPolicy?: string;
}

const ok = (text: number): Page => ({ status: 200, text });
const REFUSED: Page = { status: 403, text: 0 };
const answer = (summary: string, tags: readonly string[], policy = false): SummaryAnswer => ({ summary, tags, policy });

const YD_NEWS: Story[] = [
  {
    id: "yd-1",
    published: "Wed, 16 Sep 2026 06:15:00 +1000",
    title: "Feeder steer indicator climbs to 18-month high as northern restockers return",
    link: "https://yardings.example/news/feeder-steer-indicator-18-month-high",
    summary:
      "<p>Restocker &amp; feedlot competition lifted the national feeder steer indicator 11c to 438c/kg liveweight on Tuesday, its highest close since March last year, as spring rain reached the north.</p>",
    page: ok(4860),
    answer: answer(
      "The feeder steer indicator rose 11c to 438c/kg liveweight, an 18-month high, as spring rain in the north brought restockers back to compete with feedlot buyers.",
      ["cattle", "saleyards"]
    ),
  },
  {
    id: "yd-2",
    published: "Tue, 15 Sep 2026 17:40:00 +1000",
    title: "Indonesia issues permits for 140,000 more feeder cattle",
    link: "https://yardings.example/news/indonesia-permits-140000-more-feeder-cattle",
    summary:
      "Indonesia has approved import permits for a further 140,000 head of Australian feeder cattle for the final quarter, easing exporter concerns about a slow end to the year.",
    page: ok(3920),
    answer: answer(
      "Indonesia approved permits for another 140,000 Australian feeder cattle in the final quarter, lifting live export volumes and supporting northern prices after a slow winter shipping run.",
      ["cattle", "live export", "indonesia"],
      true
    ),
  },
  {
    id: "yd-3",
    published: "Tue, 15 Sep 2026 15:10:00 +1000",
    title: "Carriers want fuel rebates widened as diesel nears $2 a litre",
    link: "https://yardings.example/news/carriers-fuel-rebates-diesel-2-a-litre",
    summary:
      "Livestock carriers say pump diesel near $2 a litre is squeezing margins on long hauls, and the Pastoral Producers Alliance wants rebates widened to cover more on-road haulage.",
    page: ok(3410),
    answer: answer(
      "The Pastoral Producers Alliance is lobbying for wider fuel rebates on livestock haulage, saying pump diesel near $2 a litre is cutting carrier margins on long hauls.",
      ["livestock transport", "fuel"]
    ),
    notPolicy: "lobbying",
  },
  {
    id: "yd-4",
    published: "Tue, 15 Sep 2026 13:25:00 +1000",
    title: "Lamb prices ease as spring supply builds in southern yards",
    link: "https://yardings.example/news/lamb-prices-ease-spring-supply",
    summary:
      "Trade lamb prices slipped 14c to 905c/kg carcase weight as the first big spring drafts arrived, though processors kept paying a premium for heavy lambs.",
    page: ok(3050),
    answer: answer(
      "Trade lamb prices fell 14c to 905c/kg carcase weight as early spring lambs reached southern saleyards, while processors still paid premiums for heavy lambs.",
      ["lamb", "saleyards"]
    ),
  },
  {
    id: "yd-5",
    published: "Tue, 15 Sep 2026 19:05:00 +1000",
    title: "Two processors regain their China listing",
    link: "https://yardings.example/news/two-processors-regain-china-listing",
    summary:
      "Two northern beef plants are back on China's list of approved exporters after 14 months, restoring an estimated 9 per cent of chilled beef export capacity to that market.",
    page: ok(4120),
    answer: answer(
      "China restored export access for two northern beef plants after a 14-month suspension, returning about 9 per cent of Australia's chilled beef capacity to that market.",
      ["beef", "market access", "china"],
      true
    ),
  },
  {
    id: "yd-6",
    published: "Tue, 15 Sep 2026 11:30:00 +1000",
    title: "Feedlot numbers hold near record as feed grain costs ease",
    link: "https://yardings.example/news/feedlot-numbers-near-record",
    summary:
      "Cattle on feed held above 1.4 million head in the June quarter, with cheaper feed grain offsetting higher feeder prices for most lotfeeders, a quarterly survey shows.",
    page: ok(5240),
    answer: answer(
      "Cattle on feed stayed above 1.4 million head through the June quarter, as cheaper feed grain offset dearer feeder cattle for most lotfeeders.",
      ["cattle", "feedlots", "feed grain"]
    ),
  },
  {
    id: "yd-7",
    published: "Tue, 15 Sep 2026 10:05:00 +1000",
    title: "Opinion: the live export debate needs facts, not slogans",
    link: "https://yardings.example/news/opinion-live-export-debate-facts",
    summary:
      "Both sides of the live export argument have spent a year talking past each other. Here is what the shipping data actually shows about animal welfare at sea.",
    page: ok(6980),
    answer: answer(
      "A columnist argues the live export debate ignores shipping data showing mortality rates at record lows, and urges both sides to argue from evidence rather than slogans.",
      ["live export", "opinion"]
    ),
    notPolicy: "commentary",
  },
  {
    id: "yd-8",
    published: "Tue, 15 Sep 2026 08:52:00 +1000",
    title: "Weaner sales open strongly at northern yards",
    link: "https://yardings.example/news/weaner-sales-open-strongly",
    summary:
      "The first weaner sales of the spring run drew strong restocker interest, with steers under 280kg making up to 560c/kg liveweight.",
  },
];

const GS_NEWS: Story[] = [
  {
    id: "gs-1",
    published: "Tue, 15 Sep 2026 05:50:00 GMT",
    title: "Frost damage confirmed across 300,000 hectares of southern wheat",
    link: "https://grainstack.example/news/frost-damage-300000-hectares-southern-wheat",
    summary:
      "Agronomists have confirmed frost damage in early-sown wheat and barley across about 300,000 hectares, with yield losses of 20 to 60 per cent in the worst-hit paddocks.",
    page: ok(5610),
    answer: answer(
      "Frost has damaged early-sown wheat and barley across about 300,000 hectares in southern cropping regions, with agronomists expecting yield losses of 20 to 60 per cent in the worst paddocks.",
      ["wheat", "barley", "frost"]
    ),
  },
  {
    id: "gs-2",
    published: "Tue, 15 Sep 2026 01:15:00 GMT",
    title: "Bulk handler lifts receival and storage fees for harvest",
    link: "https://grainstack.example/news/bulk-handler-lifts-fees-harvest",
    summary:
      "The state's largest grain handler will charge growers 4 per cent more to receive and store grain this harvest, citing higher power and labour costs at its sites.",
    page: ok(2980),
    answer: answer(
      "A major bulk grain handler will raise receival and storage fees by 4 per cent this harvest, blaming power and labour costs, adding about $1.20 a tonne for growers.",
      ["grain", "harvest", "storage"]
    ),
    notPolicy: "company news",
  },
  {
    id: "gs-3",
    published: "Tue, 15 Sep 2026 00:20:00 GMT",
    title: "Canola forecast trimmed after a dry August in the west",
    link: "https://grainstack.example/news/canola-forecast-trimmed-dry-august",
    summary:
      "A dry August has cut the western canola forecast by 180,000 tonnes, though timely rain in the past week has steadied later-sown crops on heavier soils.",
    page: ok(12480),
    // Forty words and four tags: shorten() keeps the first sentence, and only three tags survive.
    answer: answer(
      "A dry August has cut the western canola forecast by 180,000 tonnes, with early crops on lighter soils losing the most yield potential. Rain in the past week has steadied later-sown crops, and some growers are now cutting hay instead.",
      ["Canola", "Oilseeds", "Seasonal Conditions", "Hay"]
    ),
  },
  {
    id: "gs-4",
    published: "Tue, 15 Sep 2026 22:30:00 GMT",
    title: "Growers urged to check headers before harvest fire season",
    link: "https://grainstack.example/news/check-headers-harvest-fire-season",
    summary:
      "Fire authorities want header and chaser bin checks done before the first crops come off, after machinery started a run of paddock fires last season.",
    page: ok(2140),
    answer: answer(
      "Fire authorities are asking growers to inspect headers and chaser bins before harvest starts, after machinery caused a run of paddock fires last season.",
      ["harvest", "fire safety"]
    ),
  },
  {
    id: "gs-5",
    published: "Tue, 15 Sep 2026 04:05:00 GMT",
    title: "Fertiliser importers flag a urea price rise for summer crops",
    link: "https://grainstack.example/news/urea-price-rise-summer-crops",
    summary:
      "Urea landed in Australia is up about $90 a tonne since July as Middle East supply tightens, and importers expect further rises before summer crop planting.",
    page: ok(3760),
    answer: answer(
      "Urea prices have risen about $90 a tonne since July on tighter Middle East supply, and importers expect more increases before summer crop planting begins.",
      ["fertiliser", "urea", "input costs"]
    ),
  },
  {
    id: "gs-6",
    published: "Tue, 15 Sep 2026 07:45:00 GMT",
    title: "Barley exports to China reach a three-year high",
    link: "https://grainstack.example/news/barley-exports-china-three-year-high/",
    summary:
      "August barley shipments to China were the largest in three years at 820,000 tonnes, as feed demand and malting purchases both lifted ahead of the new crop.",
    page: ok(3330),
    answer: answer(
      "Barley shipments to China reached 820,000 tonnes in August, the most in three years, on stronger feed demand and malting purchases, supporting new-crop barley bids.",
      ["barley", "exports", "china"]
    ),
  },
];

const RR_NEWS: Story[] = [
  {
    id: "rr-1",
    published: "Tue, 15 Sep 2026 12:40:00 +1000",
    title: "Cotton growers plan a smaller crop after a dry winter",
    link: "https://rowcropreview.example/cotton/smaller-crop-dry-winter",
    summary:
      "Irrigated cotton plantings are expected to fall about 15 per cent this season as low dam storages limit water, according to a survey of 140 growers.",
    page: ok(4410),
    answer: answer(
      "A grower survey points to irrigated cotton plantings about 15 per cent smaller this season, with low on-farm storages limiting water after a dry winter.",
      ["cotton", "water"]
    ),
  },
  {
    id: "rr-2",
    published: "Tue, 15 Sep 2026 16:30:00 +1000",
    title: "General security water allocation lifted to 34 per cent",
    link: "https://rowcropreview.example/water/general-security-allocation-34-per-cent",
    summary:
      "The state water department has raised general security allocations in the southern valley to 34 per cent after September inflows, up from 21 per cent in August.",
    page: ok(2760),
    answer: answer(
      "The state government lifted southern valley general security water allocations from 21 to 34 per cent after September inflows, giving irrigators more certainty before summer planting.",
      ["water", "irrigation", "cotton"],
      true
    ),
  },
  {
    id: "rr-3",
    published: "Tue, 15 Sep 2026 14:50:00 +1000",
    title: "Irrigators&#8217; class action over buyback valuations heads to trial",
    link: "https://rowcropreview.example/water/class-action-buyback-trial",
    summary:
      "A class action by 230 irrigators claiming water buybacks were undervalued will go to trial in February after court-ordered mediation failed to reach a settlement.",
    page: ok(3980),
    // One forty-word sentence: shorten() finds no full stop to cut at, so it cuts at 30 words.
    answer: answer(
      "A class action brought by 230 irrigators, who claim the government's water buyback program undervalued their entitlements by paying below market rates in two valleys, will now go to trial in February after court-ordered mediation failed to reach any settlement.",
      ["water", "courts"]
    ),
    notPolicy: "a court case",
  },
  {
    id: "rr-4",
    published: "Tue, 15 Sep 2026 10:15:00 +1000",
    title: "Wet weather halts cane crushing at three northern mills",
    link: "https://rowcropreview.example/sugar/wet-weather-halts-crushing",
    summary:
      "Rain stopped harvesting at three northern mills for four days, and millers now expect the crush to run into late December if conditions do not improve.",
    page: ok(2350),
    answer: answer(
      "Four days of rain stopped cane harvesting at three northern sugar mills, and millers now expect this season's crush to run into late December.",
      ["sugar", "harvest"]
    ),
  },
];

const PPA: Story[] = [
  {
    id: "ppa-1",
    published: "Tue, 15 Sept 2026 16:05:00 +1000",
    title: "Wool market lifts for a third straight sale",
    link: "https://pastoralproducers.example/media/wool-market-third-straight-sale",
    summary:
      "The wool market's benchmark indicator rose 22c to 1,218c/kg clean this week, its third gain in a row, as mills restocked ahead of the northern winter.",
    page: ok(2640),
    answer: answer(
      "The wool market's benchmark indicator rose 22c to 1,218c/kg clean, a third straight gain, as overseas mills restocked before the northern hemisphere winter.",
      ["wool"]
    ),
  },
  {
    id: "ppa-2",
    published: "Tue, 15 Sept 2026 11:20:00 +1000",
    title: "Alliance calls for a jointly funded wild dog program",
    link: "https://pastoralproducers.example/media/wild-dog-program-call",
    summary:
      "The Alliance has asked all governments to jointly fund wild dog control, saying sheep losses on tableland properties rose sharply over winter.",
    page: ok(2210),
    answer: answer(
      "The Pastoral Producers Alliance is urging governments to jointly fund wild dog control after a sharp rise in sheep losses over winter, though no funding has been committed.",
      ["sheep", "wild dogs"]
    ),
    notPolicy: "a call for action",
  },
  {
    id: "ppa-3",
    published: "Mon, 14 Sept 2026 15:40:00 +1000",
    title: "Lamb marking rates strong after a mild winter",
    link: "https://pastoralproducers.example/media/lamb-marking-rates-strong",
    summary:
      "Members report lamb marking rates of 110 to 130 per cent in most districts after a mild, dry winter with few cold snaps during lambing.",
  },
  {
    id: "ppa-4",
    published: "Thu, 10 Sept 2026 09:00:00 +1000",
    title: "Wool clip estimate revised up",
    link: "https://pastoralproducers.example/media/wool-clip-estimate-revised",
    summary: "The national shorn wool estimate has been revised up 2 per cent to 262 million kilograms on heavier cut per head than expected.",
  },
  {
    id: "ppa-5",
    published: "Wed, 17 Sept 2025 10:00:00 +1000",
    title: "Annual producer survey results released",
    link: "https://pastoralproducers.example/media/annual-producer-survey-2025",
    summary:
      "Our annual survey of 1,200 producers shows confidence steady, with labour and input costs again the top concerns for the year ahead.",
  },
];

const CC: Story[] = [
  {
    id: "cc-1",
    published: "Tue, 15 Sep 2026 02:00:00 +0000",
    title: "September outlook: a 31.2 million tonne winter crop",
    link: "https://wintercrop.example/news/september-crop-outlook",
    summary:
      "Our September outlook puts the national winter crop at 31.2 million tonnes, down 6 per cent on last season, with frost and a dry August in the west the main drags.",
    content: [{ chars: 2870 }],
    answer: answer(
      "The Winter Crop Council forecasts a 31.2 million tonne national winter crop, 6 per cent below last season, mainly because of southern frost and a dry August in the west.",
      ["winter crop", "wheat", "forecast"]
    ),
  },
  {
    id: "cc-2",
    published: "Tue, 15 Sep 2026 06:35:00 +0000",
    title: "Why growers need a say in rail access pricing",
    link: "https://wintercrop.example/news/rail-access-pricing-growers",
    summary:
      "Rail access charges for grain are set without growers at the table. Our submission to the access regulator's review argues they should be, and explains why.",
    content: [{ chars: 3140 }],
    answer: answer(
      "The Winter Crop Council argues growers should help set rail access charges for grain freight, outlining its submission to the access regulator's pricing review.",
      ["grain freight", "rail"]
    ),
    notPolicy: "lobbying",
  },
  {
    id: "cc-3",
    published: "Tue, 15 Sep 2026 22:00:00 +0000",
    title: "Levy-funded grants open for on-farm storage trials",
    link: "https://wintercrop.example/news/storage-trial-grants",
    summary:
      "Grants of up to $20,000 for grower trials of new grain storage and aeration systems open on 1 October, funded from the research levy growers already pay.",
    content: [{ chars: 1860 }],
    answer: answer(
      "The Winter Crop Council will open levy-funded grants of up to $20,000 on 1 October for grower trials of grain storage and aeration systems.",
      ["grain storage", "research"]
    ),
    notPolicy: "an industry body's money, not a government's",
  },
  {
    id: "cc-4",
    published: "Fri, 11 Sep 2026 03:00:00 +0000",
    title: "Spring field day dates announced",
    link: "https://wintercrop.example/news/spring-field-days",
    summary:
      "Eight spring field days will run across the cropping belt from 6 October, covering frost-tolerant varieties, stubble management and harvest logistics.",
    content: [{ chars: 1200 }],
  },
];

const DRT: Story[] = [
  {
    id: "drt-1",
    published: "Tue, 15 Sep 2026 13:00:00 +1000",
    title: "$48 million drought resilience round opens on 1 October",
    link: "https://ruralmarkets.gov.example/media-releases/drought-resilience-round",
    summary:
      "<p>Farm businesses can apply from 1&nbsp;October for grants of up to $50,000 for water infrastructure, fodder storage and shade, under a new $48 million round.</p>",
    page: ok(2480),
    answer: answer(
      "The federal government announced a $48 million drought resilience round, offering farm businesses grants of up to $50,000 for water infrastructure, fodder storage and shade from 1 October.",
      ["drought", "grants"],
      true
    ),
  },
  {
    id: "drt-2",
    published: "Tue, 15 Sep 2026 18:20:00 +1000",
    title: "Minister welcomes Indonesian permit decision",
    link: "https://ruralmarkets.gov.example/media-releases/indonesian-permit-decision",
    summary:
      "The Minister for Rural Markets has welcomed Indonesia's decision to issue permits for an additional 140,000 Australian feeder cattle in the final quarter of the year.",
    page: ok(1240),
    answer: answer(
      "The Minister for Rural Markets welcomed Indonesia's approval of permits for 140,000 more Australian feeder cattle, calling it a vote of confidence in the trade's animal welfare standards.",
      ["live export", "cattle"],
      true
    ),
  },
  {
    id: "drt-3",
    published: "Tue, 15 Sep 2026 15:45:00 +1000",
    title: "Fruit fly control area declared after two detections",
    link: "https://ruralmarkets.gov.example/media-releases/fruit-fly-control-area",
    summary:
      "A 15-kilometre control area now applies around two fruit fly detections in a southern horticulture district, restricting movement of host fruit and vegetables.",
    page: ok(2050),
    answer: answer(
      "Biosecurity officials declared a 15-kilometre fruit fly control area around two detections in a southern horticulture district, restricting movement of host produce until further notice.",
      ["biosecurity", "horticulture", "fruit fly"],
      true
    ),
  },
  {
    id: "drt-4",
    published: "Tue, 15 Sep 2026 11:05:00 +1000",
    title: "Red meat export certification fees to rise from January",
    link: "https://ruralmarkets.gov.example/media-releases/export-certification-fees",
    summary:
      "Fees for export certification of red meat will rise 6 per cent on 1 January, the outcome of the department's cost-recovery review of export services.",
    page: ok(1780),
    answer: answer(
      "Export certification fees for red meat will rise 6 per cent from 1 January under the department's cost-recovery review, adding to processors' costs on every export consignment.",
      ["red meat", "exports", "fees"],
      true
    ),
  },
  {
    id: "drt-5",
    published: "Mon, 14 Sep 2026 16:00:00 +1000",
    title: "Minister to visit northern pastoral districts",
    link: "https://ruralmarkets.gov.example/media-releases/minister-northern-visit",
    summary:
      "The Minister for Rural Markets will meet producers, carriers and exporters across the northern pastoral districts over three days next week.",
  },
];

const YD_MARKETS: Story[] = [
  {
    id: "ydm-1",
    published: "Wed, 16 Sep 2026 06:15:00 +1000",
    title: "Feeder steer indicator climbs to 18-month high",
    link: "https://yardings.example/news/feeder-steer-indicator-18-month-high?utm_source=rss&utm_medium=markets",
    summary:
      "Restocker and feedlot competition lifted the national feeder steer indicator 11c to 438c/kg liveweight on Tuesday, its highest close since March last year.",
  },
  {
    id: "ydm-2",
    published: "Tue, 15 Sep 2026 21:30:00 +1000",
    title: "US beef imports hit a record as the American herd shrinks",
    link: "https://yardings.example/markets/us-beef-imports-record",
    summary:
      "US imports of lean manufacturing beef reached a record in August as the American cow herd fell to a 70-year low, supporting Australian export prices.",
    page: ok(3640),
    answer: answer(
      "US lean beef imports hit a record in August with the American herd at a 70-year low, keeping demand and prices firm for Australian manufacturing beef exporters.",
      ["beef", "exports", "united states"]
    ),
  },
  {
    id: "ydm-3",
    published: "Tue, 15 Sep 2026 22:10:00 +1000",
    title: "Brazil's beef exports climb to a monthly record",
    link: "https://yardings.example/markets/brazil-beef-exports-record",
    summary:
      "Brazilian beef shipments reached 290,000 tonnes in August, a monthly record, with China taking more than half and the Middle East much of the rest.",
    page: ok(2910),
    answer: answer(
      "Brazil shipped a record 290,000 tonnes of beef in August, more than half to China, adding competition for Australian exporters in Asian markets.",
      ["beef", "brazil", "exports"]
    ),
  },
  {
    id: "ydm-4",
    published: "Tue, 15 Sep 2026 20:00:00 +1000",
    title: "New Zealand lamb supply forecast to fall 5 per cent",
    link: "https://yardings.example/markets/new-zealand-lamb-supply",
    summary:
      "New Zealand's lamb crop is forecast 5 per cent smaller this season, tightening supply into the UK and EU markets where Australian lamb competes.",
    page: ok(2470),
    answer: answer(
      "New Zealand's lamb crop is forecast to fall 5 per cent this season, reducing supply to the UK and EU markets where Australian lamb competes.",
      ["lamb", "new zealand"]
    ),
  },
  {
    id: "ydm-5",
    published: "Wed, 16 Sep 2026 05:30:00 +1000",
    title: "Cattle market wrap: prices firm across most categories",
    link: "https://yardings.example/markets/cattle-market-wrap",
    summary:
      "Most categories firmed at the week's early sales, led by restocker steers and heavy cows, on yardings that were up on the same sales last week.",
    page: ok(1980),
    answer: answer(
      "Early-week cattle sales firmed across most categories, led by restocker steers and heavy cows, on yardings that were larger than last week's.",
      ["cattle", "saleyards"]
    ),
  },
];

const GS_MARKETS: Story[] = [
  {
    id: "gsm-1",
    published: "Tue, 15 Sep 2026 07:45:00 GMT",
    title: "Barley exports to China hit a three-year high",
    link: "https://grainstack.example/news/barley-exports-china-three-year-high/?utm_source=rss&utm_medium=markets",
    summary:
      "August barley shipments to China were the largest in three years at 820,000 tonnes, as feed demand and malting purchases both lifted.",
  },
  {
    id: "gsm-2",
    published: "Tue, 15 Sep 2026 21:50:00 GMT",
    title: "US wheat futures rally on Black Sea export curbs",
    link: "https://grainstack.example/markets/us-wheat-futures-rally",
    summary:
      "Benchmark US wheat futures rose 4 per cent overnight after Russia signalled tighter export quotas, lifting Australian new-crop bids at port by about $8 a tonne.",
    // The page is a subscriber stub: shorter than the excerpt, so the excerpt stays.
    page: ok(104),
    answer: answer(
      "US wheat futures rose 4 per cent overnight as Russia signalled tighter export quotas, lifting Australian new-crop wheat bids at port by about $8 a tonne.",
      ["wheat", "futures", "exports"]
    ),
  },
  {
    id: "gsm-3",
    published: "Tue, 15 Sep 2026 19:20:00 GMT",
    title: "US corn and soybean outlook trimmed after a dry August",
    link: "https://grainstack.example/markets/us-corn-soybean-outlook",
    summary:
      "The monthly US crop outlook cut corn and soybean yields after a hot, dry August across the Midwest, though stocks remain comfortable going into harvest.",
    page: ok(2620),
    answer: answer(
      "A hot, dry August led to lower US corn and soybean yield forecasts, though comfortable stocks limit the flow-on to Australian feed grain and oilseed prices.",
      ["corn", "soybeans", "united states"]
    ),
  },
  {
    id: "gsm-4",
    published: "Tue, 15 Sep 2026 22:40:00 GMT",
    title: "Grain market wrap: new-crop wheat bids up $8 at port",
    link: "https://grainstack.example/markets/grain-market-wrap",
    summary:
      "Port bids for new-crop milling wheat rose $8 to $372 a tonne overnight, with canola steady and barley firmer on export interest from Asian buyers.",
    page: ok(1640),
    answer: answer(
      "New-crop milling wheat bids rose $8 to $372 a tonne at port, with canola steady and barley firmer on export interest.",
      ["wheat", "canola", "barley"]
    ),
  },
];

const WB_NATIONAL: Story[] = [
  {
    id: "wb-1",
    published: "Tue, 15 Sep 2026 18:05:00 +1000",
    title: "Indonesia approves 140,000 more Australian cattle",
    link: "https://yardings.example/news/indonesia-permits-140000-more-feeder-cattle?ref=wattlebird",
    summary:
      "From our rural partner: Indonesia has approved import permits for a further 140,000 head of Australian feeder cattle for the final quarter.",
  },
  {
    id: "wb-2",
    published: "Tue, 15 Sep 2026 18:45:00 +1000",
    title: "Frost wipes out crops across the south",
    link: "https://wattlebird.example/national/frost-wipes-out-crops",
    summary:
      "Farmers across the southern grain belt are counting the cost of the worst frost in a decade, with some paddocks a total loss just weeks from harvest.",
    // This page answered 403 this morning, so the model works from the excerpt.
    page: REFUSED,
    answer: answer(
      "Southern grain growers are counting the cost of the worst frost in a decade, with some paddocks a total loss just weeks from harvest.",
      ["frost", "grain"]
    ),
  },
  {
    id: "wb-3",
    published: "Tue, 15 Sep 2026 20:15:00 +1000",
    title: "Upper house passes transport omnibus bill",
    link: "https://wattlebird.example/national/transport-omnibus-bill-passes",
    summary:
      "The bill, which bundles 14 changes to road rules, vehicle registration and rail access, passed 31 votes to 29 after a late-night debate in the upper house.",
    page: ok(6120),
    // Thirty-three words: inside shorten()'s three words of grace, so it stays whole.
    answer: answer(
      "A new state transport law, passed in an omnibus bill, lets livestock and grain trucks use 220 more regional roads at higher mass limits from March, which carriers say will cut freight costs.",
      ["livestock transport", "grain freight", "roads"],
      true
    ),
  },
  {
    id: "wb-4",
    published: "Tue, 15 Sep 2026 17:00:00 +1000",
    title: "Three uncapped players named in rugby squad for spring tour",
    link: "https://wattlebird.example/national/rugby-squad-spring-tour",
    summary:
      "Three uncapped players are in the 34-man national squad for the five-test spring tour, with the coach backing youth over experience in the back row.",
    page: ok(4200),
    answer: answer(
      "Three uncapped players were named in a 34-man national rugby squad for a five-test spring tour, with the coach favouring young players over experienced ones.",
      ["rugby", "sport"]
    ),
  },
  {
    id: "wb-5",
    published: "Tue, 15 Sep 2026 12:30:00 +1000",
    title: "Treasurer flags a review of small business tax concessions",
    link: "https://wattlebird.example/national/small-business-tax-review",
    summary:
      "The review will look at instant asset write-off thresholds and loss carry-back rules, with a report due to the Treasurer before the May budget.",
    page: ok(4780),
    answer: answer(
      "A federal review of small business tax concessions, including instant asset write-off thresholds, could affect farm machinery purchases, with its report due before the May budget.",
      ["tax", "machinery"]
    ),
    notPolicy: "a review, not yet a decision",
  },
  {
    id: "wb-6",
    published: "Tue, 15 Sep 2026 23:40:00 +1000",
    title: "Pacific leaders press for faster climate finance",
    link: "https://wattlebird.example/national/pacific-leaders-climate-finance",
    summary:
      "Leaders from 18 Pacific nations are meeting this week to press wealthy countries for faster climate finance, with adaptation funding the main sticking point.",
    page: ok(3560),
    answer: answer(
      "Leaders of 18 Pacific nations are meeting this week to press wealthy countries to speed up climate finance, with adaptation funding the main sticking point.",
      ["foreign affairs", "climate"]
    ),
  },
  {
    id: "wb-7",
    published: "Wed, 16 Sep 2026 07:20:00 +1000",
    title: "Network outage leaves 200,000 homes offline",
    link: "https://wattlebird.example/national/network-outage-homes-offline",
    summary:
      "A fault in a core router left about 200,000 homes without internet for most of the evening, and the telco says it is still investigating the cause.",
    page: ok(2890),
    answer: answer(
      "A core router fault cut internet access to about 200,000 homes for most of the evening, and the telco says it is still investigating the cause.",
      ["telecommunications"]
    ),
  },
  {
    id: "wb-8",
    published: "Tue, 15 Sep 2026 14:00:00 +1000",
    title: "Spring racing crowds tipped to top 300,000",
    link: "https://wattlebird.example/national/spring-racing-crowds",
    summary:
      "Organisers expect record crowds across the four-day spring racing carnival, with hotel bookings already above last year's levels for the opening weekend.",
    page: ok(2310),
    answer: answer(
      "Organisers expect more than 300,000 people across the four-day spring racing carnival, with hotel bookings for the opening weekend already above last year's.",
      ["racing", "events"]
    ),
  },
];

const WB_BUSINESS: Story[] = [
  {
    id: "wbb-1",
    published: "Tue, 15 Sep 2026 12:30:00 +1000",
    title: "Treasurer flags a review of small business tax concessions",
    link: "https://wattlebird.example/national/small-business-tax-review?utm_source=rss&utm_campaign=business",
    summary:
      "The review will look at instant asset write-off thresholds and loss carry-back rules, with a report due to the Treasurer before the May budget.",
  },
  {
    id: "wbb-2",
    published: "Tue, 15 Sep 2026 20:40:00 +1000",
    title: "China reopens to two northern meatworks",
    link: "https://wattlebird.example/business/china-reopens-northern-meatworks",
    summary:
      "Two meatworks shut out of China for more than a year can resume exports, a win for regional jobs and for the processors' export earnings.",
    page: ok(3120),
    answer: answer(
      "China has cleared two northern meatworks to resume beef exports after more than a year, a boost for regional jobs and processors' export earnings.",
      ["beef", "china", "exports"],
      true
    ),
  },
  {
    id: "wbb-3",
    published: "Tue, 15 Sep 2026 16:20:00 +1000",
    title: "Tech stocks lead the share market higher",
    link: "https://wattlebird.example/business/tech-stocks-lead-market",
    summary:
      "Technology shares rose 2.3 per cent as bond yields eased, lifting the broader market to a two-week high, with software and payments companies leading.",
    page: ok(2240),
    answer: answer(
      "Technology shares rose 2.3 per cent as bond yields eased, lifting the broader share market to a two-week high, led by software and payments companies.",
      ["shares", "technology"]
    ),
  },
  {
    id: "wbb-4",
    published: "Tue, 15 Sep 2026 11:45:00 +1000",
    title: "Household spending lifts for a third month",
    link: "https://wattlebird.example/business/household-spending-third-month",
    summary:
      "Household spending rose 0.4 per cent in August, with food and dining out the biggest contributors, as easing inflation lifted consumer confidence.",
    page: ok(2560),
    answer: answer(
      "Household spending rose 0.4 per cent in August for a third straight monthly gain, led by food and dining out, as easing inflation lifted consumer confidence.",
      ["economy", "retail"]
    ),
  },
  {
    id: "wbb-5",
    published: "Tue, 15 Sep 2026 15:30:00 +1000",
    title: "Economists split ahead of next week's rate decision",
    link: "https://wattlebird.example/business/economists-split-rate-decision",
    summary:
      "Of 24 economists surveyed, 13 expect the cash rate to stay on hold next week and 11 expect a cut, after softer jobs figures last month.",
    page: ok(2730),
    answer: answer(
      "Economists are split on next week's interest rate decision, with 13 of 24 expecting no change and 11 tipping a cut after softer jobs figures.",
      ["interest rates", "economy"]
    ),
  },
];

/** Paywalled: one line in the feed and no page, so these never reach the model. */
const BW_MARKETS: Story[] = [
  {
    id: "bw-1",
    published: "Tue, 15 Sep 2026 06:10:00 GMT",
    title: "Agribusiness lender lifts its farm loan book 9 per cent",
    link: "https://bellwether.example/markets/agribusiness-lender-loan-book",
    summary: "Farm lending grew 9 per cent in the year to June as land values held.",
  },
  {
    id: "bw-2",
    published: "Tue, 15 Sep 2026 03:30:00 GMT",
    title: "Fertiliser maker's profit falls on gas costs",
    link: "https://bellwether.example/markets/fertiliser-maker-profit-falls",
    summary: "Annual profit fell 18 per cent as higher gas prices squeezed ammonia margins.",
  },
  {
    id: "bw-3",
    published: "Tue, 15 Sep 2026 08:15:00 GMT",
    title: "Iron ore slips as steel output slows",
    link: "https://bellwether.example/markets/iron-ore-slips",
    summary: "Iron ore fell 2 per cent as mills cut output.",
  },
  {
    id: "bw-4",
    published: "Mon, 14 Sep 2026 06:00:00 GMT",
    title: "Weekly commodities wrap",
    link: "https://bellwether.example/markets/weekly-commodities-wrap",
    summary: "Energy led a mixed week for commodities as gold eased.",
  },
  {
    id: "bw-5",
    published: "Tue, 15 Sep 2026 05:40:00 GMT",
    title: "Bank shares fall on a margin squeeze",
    link: "https://bellwether.example/markets/bank-shares-margin-squeeze",
    summary: "The big banks lost 1.8 per cent as deposit competition squeezed margins.",
  },
];

/** Entries only the quiet day carries. */
const QUIET_ONLY: Story[] = [
  {
    id: "qyd-2",
    published: "Mon, 14 Sep 2026 14:10:00 +1000",
    title: "Saleyard upgrades funded in three shires",
    link: "https://yardings.example/news/saleyard-upgrades-three-shires",
    summary:
      "Three shire saleyards will share $6.4 million for new roofing, soft flooring and truck wash bays under a regional infrastructure program.",
  },
  {
    id: "qrr-1",
    published: "Mon, 14 Sep 2026 11:00:00 +1000",
    title: "Cotton planting window opens with patchy soil moisture",
    link: "https://rowcropreview.example/cotton/planting-window-patchy-moisture",
    summary:
      "The cotton planting window opened this week, but soil moisture is patchy across dryland country and many growers will wait for a storm.",
  },
  {
    // The same link as yd-8 with a query string. yd-8 was too old, so its link was never marked seen.
    id: "qydm-1",
    published: "Tue, 15 Sep 2026 08:52:00 +1000",
    title: "Weaner sales open strongly",
    link: "https://yardings.example/news/weaner-sales-open-strongly?utm_source=rss&utm_medium=markets",
    summary:
      "The first weaner sales of the spring run drew strong restocker interest, with steers under 280kg making up to 560c/kg liveweight.",
  },
];

/** This morning's feeds, in priority order. */
export const FEED_SOURCES: readonly FeedSource[] = [
  { feed: FEEDS.ydNews, entries: YD_NEWS },
  { feed: FEEDS.gsNews, entries: GS_NEWS },
  { feed: FEEDS.rrNews, entries: RR_NEWS },
  { feed: FEEDS.ppa, entries: PPA },
  { feed: FEEDS.cc, entries: CC },
  { feed: FEEDS.drt, entries: DRT },
  { feed: FEEDS.ydMarkets, entries: YD_MARKETS },
  { feed: FEEDS.gsMarkets, entries: GS_MARKETS },
  { feed: FEEDS.wbNational, entries: WB_NATIONAL },
  { feed: FEEDS.wbBusiness, entries: WB_BUSINESS },
  { feed: FEEDS.bwMarkets, entries: BW_MARKETS },
];

const STORIES: readonly Story[] = [
  ...YD_NEWS, ...GS_NEWS, ...RR_NEWS, ...PPA, ...CC, ...DRT, ...YD_MARKETS, ...GS_MARKETS,
  ...WB_NATIONAL, ...WB_BUSINESS, ...BW_MARKETS, ...QUIET_ONLY,
];
const BY_ID = new Map(STORIES.map((s) => [s.id, s]));

function stories(...ids: string[]): Story[] {
  return ids.map((id) => {
    const s = BY_ID.get(id);
    if (!s) throw new Error(`unknown story ${id}`);
    return s;
  });
}

/**
 * The same morning with nothing new in it: four feeds come back empty and the
 * rest carry only what is older than 24 hours.
 */
export const QUIET_SOURCES: readonly FeedSource[] = [
  { feed: FEEDS.ydNews, entries: stories("yd-8", "qyd-2") },
  { feed: FEEDS.gsNews, entries: [] },
  { feed: FEEDS.rrNews, entries: stories("qrr-1") },
  { feed: FEEDS.ppa, entries: stories("ppa-3", "ppa-4", "ppa-5") },
  { feed: FEEDS.cc, entries: stories("cc-4") },
  { feed: FEEDS.drt, entries: stories("drt-5") },
  { feed: FEEDS.ydMarkets, entries: stories("qydm-1") },
  { feed: FEEDS.gsMarkets, entries: [] },
  { feed: FEEDS.wbNational, entries: [] },
  { feed: FEEDS.wbBusiness, entries: [] },
  { feed: FEEDS.bwMarkets, entries: stories("bw-4") },
];

/** The article pages the scraper would fetch, by story. */
export const PAGES: Readonly<Record<string, Page>> = Object.fromEntries(
  STORIES.flatMap((s) => (s.page ? [[s.id, s.page] as const] : []))
);

/** PRECOMPUTED: the summary call's answer for each story long enough to be worth a call. */
export const ANSWERS: Readonly<Record<string, SummaryAnswer>> = Object.fromEntries(
  STORIES.flatMap((s) => (s.answer ? [[s.id, s.answer] as const] : []))
);

/** Reader's notes, not model output: what keeps a policy-looking story's flag false, in the prompt's own terms. */
export const NOT_POLICY: Readonly<Record<string, string>> = Object.fromEntries(
  STORIES.flatMap((s) => (s.notPolicy ? [[s.id, s.notPolicy] as const] : []))
);

// ---------------------------------------------------------------- the model's side (precomputed)

/**
 * PRECOMPUTED: the triage call's choice, most promising first. Thirty-nine of
 * the 48 stories in the window; the other nine are sport, telecoms, racing,
 * equities, the wider economy and foreign affairs, which the prompt drops
 * unless they move Australian agricultural markets. The call returns the
 * first n of these.
 */
export const TRIAGE_KEEP: readonly string[] = [
  "yd-2", "yd-1", "gs-1", "drt-1", "gsm-2", "gs-5", "yd-3", "yd-4", "wb-2", "ppa-1",
  "rr-3", "gs-3", "bw-1", "drt-2", "gs-2", "ydm-2", "wb-3", "cc-1", "yd-5", "rr-2",
  "drt-4", "wbb-2", "drt-3", "yd-6", "rr-1", "gs-6", "rr-4", "ydm-3", "ppa-2", "yd-7",
  "cc-2", "gsm-4", "ydm-5", "gs-4", "cc-3", "ydm-4", "gsm-3", "bw-2", "wb-5",
];

/**
 * Reader's notes on the triage answer: stories it keeps only because the
 * prompt says to keep a story when unsure. The call returns ids, not reasons.
 */
export const KEPT_WHEN_UNSURE: Readonly<Record<string, string>> = {
  "wb-3": "The headline reads as general politics. The article turns out to open 220 more regional roads to heavier livestock and grain trucks.",
  "ydm-4": "Overseas supply, kept for what it does to Australian lamb's markets.",
  "gsm-3": "A US crop report, kept for its flow-on to feed grain prices.",
  "bw-2": "Company news, kept for what gas costs do to fertiliser.",
  "wb-5": "Tax policy in general, kept for farm machinery.",
};

/**
 * PRECOMPUTED: the rank call's order of significance across the whole window,
 * Australian stories first unless an overseas one clearly moves Australian
 * markets. The answer for a given set of candidates follows this order.
 */
export const RANK_ORDER: readonly string[] = [
  "gs-1", "wb-2", "yd-2", "drt-2", "yd-1", "wb-3", "drt-1", "gsm-2", "gs-5", "gs-3",
  "yd-5", "wbb-2", "yd-4", "ppa-1", "rr-2", "cc-1", "gs-2", "drt-4", "yd-3", "ydm-2",
  "drt-3", "yd-6", "rr-3", "rr-1", "gs-6", "bw-1", "rr-4", "ydm-3", "ppa-2", "yd-7",
  "cc-2", "ydm-4", "gs-4", "cc-3", "gsm-3", "gsm-4", "ydm-5", "wb-5", "bw-2", "wbb-4",
  "wbb-5", "wbb-3", "bw-3", "bw-5", "wb-7", "wb-8", "wb-6", "wb-4",
];

/** PRECOMPUTED: one event, several sources. The rank call keeps the first and lists the rest as duplicates. */
export const SAME_EVENT: readonly (readonly string[])[] = [
  ["gs-1", "wb-2"], // the southern frost
  ["yd-2", "drt-2"], // Indonesia's permits, reported and then welcomed
  ["yd-5", "wbb-2"], // two plants back on China's list
];

// ---------------------------------------------------------------- prices

/** mulberry32: a small seeded generator, so the invented prices are the same on every visit. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every weekday from one ISO date to another, inclusive, less any `skip` days. */
function weekdays(from: string, to: string, skip: readonly string[] = []): string[] {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const w = weekdayIndex(d);
    if (w !== 0 && w !== 6 && !skip.includes(d)) days.push(d);
  }
  return days;
}

/**
 * An invented price series that ends on the given closing values. It is
 * walked backwards from the end, so the days the email shows are fixed and
 * the days before them are seeded noise around a gentle drift.
 */
function series(days: readonly string[], ending: readonly number[], drift: number, noise: number, decimals: number, seed: number): Point[] {
  const rand = mulberry32(seed);
  const values = new Array<number>(days.length).fill(0);
  ending.forEach((v, i) => (values[days.length - ending.length + i] = v));
  for (let i = days.length - ending.length - 1; i >= 0; i--) {
    const next = values[i + 1] ?? 0;
    values[i] = Number((next - drift + (rand() * 2 - 1) * noise).toFixed(decimals));
  }
  return days.map((d, i) => [d, values[i] ?? 0] as const);
}

/**
 * A cattle indicator as its source publishes it: a row for every calendar
 * day, the last sale carried forward over weekends and non-sale days, so a
 * carried row repeats the sale's value and head count exactly.
 */
function indicatorRows(sales: readonly Point[], from: string, to: string, seed: number): IndicatorRow[] {
  const rand = mulberry32(seed);
  const byDay = new Map(sales);
  const rows: IndicatorRow[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const value = byDay.get(d);
    const prior = rows[rows.length - 1];
    if (value !== undefined) rows.push({ date: d, value, headCount: 600 + Math.floor(rand() * 4400) });
    else if (prior) rows.push({ date: d, value: prior.value, headCount: prior.headCount });
  }
  return rows;
}

// The source is asked for five weeks to yesterday, as production asks for it.
const CATTLE_FROM = addDays(TODAY, -35);
const CATTLE_TO = addDays(TODAY, -1);

const FEEDER = series(weekdays(CATTLE_FROM, CATTLE_TO), [427.0, 438.0], 0.9, 3.4, 1, 11);
/** No heavy steer sale on Tue 15 Sep: the source carries Monday's row forward. */
const HEAVY = series(weekdays(CATTLE_FROM, "2026-09-14"), [378.3, 382.5], 0.5, 3.0, 1, 23);
/** No processor cow sale on Fri 4 Sep. */
const COW = series(weekdays(CATTLE_FROM, CATTLE_TO, ["2026-09-04"]), [309.0, 306.4], 0.4, 2.8, 1, 37);

/** What yesterday's sends stored for cotton. The daily report has since put Mon 14 Sep at 541, not 539. */
const COTTON_STORED = series(weekdays("2026-08-17", "2026-09-14"), [539], 0.6, 4.5, 0, 53);
const DIESEL = series(weekdays("2026-08-05", "2026-09-15"), [180.2, 181.4], 0.12, 0.9, 1, 71);
const AUDUSD = series(weekdays("2026-07-01", "2026-09-15"), [0.6589, 0.6612], 0.0003, 0.0028, 4, 89);

/** What each invented price source hands over at 09:10. */
export const MARKET_SOURCES: MarketSources = {
  cattle: [
    { name: "Feeder steer", tier: "High", rows: indicatorRows(FEEDER, CATTLE_FROM, CATTLE_TO, 101) },
    { name: "Heavy steer", tier: "Mid", rows: indicatorRows(HEAVY, CATTLE_FROM, CATTLE_TO, 103) },
    { name: "Processor cow", tier: "Low", rows: indicatorRows(COW, CATTLE_FROM, CATTLE_TO, 107) },
  ],
  // The daily report: a price, and the previous trading day's beside it. No history.
  cotton: { date: "2026-09-15", today: 548, previous: 541 },
  diesel: DIESEL,
  audusd: AUDUSD,
};

const rows = (board: string, quote: string, points: readonly Point[]): StoredRow[] =>
  points.map(([date, value]) => ({ date, board, quote, value }));
const beforeTue = (p: Point): boolean => p[0] < "2026-09-15";

/**
 * The price file on its branch, as earlier sends left it: every
 * price up to Mon 14 Sep. Only an accepted send writes to it.
 */
export const STORED_ROWS: readonly StoredRow[] = [
  ...rows("Cattle", "Feeder steer", FEEDER.filter(beforeTue)),
  ...rows("Cattle", "Heavy steer", HEAVY.filter(beforeTue)),
  ...rows("Cattle", "Processor cow", COW.filter(beforeTue)),
  ...rows("Cotton", "Base grade spot", COTTON_STORED),
  ...rows("Fuel", "Diesel", DIESEL.filter(beforeTue)),
  ...rows("Australian dollar", "AUD/USD", AUDUSD.filter((p) => p[0] >= "2026-08-25" && beforeTue(p))),
];
