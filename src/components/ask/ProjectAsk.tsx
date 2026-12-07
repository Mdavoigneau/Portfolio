import { useId, useRef, useState, type KeyboardEvent } from "react";
import { LIMITS, type ToolCall } from "@/lib/agent-contract";
import { runOnMiniature, type CallResult } from "@/lib/miniature-bridge";
import { askProject } from "./store";
import { ChallengeSlot } from "./ChallengeSlot";
import { turnstileToken } from "./turnstile";

/**
 * The ask box on a project page's rail. Starters are answered from the page itself (they
 * point at a section, or carry a fixed tool call) and cost nothing. Anything typed goes to
 * the agent Worker; its answer is short, and the passages it relies on are highlighted in
 * the page's own text. On a page whose miniature exposes tools, the agent may also return
 * one tool call, which the miniature validates before it runs.
 */

export interface Starter {
  label: string;
  /** id of the section this starter points at */
  target?: string;
  answer?: string;
  /** a fixed call for the page's miniature */
  call?: ToolCall;
}

interface Props {
  projectId: string;
  starters: Starter[];
  /** ledger id to title, for "related" links */
  titles: Record<string, string>;
  /** this page's miniature accepts tool calls */
  tools: boolean;
  siteKey: string;
}

interface Shown {
  question: string;
  answer: string;
  note: string;
  related: string[];
  trace: CallResult | null;
  /** a call was asked for but there was nothing to run it on */
  lost: boolean;
}

function clearCitations() {
  document.querySelectorAll("[data-cited]").forEach((el) => el.removeAttribute("data-cited"));
  if ("highlights" in CSS) CSS.highlights.delete("evidence");
}

function pointAt(target: string) {
  clearCitations();
  const el = document.getElementById(target);
  if (!el) return;
  el.setAttribute("data-cited", "");
  el.scrollIntoView({ block: "center" });
}

/** Highlight each quote where it sits in the page's own text. Returns how many were found. */
function cite(quotes: readonly string[]): number {
  clearCitations();
  if (!("highlights" in CSS) || typeof Highlight === "undefined" || quotes.length === 0) return 0;
  const ranges: Range[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("[data-quotable]")) {
    const nodes: { node: Text; start: number }[] = [];
    let text = "";
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      nodes.push({ node: n as Text, start: text.length });
      text += (n as Text).data;
    }
    const locate = (at: number) => {
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const entry = nodes[i];
        if (entry && entry.start <= at) return { node: entry.node, offset: Math.min(at - entry.start, entry.node.data.length) };
      }
      return null;
    };
    const lower = text.toLowerCase();
    for (const q of quotes) {
      const at = lower.indexOf(q.toLowerCase());
      if (at < 0) continue;
      const from = locate(at);
      const to = locate(at + q.length);
      if (!from || !to) continue;
      const range = document.createRange();
      range.setStart(from.node, from.offset);
      range.setEnd(to.node, to.offset);
      ranges.push(range);
    }
  }
  const first = ranges[0];
  if (!first) return 0;
  CSS.highlights.set("evidence", new Highlight(...ranges));
  const box = first.getBoundingClientRect();
  if (box.top < 80 || box.bottom > innerHeight - 80) window.scrollTo({ top: scrollY + box.top - innerHeight * 0.3 });
  return ranges.length;
}

