import { DEFAULTS, challengeHostnames, endpoint, isDevelopment, type AppEnv } from "./env";
import { isRecord, parseJson, readCapped } from "./http";

/**
 * The Turnstile check. The browser's token is redeemed with Cloudflare's Siteverify API
 * and nothing else counts: a missing token, a rejected one, a token issued on a site that
 * is not on ALLOWED_ORIGINS, or a Siteverify call that cannot be completed all fail closed.
 */

export type Challenge = "passed" | "missing" | "rejected" | "hostname" | "unreachable";

const TIMEOUT_MS = 8000;

export async function verifyChallenge(env: AppEnv, secretKey: string, token: string | undefined, ip: string | null): Promise<Challenge> {
  if (!token) return "missing";
  const url = endpoint(env.TURNSTILE_VERIFY_URL, DEFAULTS.siteverify);
  if (!url) return "unreachable";

  const form = new URLSearchParams({ secret: secretKey, response: token });
  if (ip) form.set("remoteip", ip);

  let result: unknown;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return "unreachable";
    const bytes = await readCapped(res, 64 * 1024);
    result = bytes === null ? undefined : parseJson(bytes);
  } catch {
    return "unreachable";
  }

  if (!isRecord(result)) return "unreachable";
  if (result.success !== true) return "rejected";
  // Cloudflare's test keys answer for any site, so the hostname is only checked outside development.
  if (isDevelopment(env)) return "passed";
  const hostname = typeof result.hostname === "string" ? result.hostname.toLowerCase() : "";
  return challengeHostnames(env).has(hostname) ? "passed" : "hostname";
}
