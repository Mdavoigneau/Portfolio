import type { AskError, AskResponse } from "../src/lib/agent-contract";

/** Every API response: JSON, never cached, never sniffed, and no CORS headers at all. */
const HEADERS: Record<string, string> = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } });
}

export function fail(status: number, error: AskError, message: string, extra: Record<string, string> = {}): Response {
  const body: AskResponse = { ok: false, error, message };
  return json(body, status, extra);
}

/**
 * Read a body without trusting its declared length. Null means it went over the cap.
 */
export async function readCapped(source: { headers: Headers; body: ReadableStream<Uint8Array> | null }, cap: number): Promise<Uint8Array | null> {
  const declared = Number(source.headers.get("Content-Length") ?? "");
  if (Number.isFinite(declared) && declared > cap) return null;
  if (source.body === null) return new Uint8Array(0);

  const reader = source.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** Bytes to JSON. Undefined when the bytes are not UTF-8 or not JSON. */
export function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes)) as unknown;
  } catch {
    return undefined;
  }
}

export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Whether a key is still under its rate limit. If the limiter itself is down, the request goes through. */
export async function underLimit(limiter: RateLimit, key: string): Promise<boolean> {
  try {
    return (await limiter.limit({ key })).success;
  } catch {
    return true;
  }
}

/**
 * The only thing this Worker logs: one line per request with the kind, the mode, the
 * reason, token counts, status codes and durations. Never the visitor's text, never the
 * model's output, never an address.
 */
export function log(fields: Record<string, string | number | boolean | null | undefined>): void {
  console.log(JSON.stringify(fields));
}
