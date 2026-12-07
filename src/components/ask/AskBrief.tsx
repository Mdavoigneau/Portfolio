import { useId, useRef, useState, type KeyboardEvent } from "react";
import { LIMITS } from "@/lib/agent-contract";
import { askBrief, useBrief } from "./store";
import { ChallengeSlot } from "./ChallengeSlot";
import { turnstileToken } from "./turnstile";

/**
 * "Who's reading?" on the home page's rail. The three starters are hand-written briefs
 * (no model, no tokens); anything typed goes to the agent Worker.
 */

interface Props {
  starters: string[];
  /** Turnstile site key, empty when none is configured */
  siteKey: string;
}

export default function AskBrief({ starters, siteKey }: Props) {
  const s = useBrief();
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const challenge = useRef<HTMLDivElement>(null);
  const [clickNeeded, setClickNeeded] = useState(false);
  const id = useId();
  const asking = s.phase === "asking";

  const send = (t: string) =>
    void askBrief(t, () => turnstileToken(siteKey, { host: challenge.current, onClickNeeded: setClickNeeded }));
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send(text);
    }
  };

  return (
    <div className="mt-8 lg:mt-12">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <label htmlFor={id} className="block text-[0.9375rem] font-semibold text-ink">
          Who's reading?
        </label>
        <textarea
          id={id}
          ref={box}
          className="field mt-2.5 max-lg:h-[4.75rem]"
          rows={4}
          maxLength={LIMITS.briefChars}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder="The role, the team or the problem. A public job ad works too."
        />
        <button type="submit" className="btn mt-3 w-full" disabled={asking || text.trim().length === 0}>
          {asking ? (clickNeeded ? "Waiting for the check" : "Reading the ledger") : "Write my brief"}
        </button>
        <ChallengeSlot ref={challenge} clickNeeded={clickNeeded} />
      </form>

      <p className="mt-3 min-h-[1.1rem] text-[0.8125rem] leading-snug text-ink-2" role="status">
        {asking ? "" : s.note}
      </p>
      <p className="mt-1 text-[0.8125rem] leading-snug text-ink-2">
        Your text goes to OpenAI to write the answer and may be used to improve their models. Keep it non-confidential.
        Every claim links back to the ledger, which is the source.
      </p>

      {/* On a phone the starters are one swipeable row, so the brief itself starts on the first screen. */}
      <div className="mt-5 lg:mt-6">
        <span className="text-sm text-ink-2">Or start from</span>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1 lg:grid lg:overflow-visible lg:pb-0">
          {starters.map((label) => (
            <button
              key={label}
              type="button"
              className="chip max-lg:w-auto max-lg:shrink-0 max-lg:whitespace-nowrap"
              aria-pressed={s.text === label && s.phase !== "idle"}
              onClick={() => {
                setText(label);
                send(label);
              }}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className="chip max-lg:w-auto max-lg:shrink-0 max-lg:whitespace-nowrap"
            onClick={() => {
              setText("");
              box.current?.focus();
            }}
          >
            Paste a public job ad
          </button>
        </div>
      </div>
    </div>
  );
}
