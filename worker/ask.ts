import type { Answer, AskMeta, AskRequest, AskResponse } from "../src/lib/agent-contract";
import { presetFor } from "../src/lib/brief";
import { offlineBrief, offlineProject } from "../src/lib/offline-agent";
import { budgetOf } from "./budget";
import { cleanBrief, cleanProject } from "./clean";
import { clientKey, dailyBudget, isDevelopment, modelId, nextReset, originAllowed, secret, type AppEnv } from "./env";
import { fail, json, log } from "./http";
import { buildModelRequest, callModel } from "./openai";
import { verifyChallenge } from "./turnstile";
import { readAsk } from "./validate";

type Reason = NonNullable<AskMeta["reason"]>;

/** One limiter, two counters per client: asking does not use up health checks, and the reverse. */
async function withinLimit(env: AppEnv, scope: "ask" | "health", ip: string | null): Promise<boolean> {
  try {
    return (await env.ASK_LIMITER.limit({ key: `${scope}:${clientKey(ip)}` })).success;
  } catch {
    // If the limiter itself is down, the challenge and the daily budget still stand.
    return true;
  }
}

const tooMany = (): Response => fail(429, "rate_limited", "Too many requests. Wait a minute and try again.", { "Retry-After": "60" });

/** Today's count, for an answer or a health check that did not go through reserve(). */
async function usedToday(env: AppEnv): Promise<number> {
  try {
    return (await budgetOf(env).usage()).used;
  } catch {
    return 0;
  }
}

interface ModelRun {
  /** the cleaned answer, when the model produced a usable one */
  answer?: Answer;
  /** why there is none */
  reason?: Reason;
  /** what the provider billed for the answer that is being returned */
  tokens: number;
  usedToday: number | null;
  detail: string;
  upstreamStatus: number | null;
  upstreamCode: string | null;
  upstreamMs: number | null;
}

/** Steps 5 to 7: reserve, call, settle, clean. Every way out leaves the budget settled. */
async function runModel(env: AppEnv, ask: AskRequest): Promise<ModelRun> {
  const none = { tokens: 0, upstreamStatus: null, upstreamCode: null, upstreamMs: null };
  const request = buildModelRequest(env, ask);
  if (!request) return { ...none, reason: "upstream_failed", usedToday: null, detail: "config" };

  const budget = budgetOf(env);
  let reservation;
  try {
    reservation = await budget.reserve(request.estimate);
  } catch {
    // Without the counter the ceiling cannot be enforced, so the model is not called.
    return { ...none, reason: "upstream_failed", usedToday: null, detail: "budget_unavailable" };
  }
  if (!reservation.ok) return { ...none, reason: "budget_spent", usedToday: reservation.used, detail: "budget_spent" };

  const outcome = await callModel(env, request);
  const answer = outcome.ok ? (ask.kind === "brief" ? cleanBrief(outcome.output) : cleanProject(outcome.output, ask.projectId)) : null;

  // The provider's own count whenever it gave one. Otherwise a completed call keeps its
  // reservation (it was billed, the amount is unknown) and a failed one is released.
  const actual = outcome.tokens ?? (outcome.ok ? request.estimate : 0);
  let used: number | null = reservation.used;
  try {
    used = (await budget.settle(reservation.day, request.estimate, actual)).used;
  } catch {
    // The reservation stays in place, which errs on the side of spending less.
  }

  const upstream = { upstreamStatus: outcome.status, upstreamCode: outcome.ok ? null : outcome.code, upstreamMs: outcome.ms };
  if (!answer) return { ...upstream, reason: "upstream_failed", tokens: 0, usedToday: used, detail: outcome.ok ? "bad_shape" : outcome.why };
  return { ...upstream, answer, tokens: actual, usedToday: used, detail: "ok" };
}