export default function ProjectAsk({ projectId, starters, titles, tools, siteKey }: Props) {
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const challenge = useRef<HTMLDivElement>(null);
  const [clickNeeded, setClickNeeded] = useState(false);
  const id = useId();

  async function runCall(base: Omit<Shown, "trace" | "lost">, call: ToolCall) {
    setShown({ ...base, trace: null, lost: false });
    const trace = await runOnMiniature(projectId, call);
    setShown({ ...base, trace, lost: trace === null });
  }

  function start(s: Starter) {
    const base = { question: s.label, answer: s.answer ?? "", note: "Answered from this page. No model was called.", related: [] };
    if (s.call) return void runCall(base, s.call);
    if (s.target) pointAt(s.target);
    setShown({ ...base, trace: null, lost: false });
  }

  async function ask() {
    const q = text.trim();
    if (q.length === 0 || asking) return;
    setAsking(true);
    const res = await askProject(projectId, q, () => turnstileToken(siteKey, { host: challenge.current, onClickNeeded: setClickNeeded }));
    setAsking(false);
    if (!res.ok) return setShown({ question: q, answer: "", note: res.note, related: [], trace: null, lost: false });
    const a = res.answer;
    const base = { question: q, answer: a.answer, note: res.note, related: a.related.filter((r) => r in titles) };
    if (a.onTopic) cite(a.quotes);
    else clearCitations();
    if (tools && a.call) return void runCall(base, a.call);
    setShown({ ...base, trace: null, lost: false });
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void ask();
    }
  };

  return (
    <div className="mt-8 lg:mt-10">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <label htmlFor={id} className="block text-[0.9375rem] font-semibold text-ink">
          {tools ? "Ask about this system, or ask it to do something" : "Ask about this system"}
        </label>
        <textarea
          id={id}
          className="field mt-2.5 max-lg:h-[3.75rem]"
          rows={3}
          maxLength={LIMITS.questionChars}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder={tools ? "Reserve me a desk in Sydney tomorrow" : "How was client data protected?"}
        />
        <button type="submit" className="btn mt-3 w-full" disabled={asking || text.trim().length === 0}>
          {asking ? (clickNeeded ? "Waiting for the check" : "Reading this entry") : "Ask"}
        </button>
        <ChallengeSlot ref={challenge} clickNeeded={clickNeeded} />
      </form>
      <p className="mt-3 text-[0.8125rem] leading-snug text-ink-2">
        Typed questions go to OpenAI and may be used to improve their models. Keep them non-confidential.
      </p>

      <div className="mt-4 min-h-[1rem]" aria-live="polite">
        {shown && !asking ? (
          <div key={shown.question + shown.note} data-fresh="" className="rounded-[0.625rem] bg-surface px-4 py-3.5 shadow-card">
            <p className="text-[0.8125rem] font-semibold text-ink-2">{shown.question}</p>
            {shown.answer ? <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink">{shown.answer}</p> : null}
            {shown.trace ? (
              <dl className="mt-3 grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-2.5 gap-y-1 border-l-[1.5px] border-brand-line pl-3 font-mono text-xs leading-relaxed text-ink-2">
                <dt className="text-ink-3">call</dt>
                <dd className="break-words">{shown.trace.call}</dd>
                <dt className="text-ink-3">check</dt>
                <dd className={shown.trace.ok ? "text-pos" : "text-neg"}>
                  {shown.trace.check}
                  {shown.trace.ok ? "" : ", rejected, nothing changed"}
                </dd>
                {shown.trace.result ? (
                  <>
                    <dt className="text-ink-3">result</dt>
                    <dd>{shown.trace.result.replace(" · ", ", ")}</dd>
                  </>
                ) : null}
              </dl>
            ) : null}
            {shown.lost ? <p className="mt-2 text-[0.8125rem] text-neg">The miniature did not load, so nothing was run.</p> : null}
            {shown.related.length > 0 ? (
              <p className="mt-3 text-[0.8125rem] text-ink-2">
                Related:{" "}
                {shown.related.map((r, i) => (
                  <span key={r}>
                    {i > 0 ? ", " : ""}
                    <a href={`/work/${r}/`} className="font-semibold text-brand-700 underline decoration-brand-line underline-offset-4">
                      {titles[r]}
                    </a>
                  </span>
                ))}
              </p>
            ) : null}
            {shown.note ? <p className="mt-2.5 text-[0.75rem] leading-snug text-ink-3">{shown.note}</p> : null}
          </div>
        ) : null}
      </div>

      {/* On a phone the starters are one swipeable row, so the system's own page starts on the first screen. */}
      <div className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:grid lg:overflow-visible lg:pb-0">
        {starters.map((s) => (
          <button key={s.label} type="button" className="chip max-lg:w-auto max-lg:shrink-0 max-lg:whitespace-nowrap" onClick={() => start(s)}>
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
