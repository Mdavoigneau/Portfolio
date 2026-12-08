/**
 * Configuration. Bindings and [vars] are typed in worker-configuration.d.ts, which Wrangler
 * generates from wrangler.toml. The two secrets are optional on purpose: without them the
 * endpoint still answers, from the keyword matcher.
 *
 * `wrangler types` lists whatever keys a local .dev.vars holds as plain strings, so the
 * secrets are taken out of the generated Env before being declared optional. That keeps
 * this type right whether or not the file was regenerated with a .dev.vars present.
 */
export type AppEnv = Omit<Env, "OPENAI_API_KEY" | "TURNSTILE_SECRET_KEY"> & {
  /** secret; without it the model is never called */
  OPENAI_API_KEY?: string;
  /** secret; without it, outside development, the model is never called */
  TURNSTILE_SECRET_KEY?: string;
};

export const DEFAULTS = {
  budget: 5_000_000,
  model: "gpt-5.6-luna",
  baseUrl: "https://api.openai.com/v1",
  siteverify: "https://challenges.cloudflare.com/turnstile/v0/siteverify",
  origins: ["https://davoigneau.com", "https://www.davoigneau.com"],
  outputCap: 700,
  timeoutMs: 20_000,
} as const;

const value = (raw: string | undefined): string => (typeof raw === "string" ? raw.trim() : "");

/** A secret counts as set only when it has something in it. */
export const secret = (raw: string | undefined): string | null => value(raw) || null;

function int(raw: string | undefined, fallback: number, min: number, max: number): number {
  const s = value(raw);
  if (!/^\d{1,9}$/.test(s)) return fallback;
  return Math.min(max, Math.max(min, Number(s)));
}

/**
 * DAILY_TOKEN_BUDGET: the ceiling on tokens spent per UTC day. Unset means the default,
 * 0 switches the model off, and anything that is not a whole number also switches it off
 * (a typo must never raise the ceiling).
 */
export function dailyBudget(env: Pick<AppEnv, "DAILY_TOKEN_BUDGET">): number {
  const s = value(env.DAILY_TOKEN_BUDGET).replace(/[_,\s]/g, "");
  if (s === "") return DEFAULTS.budget;
  return /^\d{1,15}$/.test(s) ? Number(s) : 0;
}

/** Only the exact marker "development" relaxes the challenge requirement. */
export const isDevelopment = (env: Pick<AppEnv, "ENVIRONMENT">): boolean =>
  value(env.ENVIRONMENT).toLowerCase() === "development";

export const modelId = (env: Pick<AppEnv, "OPENAI_MODEL">): string => value(env.OPENAI_MODEL) || DEFAULTS.model;

export const outputCap = (env: Pick<AppEnv, "OPENAI_MAX_OUTPUT_TOKENS">): number =>
  int(env.OPENAI_MAX_OUTPUT_TOKENS, DEFAULTS.outputCap, 16, 4000);

export const timeoutMs = (env: Pick<AppEnv, "OPENAI_TIMEOUT_MS">): number =>
  int(env.OPENAI_TIMEOUT_MS, DEFAULTS.timeoutMs, 500, 60_000);

const EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

/**
 * reasoning.effort is model-dependent: gpt-5.6-luna takes none, low, medium (its default),
 * high, xhigh and max; some models reject "none". An unknown or empty value sends nothing,
 * which leaves the model on its own default.
 */
export function reasoningEffort(env: Pick<AppEnv, "OPENAI_REASONING_EFFORT">): Effort | null {
  const s = value(env.OPENAI_REASONING_EFFORT).toLowerCase();
  return (EFFORTS as readonly string[]).includes(s) ? (s as Effort) : null;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
export const isLoopback = (hostname: string): boolean => LOOPBACK.has(hostname.toLowerCase());

function parseOrigin(raw: string): string | null {
  try {
    const origin = new URL(raw).origin;
    return origin === "null" ? null : origin;
  } catch {
    return null;
  }
}

/** ALLOWED_ORIGINS: the sites whose pages may call the endpoint, comma-separated. */
export function allowedOrigins(env: Pick<AppEnv, "ALLOWED_ORIGINS">): string[] {
  const listed = value(env.ALLOWED_ORIGINS)
    .split(/[\s,]+/)
    .map(parseOrigin)
    .filter((o): o is string => o !== null);
  return listed.length > 0 ? listed : [...DEFAULTS.origins];
}

/**
 * Browsers send Origin on every POST. One that is present must be on the list, or be a
 * local dev server. No Origin means a non-browser client, which the rate limit, the
 * challenge and the budget deal with.
 */
export function originAllowed(request: Request, env: Pick<AppEnv, "ALLOWED_ORIGINS">): boolean {
  const header = request.headers.get("Origin");
  if (header === null) return true;
  const origin = parseOrigin(header);
  if (origin === null) return false;
  return isLoopback(new URL(origin).hostname) || allowedOrigins(env).includes(origin);
}

/** Hostnames a Turnstile token may have been issued on, outside development. */
export const challengeHostnames = (env: Pick<AppEnv, "ALLOWED_ORIGINS">): Set<string> =>
  new Set(allowedOrigins(env).map((o) => new URL(o).hostname.toLowerCase()));

/**
 * An endpoint a secret is sent to: https, or plain http on this machine only (the test
 * mock). Anything else is refused, so a mistyped var cannot leak a key in clear text.
 */
export function endpoint(raw: string | undefined, fallback: string): URL | null {
  try {
    const url = new URL(value(raw) || fallback);
    if (url.protocol === "https:") return url;
    return url.protocol === "http:" && isLoopback(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

/** The UTC date, the key the budget is counted under (the provider's allowance resets at 00:00 UTC). */
export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** ISO time of the next 00:00 UTC. */
export function nextReset(ms: number): string {
  const d = new Date(ms);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
}

/**
 * The rate-limit key for a client address. One IPv6 visitor usually holds a whole /64, so
 * those are limited by prefix. The address is used as a counter key only: it is never
 * stored by this Worker and never logged.
 */
export function clientKey(ip: string | null): string {
  if (!ip) return "unknown";
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("::", 2);
  const left = head.split(":").filter(Boolean);
  const right = tail === undefined ? [] : tail.split(":").filter(Boolean);
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
