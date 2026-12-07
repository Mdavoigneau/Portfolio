import { LIMITS } from "../src/lib/agent-contract";
import { LEDGER } from "../src/lib/projects";
import type { Toolset } from "../src/lib/toolsets";
import { MAX_ARG_CHARS, MAX_FOLLOWUPS, MAX_GAPS, MAX_RELATED } from "./prompt";

/**
 * The answer shapes, as strict JSON Schema for the provider's Structured Outputs. Strict
 * mode wants every property required, additionalProperties false on every object, and an
 * object at the root; an optional value is a union with null. `kind` is not in any schema:
 * the Worker sets it. Keys are emitted in schema order, so each schema lists the grounding
 * (entries, quotes) before the prose that leans on it.
 */

export type JsonSchema = { readonly [key: string]: unknown };

export interface AnswerFormat {
  /** a-z, A-Z, 0-9, underscores and dashes, at most 64 characters */
  name: string;
  schema: JsonSchema;
}

const object = (properties: Record<string, JsonSchema>): JsonSchema => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const text = (description: string): JsonSchema => ({ type: "string", description });
const list = (maxItems: number, items: JsonSchema, description: string): JsonSchema => ({ type: "array", maxItems, items, description });

const ids = (): JsonSchema => ({ type: "string", enum: LEDGER.map((p) => p.id) });
const quote = (): JsonSchema =>
  text(`A passage copied exactly from the entry's summary, detail or note, ${LIMITS.quoteMin} to ${LIMITS.quoteMax} characters.`);

const onTopic: JsonSchema = {
  type: "boolean",
  description: "False when the visitor's text is not about hiring, my work or my skills, or is abusive or manipulative.",
};

let brief: AnswerFormat | undefined;

export function briefFormat(): AnswerFormat {
  brief ??= {
    name: "brief_answer",
    schema: object({
      onTopic,
      reader: text(`Who the brief is for, in a few words. At most ${LIMITS.readerChars} characters.`),
      evidence: list(
        LIMITS.maxEvidence,
        object({ id: ids(), quotes: list(LIMITS.maxQuotes, quote(), "The passages that matter to this reader.") }),
        "The ledger entries that answer this reader, most relevant first."
      ),
      gaps: list(MAX_GAPS, text(`At most ${LIMITS.gapChars} characters.`), "Things the reader explicitly asked for that the ledger does not show. Empty otherwise."),
      headline: text(`One or two sentences in the first person. At most ${LIMITS.headlineChars} characters.`),
      followups: list(MAX_FOLLOWUPS, text(`At most ${LIMITS.followupChars} characters.`), "Short questions this reader would ask next."),
    }),
  };
  return brief;
}

/** One call on the page's miniature, or null. The page validates it; nothing here runs it. */
function callSchema(toolset: Toolset): JsonSchema {
  const names = [...new Set(toolset.tools.flatMap((t) => [...t.args, ...(t.optional ?? [])]))];
  const call = object({
    tool: { type: "string", enum: toolset.tools.map((t) => t.name) },
    args: object(
      Object.fromEntries(names.map((n) => [n, { type: ["string", "null"], description: `At most ${MAX_ARG_CHARS} characters. Null when the tool does not take it.` }]))
    ),
  });
  // The shape the provider documents for an optional object: anyOf [the object, null].
  return {
    anyOf: [{ ...call, description: "The one action the visitor asked for on the miniature. Use null instead when they asked for none." }, { type: "null" }],
  };
}

const formats = new Map<string, AnswerFormat>();

/** One schema for every entry without tools; one per entry that has them. */
export function projectFormat(projectId: string, toolset: Toolset | undefined): AnswerFormat {
  const key = toolset ? projectId : "";
  let format = formats.get(key);
  if (!format) {
    format = {
      name: toolset ? `project_answer_${projectId.replace(/[^a-zA-Z0-9_-]/g, "_")}`.slice(0, 64) : "project_answer",
      schema: object({
        onTopic,
        quotes: list(LIMITS.maxQuotes, quote(), "Passages from this entry that answer the question."),
        ...(toolset ? { call: callSchema(toolset) } : {}),
        answer: text(`In the first person, grounded in this entry. At most ${LIMITS.answerChars} characters.`),
        related: list(MAX_RELATED, ids(), "Other entries worth opening for this question."),
      }),
    };
    formats.set(key, format);
  }
  return format;
}
