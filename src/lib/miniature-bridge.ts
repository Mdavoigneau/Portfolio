import type { ToolCall } from "./agent-contract";

/**
 * How the ask rail reaches a miniature on the same page. The miniature registers one
 * function; the rail hands it a tool call and gets back what happened. The miniature
 * always runs the call through its own validator, the same one its forms use, so the
 * agent can ask for anything and still change only what the rules allow.
 */

export interface CallResult {
  /** the call as the miniature printed it */
  call: string;
  ok: boolean;
  /** the validator's verdict, in words */
  check: string;
  /** what changed or what was read; null when the call was refused */
  result: string | null;
}

export type Runner = (call: ToolCall) => Promise<CallResult>;

declare global {
  interface Window {
    __miniatures?: Record<string, Runner>;
  }
}

export function registerMiniature(projectId: string, run: Runner): () => void {
  const all = (window.__miniatures ??= {});
  all[projectId] = run;
  return () => {
    if (all[projectId] === run) delete all[projectId];
  };
}

/**
 * Bring the miniature into view (it only loads once it is visible), wait for it to
 * register, then run the call. null when there is no miniature to run it on.
 */
export async function runOnMiniature(projectId: string, call: ToolCall): Promise<CallResult | null> {
  document.getElementById("miniature")?.scrollIntoView({ block: "center" });
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const run = window.__miniatures?.[projectId];
    if (run) return run(call);
    await new Promise((r) => setTimeout(r, 120));
  }
  return null;
}
