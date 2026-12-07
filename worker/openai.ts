import type { AskRequest } from "../src/lib/agent-contract";
import { getProject } from "../src/lib/projects";
import { TOOLSETS } from "../src/lib/toolsets";
import { DEFAULTS, endpoint, modelId, outputCap, reasoningEffort, secret, timeoutMs, type AppEnv } from "./env";
import { isRecord, parseJson, readCapped } from "./http";
import { briefTask, projectTask, staticPrefix, visitorMessage } from "./prompt";
import { briefFormat, projectFormat, type AnswerFormat } from "./schema";

/**
 * Step 6 of /api/ask: one call to the provider's Responses API (POST {base}/responses),
 * with plain fetch. One attempt, no retries, no provider tools, no web search, nothing
 * stored. The answer comes back as Structured Outputs (text.format with a strict JSON
 * schema), never as a function call: a tool the visitor asks for is returned as data in
 * the answer's `call` field and run by the page, not by the provider or this Worker.
 */

interface Message {
  role: "developer" | "user";
  content: string;
}

export interface ModelRequest {
  body: {
    model: string;
    /** static first (rules and ledger, then the task), the visitor's text last */
    input: Message[];
    text: { format: { type: "json_schema"; name: string; strict: true; schema: AnswerFormat["schema"] }; verbosity: "low" };
    reasoning?: { effort: string };
    max_output_tokens: number;
    store: false;
    prompt_cache_key: string;
  };
  /** what the budget reserves before the call: never less than the call can cost */
  estimate: number;
}

const utf8 = new TextEncoder();

/**
 * A ceiling on total_tokens for a request. The static part is English prose, which runs at
 * four or more characters a token, so a third of its length is generous. The visitor's
 * text can be anything, and no text has more tokens than it has bytes, so it is counted in
 * bytes. Then the full output cap, and a margin for message framing.
 */
function estimate(input: readonly Message[], format: AnswerFormat, cap: number): number {
  let fixed = JSON.stringify(format.schema).length;
  let free = 0;
  for (const m of input) {
    if (m.role === "user") free += utf8.encode(m.content).byteLength;
    else fixed += m.content.length;
  }
  return Math.ceil(fixed / 3) + free + cap + 256;
}

export function buildModelRequest(env: AppEnv, ask: AskRequest): ModelRequest | null {
  let task: string;
  let format: AnswerFormat;
  if (ask.kind === "brief") {
    task = briefTask();
    format = briefFormat();
  } else {
    const project = getProject(ask.projectId);
    if (!project) return null;
    const toolset = TOOLSETS[project.id];
    task = projectTask(project, toolset);
    format = projectFormat(project.id, toolset);
  }

  const model = modelId(env);
  const cap = outputCap(env);
  const effort = reasoningEffort(env);
  const input: Message[] = [
    { role: "developer", content: staticPrefix() },
    { role: "developer", content: task },
    { role: "user", content: visitorMessage(ask.text) },
  ];
  return {
    body: {
      model,
      input,
      text: { format: { type: "json_schema", name: format.name, strict: true, schema: format.schema }, verbosity: "low" },
      ...(effort ? { reasoning: { effort } } : {}),
      max_output_tokens: cap,
      store: false,
      prompt_cache_key: `ledger-${format.name}`,
    },
    estimate: estimate(input, format, cap),
  };
}

export type ModelFailure = "config" | "timeout" | "network" | "http" | "unreadable" | "incomplete" | "refusal" | "empty" | "not_json";

export type ModelOutcome =
  | { ok: true; output: unknown; tokens: number | null; status: number; ms: number }
  | { ok: false; why: ModelFailure; tokens: number | null; status: number | null; code: string | null; ms: number };

/** Far above any real response: 700 output tokens plus the echoed schema is a few kilobytes. */
const MAX_RESPONSE_BYTES = 512 * 1024;

/** total_tokens as the provider reports it. Null when it reported none. */
function billed(response: unknown): number | null {
  if (!isRecord(response) || !isRecord(response.usage)) return null;
  const n = response.usage.total_tokens;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** A short machine code from an error body, for the log. Never free text. */
function errorCode(response: unknown): string | null {
  if (!isRecord(response) || !isRecord(response.error)) return null;
  const code = response.error.code ?? response.error.type;
  return typeof code === "string" && /^[a-z0-9_.-]{1,64}$/i.test(code) ? code : null;
}

/** The assistant's text, or the reason there is none. */
function outputText(response: Record<string, unknown>): { text: string } | { why: ModelFailure } {
  if (typeof response.status === "string" && response.status !== "completed") return { why: "incomplete" };
  if (!Array.isArray(response.output)) return { why: "empty" };
  let text = "";
  for (const item of response.output) {
    if (!isRecord(item) || item.type !== "message" || !Array.isArray(item.content)) continue;
    for (const part of item.content) {
      if (!isRecord(part)) continue;
      if (part.type === "refusal") return { why: "refusal" };
      if (part.type === "output_text" && typeof part.text === "string") text += part.text;
    }
  }
  return text.trim() === "" ? { why: "empty" } : { text };
}

export async function callModel(env: AppEnv, request: ModelRequest): Promise<ModelOutcome> {
  const started = Date.now();
  const failed = (why: ModelFailure, status: number | null = null, tokens: number | null = null, code: string | null = null): ModelOutcome => ({
    ok: false,
    why,
    tokens,
    status,
    code,
    ms: Date.now() - started,
  });

  const key = secret(env.OPENAI_API_KEY);
  const base = endpoint(env.OPENAI_BASE_URL, DEFAULTS.baseUrl);
  if (!key || !base) return failed("config");
  const url = `${base.href.replace(/\/+$/, "")}/responses`;

  let res: Response;
  let bytes: Uint8Array | null;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(request.body),
      redirect: "manual", // the key goes to the configured host and nowhere it points to
      signal: AbortSignal.timeout(timeoutMs(env)),
    });
    bytes = await readCapped(res, MAX_RESPONSE_BYTES);
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    return failed(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network");
  }

  const response = bytes === null ? undefined : parseJson(bytes);
  const tokens = billed(response);
  if (!res.ok) return failed("http", res.status, tokens, errorCode(response));
  if (!isRecord(response)) return failed("unreadable", res.status);

  const out = outputText(response);
  if ("why" in out) return failed(out.why, res.status, tokens);
  let output: unknown;
  try {
    output = JSON.parse(out.text) as unknown;
  } catch {
    return failed("not_json", res.status, tokens);
  }
  return { ok: true, output, tokens, status: res.status, ms: Date.now() - started };
}
