import { useSyncExternalStore } from "react";
import { ASK_ENDPOINT, type AskMeta, type AskRequest, type AskResponse, type ProjectAnswer } from "@/lib/agent-contract";
import type { BriefView } from "@/lib/brief-view";

/**
 * The state of the ask box, shared by the islands on a page (the box lives on the rail,
 * the answer is printed on the sheet). A module-level store, read with
 * useSyncExternalStore, so two separately hydrated islands stay in step.
 *
 * The ledger and the matcher are imported on demand: a visitor who never asks never
 * downloads them.
 */

export interface BriefState {
  phase: "idle" | "asking" | "answered";
  /** what was asked */
  text: string;
  /** null while the general brief is showing */
  view: BriefView | null;
  /** one line under the box: how this answer was made, or why it was not */
  note: string;
  /** goes up with every new answer, so the sheet can replay its entrance */
  rev: number;
}

const IDLE: BriefState = { phase: "idle", text: "", view: null, note: "", rev: 0 };
let state: BriefState = IDLE;
const subscribers = new Set<() => void>();

function set(next: BriefState) {
  state = next;
  subscribers.forEach((notify) => notify());
}
function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
  };
}

export const useBrief = (): BriefState => useSyncExternalStore(subscribe, () => state, () => IDLE);

export function resetBrief() {
  set({ ...IDLE, rev: state.rev + 1 });
  if (window.scrollY > 0) window.scrollTo({ top: 0 });
}

/** POST to the agent Worker. null when it cannot be reached or does not answer in the contract's shape. */
async function post(req: AskRequest): Promise<AskResponse | null> {
  try {
    const res = await fetch(ASK_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal: AbortSignal.timeout(30_000),
    });
    const data: unknown = await res.json();
    return typeof data === "object" && data !== null && "ok" in data ? (data as AskResponse) : null;
  } catch {
    return null;
  }
}

const UNREACHABLE = "The agent could not be reached, so this is a keyword match over the ledger.";

/** How an answer was made, in one plain line. */
function noteFor(meta: AskMeta): string {
  if (meta.mode === "model") {
    return `Written by ${meta.model ?? "a model"} from the ledger, ${meta.tokens.toLocaleString("en-AU")} tokens.`;
  }
  switch (meta.reason) {
    case "budget_spent":
      return "Today's model budget is spent, so this is a keyword match over the ledger. The model is back at 00:00 UTC.";
    case "upstream_failed":
      return "The model could not answer just now, so this is a keyword match over the ledger.";
    case "no_key":
    case "no_challenge":
      return "The model is not connected here, so this is a keyword match over the ledger.";
    default:
      return "";
  }
}

function refusal(error: string, message: string): string {
  if (error === "rate_limited") return "That is a lot of questions in one minute. Give it a moment, then ask again.";
  if (error === "challenge_failed") return "Cloudflare's check did not go through, so nothing was sent to the model. Ask again, and tick the box if one appears.";
  return message || "That could not be read. Try a shorter message.";
}

type Token = () => Promise<string | undefined>;

/** A brief that is written and not yet on the sheet: `landBrief` prints it. */
export interface WrittenBrief {
  text: string;
  view: BriefView;
  note: string;
}

/**
 * Home page: write a brief for whoever says they are reading, without printing it, so the caller
 * can choose the moment the sheet turns (the button's wave prints it as it crosses the page).
 * Rejects when nothing was written: an empty or busy ask, or a refusal, whose reason is then the
 * note under the box.
 */
export async function writeBrief(text: string, token?: Token): Promise<WrittenBrief> {
  const t = text.trim();
  if (t.length === 0 || state.phase === "asking") throw new Error("skipped");
  set({ ...state, phase: "asking", text: t, note: "Reading the ledger" });

  const [{ buildBriefView }, { presetFor }] = await Promise.all([import("@/lib/brief-view"), import("@/lib/brief")]);
  const written = (view: BriefView, note: string): WrittenBrief => ({ text: t, view, note });

  const preset = presetFor(t);
  if (preset) return written(buildBriefView(preset.brief), "A brief I wrote by hand for this starter. No model was called.");

  const tok = await token?.();
  const res = await post({ kind: "brief", text: t, ...(tok ? { token: tok } : {}) });
  if (res?.ok && res.answer.kind === "brief") return written(buildBriefView(res.answer), noteFor(res.meta));
  if (res && !res.ok && res.error !== "upstream_error") {
    set({ ...state, phase: state.view ? "answered" : "idle", note: refusal(res.error, res.message) });
    throw new Error(res.error);
  }
  const { offlineBrief } = await import("@/lib/offline-agent");
  return written(buildBriefView(offlineBrief(t)), UNREACHABLE);
}

/** Prints a written brief on the sheet, and returns its `rev`. */
export function landBrief(brief: WrittenBrief): number {
  set({ phase: "answered", text: brief.text, view: brief.view, note: brief.note, rev: state.rev + 1 });
  if (window.scrollY > 0) window.scrollTo({ top: 0 });
  return state.rev;
}

/** Home page: write a brief for whoever says they are reading, and print it at once. */
export async function askBrief(text: string, token?: Token): Promise<void> {
  try {
    landBrief(await writeBrief(text, token));
  } catch {
    // Nothing was written: an empty or busy ask, or a refusal whose reason is now the note.
  }
}

export type ProjectResult = { ok: true; answer: ProjectAnswer; note: string } | { ok: false; note: string };

/** Project page: one question about one entry. Local state lives in the island that asks. */
export async function askProject(projectId: string, text: string, token?: Token): Promise<ProjectResult> {
  const tok = await token?.();
  const res = await post({ kind: "project", projectId, text, ...(tok ? { token: tok } : {}) });
  if (res?.ok && res.answer.kind === "project") return { ok: true, answer: res.answer, note: noteFor(res.meta) };
  if (res && !res.ok && res.error !== "upstream_error") return { ok: false, note: refusal(res.error, res.message) };
  const { offlineProject } = await import("@/lib/offline-agent");
  return { ok: true, answer: offlineProject(projectId, text), note: UNREACHABLE };
}
