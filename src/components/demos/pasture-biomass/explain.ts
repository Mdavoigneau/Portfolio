/**
 * The miniature's own wording for what smooth() decided: why the signal is
 * what it is, and how the estimate was made. Not production code; it reads
 * the same constants, so the sentences cannot drift from the rules.
 */

import { GOOD_MIN_OBS, LONG_DAYS, MIN_CAPTURED, RECENT_DAYS, SHORT_DAYS, TREND_THRESHOLD } from "./logic";
import { fmtPct, fmtSigned } from "./format";
import type { PaddockView } from "./season";

const passes = (n: number): string => `${n} ${n === 1 ? "pass" : "passes"}`;
const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function signalReason(v: PaddockView): string {
  const { basis, captured } = v;
  if (v.signal === "none") return "Cloud covered all of it on this pass.";
  if (v.signal === "good") {
    const newest = basis.newestAge === 0 ? "the newest on this pass" : `the newest ${basis.newestAge} days ago`;
    return `${capitalise(passes(basis.passes))} in the last ${LONG_DAYS} days saw at least ${MIN_CAPTURED}% of it, ${newest}.`;
  }
  // Not good: too few passes count, or none of them is recent.
  const why =
    basis.passes < GOOD_MIN_OBS
      ? `only ${passes(basis.passes)} in the last ${LONG_DAYS} days count, and good needs ${GOOD_MIN_OBS}`
      : `none of the ${passes(basis.passes)} that count is from the last ${RECENT_DAYS} days`;
  if (v.signal === "low") {
    return `${capitalise(why)}. This pass saw ${fmtPct(captured)} of it, half or more, so the signal is low rather than poor.`;
  }
  const tooLittle = captured < MIN_CAPTURED ? ", too little to count" : "";
  return `${capitalise(why)}. This pass saw only ${fmtPct(captured)} of it${tooLittle}, so the signal is poor.`;
}

export const SIGNAL_RULE = `Good takes ${GOOD_MIN_OBS} passes in the last ${LONG_DAYS} days that each saw at least ${MIN_CAPTURED}% of the paddock, one of them in the last ${RECENT_DAYS}. Otherwise the signal is low if this pass saw half of it or more, poor if less, none if it saw nothing.`;

export function methodText(v: PaddockView): string {
  const { basis } = v;
  switch (basis.method) {
    case "mean":
      return `Mean of the ${passes(basis.recent)} in the last ${SHORT_DAYS} days, each weighted by how much of the paddock it saw.`;
    case "line": {
      const recent = basis.recent === 0 ? "No pass" : `Only ${passes(basis.recent)}`;
      const held = basis.held ? ", then held within 0.75 to 1.25 times the range seen" : "";
      return `${recent} in the last ${SHORT_DAYS} days, so a line through the ${passes(basis.passes)} of the last ${LONG_DAYS}, newer ones weighing more, read off at this date${held}.`;
    }
    case "single":
      return `Only one pass counts in the last ${LONG_DAYS} days, so it stands as the estimate.`;
    default:
      return `No pass in the last ${LONG_DAYS} days saw ${MIN_CAPTURED}% of it, so there is no estimate.`;
  }
}

export function trendText(v: PaddockView): string {
  if (v.trend === null || v.changeRate === null) return "Too few passes, or too close together, for a trend.";
  const rate = `${fmtSigned(v.changeRate)} kg DM/ha a day`;
  return v.trend === "Steady" ? `${rate}, within ${TREND_THRESHOLD} either way` : rate;
}
