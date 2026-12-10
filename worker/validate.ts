import { LIMITS, type AskRequest } from "../src/lib/agent-contract";
import { getProject } from "../src/lib/projects";
import { isRecord, parseJson, readCapped } from "./http";
import { INVISIBLE_KEEP_LINES } from "./text";

/**
 * Step 1 of /api/ask: the body. JSON only, capped in size, and checked against AskRequest
 * and LIMITS before anything else looks at it.
 */

/** Far above any valid request: 6,000 characters of text is at most 36 KB once JSON-escaped. */
const MAX_BODY_BYTES = 64 * 1024;
/** Turnstile's documented maximum token length. */
const MAX_TOKEN_CHARS = LIMITS.tokenChars;

export type ParsedAsk =
  | { ok: true; ask: AskRequest }
  | { ok: false; status: 400 | 413 | 415; message: string };

const bad = (status: 400 | 413 | 415, message: string): ParsedAsk => ({ ok: false, status, message });

/**
 * The visitor's text as the agent will read it: no control or invisible formatting
 * characters, line breaks kept, runs of blank lines closed up.
 */
export function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLE_KEEP_LINES, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function readAsk(request: Request): Promise<ParsedAsk> {
  const type = (request.headers.get("Content-Type") ?? "").split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") return bad(415, "Send the request as application/json.");

  const bytes = await readCapped(request, MAX_BODY_BYTES);
  if (bytes === null) return bad(413, "The request is too large.");
  const body = parseJson(bytes);
  if (!isRecord(body)) return bad(400, "The request body must be a JSON object.");

  const { kind, text, token, projectId } = body;
  if (kind !== "brief" && kind !== "project") return bad(400, 'kind must be "brief" or "project".');
  if (typeof text !== "string") return bad(400, "text must be a string.");

  const limit = kind === "brief" ? LIMITS.briefChars : LIMITS.questionChars;
  if (text.length > limit) return bad(413, `The text is too long. The limit is ${limit} characters.`);
  const clean = tidy(text);
  if (clean === "") return bad(400, "text is required.");

  if (token !== undefined && (typeof token !== "string" || token.length > MAX_TOKEN_CHARS)) {
    return bad(400, `token must be a string of at most ${MAX_TOKEN_CHARS} characters.`);
  }
  const withToken = typeof token === "string" && token !== "" ? { token } : {};

  if (kind === "brief") return { ok: true, ask: { kind, text: clean, ...withToken } };

  if (typeof projectId !== "string" || !getProject(projectId)) return bad(400, "projectId is not an entry in the ledger.");
  return { ok: true, ask: { kind, projectId, text: clean, ...withToken } };
}