export async function handleAsk(request: Request, env: AppEnv, ctx: ExecutionContext): Promise<Response> {
  const started = Date.now();
  const refuse = (response: Response, error: string, kind: string | null = null): Response => {
    log({ event: "ask", kind, status: response.status, error, ms: Date.now() - started });
    return response;
  };

  // 1. The body.
  const parsed = await readAsk(request);
  if (!parsed.ok) return refuse(fail(parsed.status, "bad_request", parsed.message), "bad_request");
  const ask = parsed.ask;

  // 2. Same-origin browser calls only.
  if (!originAllowed(request, env)) {
    return refuse(fail(403, "bad_request", "This endpoint only answers requests from the site itself."), "origin", ask.kind);
  }

  // 3. The per-client rate limit.
  const ip = request.headers.get("CF-Connecting-IP");
  if (!(await withinLimit(env, "ask", ip))) return refuse(tooMany(), "rate_limited", ask.kind);

  // 4. The mode. No key, or no challenge outside development, means the model is never called.
  let reason: Reason | undefined;
  if (!secret(env.OPENAI_API_KEY)) {
    reason = "no_key";
  } else {
    const challengeKey = secret(env.TURNSTILE_SECRET_KEY);
    if (challengeKey) {
      const challenge = await verifyChallenge(env, challengeKey, ask.token, ip);
      if (challenge !== "passed") {
        return refuse(fail(403, "challenge_failed", "The verification check did not pass. Reload the page and try again."), `challenge_${challenge}`, ask.kind);
      }
    } else if (!isDevelopment(env)) {
      reason = "no_challenge";
    }
  }

  let answer: Answer | undefined;
  let run: ModelRun | undefined;
  if (reason === undefined) {
    // A starter typed word for word has a hand-written brief: no model, no tokens.
    const preset = ask.kind === "brief" ? presetFor(ask.text) : undefined;
    if (preset) {
      answer = preset.brief;
    } else {
      // 5 to 7. Kept alive past a dropped connection, so a reservation is always settled.
      const pending = runModel(env, ask);
      ctx.waitUntil(pending.then(() => undefined, () => undefined));
      run = await pending;
      answer = run.answer;
      reason = run.reason;
    }
  }

  // 8. The response. Whatever happened above, the visitor gets an answer.
  const fromModel = run?.answer !== undefined;
  answer ??= ask.kind === "brief" ? offlineBrief(ask.text) : offlineProject(ask.projectId, ask.text);
  const meta: AskMeta = {
    mode: fromModel ? "model" : "offline",
    ...(reason ? { reason } : {}),
    model: fromModel ? modelId(env) : null,
    tokens: fromModel ? (run?.tokens ?? 0) : 0,
    usedToday: run?.usedToday ?? (await usedToday(env)),
    budget: dailyBudget(env),
    resetsAt: nextReset(Date.now()),
  };
  const body: AskResponse = { ok: true, answer, meta };

  log({
    event: "ask",
    kind: ask.kind,
    status: 200,
    mode: meta.mode,
    reason: reason ?? null,
    detail: run?.detail ?? null,
    tokens: meta.tokens,
    usedToday: meta.usedToday,
    budget: meta.budget,
    upstreamStatus: run?.upstreamStatus ?? null,
    upstreamCode: run?.upstreamCode ?? null,
    upstreamMs: run?.upstreamMs ?? null,
    ms: Date.now() - started,
  });
  return json(body);
}

/**
 * GET /api/health: the mode /api/ask would run in right now and why, the model, and where
 * the day's budget stands. Nothing secret, and no visitor data.
 */
export async function handleHealth(request: Request, env: AppEnv): Promise<Response> {
  if (!(await withinLimit(env, "health", request.headers.get("CF-Connecting-IP")))) return tooMany();

  const budget = dailyBudget(env);
  const used = await usedToday(env);
  const challenge = secret(env.TURNSTILE_SECRET_KEY) !== null;
  // What the smallest request would have to reserve: the budget is spent once that no longer fits.
  const smallest = buildModelRequest(env, { kind: "brief", text: "." })?.estimate ?? 0;

  let reason: Reason | undefined;
  if (!secret(env.OPENAI_API_KEY)) reason = "no_key";
  else if (!challenge && !isDevelopment(env)) reason = "no_challenge";
  else if (used + smallest > budget) reason = "budget_spent";

  return json({
    ok: true,
    mode: reason ? "offline" : "model",
    ...(reason ? { reason } : {}),
    model: modelId(env),
    /** whether /api/ask wants a Turnstile token */
    challenge,
    usedToday: used,
    budget,
    resetsAt: nextReset(Date.now()),
  });
}
