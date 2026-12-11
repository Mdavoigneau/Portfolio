import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { LIMITS } from "@/lib/agent-contract";
import { glassAllowed, glassLazy, GlassOrPlain } from "@/components/glass";
import { askBrief, landBrief, resetBrief, useBrief, writeBrief, type WrittenBrief } from "./store";
import { ChallengeSlot } from "./ChallengeSlot";
import { Starters } from "./Starters";
import { turnstileToken } from "./turnstile";

/**
 * "Who's reading?" on the home page's rail. The starters are hand-written briefs (no model, no
 * tokens); anything typed goes to the agent Worker.
 *
 * "Write my brief" is Liquid Glass UI's GlassActionButton as its docs set it up: large, tinted in
 * the brand's teal, and it stays "Brief written" until the box or the sheet changes. Writing a
 * brief turns the whole sheet, so it has the kit's `sweep`: a teal ring opens from the button and
 * the new brief is printed behind it. A visit that does not get the glass (src/components/glass.tsx)
 * has the live site's plain button instead, and never fetches the kit.
 */

const GlassActionButton = glassLazy(() => import("@/components/liquid-glass/glass-action-button"));

/** The ring's colours, from the back of its wake to its front: deep, vivid, light, pale (the brand's teals). */
const TEAL = ["#004f49", "#00786f", "#5fb0a6", "#e6f3f1"] as const;

/**
 * Centres the label in the glass while the arrow floats apart. The kit ends the pill 3/4 of the
 * left padding after the label (18px against 24 at its 48px height), and that gap is fixed px
 * while this site's rem runs from 15 to 17px: at 17px it was 15.5 against 25.5. While idle, the
 * kit's spacer (the one that springs closed on a press) is made 1.75 heights less the 42px icon
 * slot, so the pill ends half a height after the label: the left padding (h-12 is 3rem, pl-6 1.5rem).
 */
const CENTRED = "[&[data-state=idle]>span.shrink-0]:w-[calc(5.25rem_-_42px)]!";

interface Props {
  starters: string[];
  /** Turnstile site key, empty when none is configured */
  siteKey: string;
}

const GENERAL = "general";

export default function AskBrief({ starters, siteKey }: Props) {
  const s = useBrief();
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const challenge = useRef<HTMLDivElement>(null);
  const [clickNeeded, setClickNeeded] = useState(false);
  // Pressed with nothing written: the field shakes and the status line says what to do.
  const [empty, setEmpty] = useState(false);
  const id = useId();
  const startersId = `${id}-starters`;
  const asking = s.phase === "asking";

  // The button's own ask is running, or its brief waits for the ring. Any other ask (a starter,
  // a question on the sheet) disables it instead.
  const [writing, setWriting] = useState(false);
  // Changing it splits the droplet off again: the box or the sheet no longer match "Brief written".
  const [resetKey, setResetKey] = useState(0);
  const again = () => setResetKey((k) => k + 1);
  // The rev of the brief this button printed; the sheet showing any other sends the button back.
  const mine = useRef(-1);
  const seen = useRef(s.rev);
  useEffect(() => {
    if (s.rev === seen.current) return;
    seen.current = s.rev;
    if (s.rev !== mine.current) again();
  }, [s.rev]);

  // The brief on the sheet: a starter's, the general one, or nobody's when it answers your own words.
  const chosen = s.phase !== "idle" && starters.includes(s.text) ? s.text : s.view === null ? GENERAL : null;

  const token = () => turnstileToken(siteKey, { host: challenge.current, onClickNeeded: setClickNeeded });

  const nudge = () => {
    setEmpty(true);
    box.current?.focus();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      box.current?.animate(
        [{ transform: "none" }, { transform: "translateX(-6px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "none" }],
        { duration: 360, easing: "ease-out" }
      );
    }
  };

  // The plain button asks at once, as the live site's does.
  const send = () => {
    if (text.trim().length === 0) return nudge();
    setEmpty(false);
    void askBrief(text, token);
  };

  // What the glass button waits on: the brief is written here, and printed by `land` as the ring turns the page.
  const waiting = useRef<WrittenBrief | null>(null);
  const write = async () => {
    setEmpty(false);
    setWriting(true);
    try {
      waiting.current = await writeBrief(text, token);
    } catch (error) {
      setWriting(false);
      throw error;
    }
  };
  // Where no ring can play (reduced motion, no WebGL, no view transitions), the kit calls it as
  // soon as the brief is written.
  const land = () => {
    const brief = waiting.current;
    waiting.current = null;
    if (brief) mine.current = landBrief(brief);
    setWriting(false);
  };

  // An empty box is not an action: the press never reaches the button, the field says so instead.
  const holder = useRef<HTMLDivElement>(null);
  const guard = (e: MouseEvent<HTMLDivElement>) => {
    if (!(e.target instanceof Element) || !e.target.closest("button")) return;
    if (text.trim().length > 0) return;
    e.preventDefault();
    e.stopPropagation();
    nudge();
  };
  const press = () => (glassAllowed() ? holder.current?.querySelector("button")?.click() : send());

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      press();
    }
  };

  const choose = (value: string) => {
    if (asking || value === chosen) return;
    if (value === GENERAL) resetBrief();
    else void askBrief(value);
  };

  return (
    <div className="mt-8 lg:mt-12">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          press();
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
          onChange={(e) => {
            setText(e.target.value);
            if (empty) setEmpty(false);
            if (!writing) again();
          }}
          onKeyDown={onKey}
          placeholder="The role, the team or the problem. A public job ad works too."
        />
        <GlassOrPlain
          glass={
            <div ref={holder} className="mt-3 flex justify-end" onClickCapture={guard}>
              <GlassActionButton
                size="lg"
                material="tinted"
                className={`bg-brand text-white focus-visible:ring-brand-600! ${CENTRED}`}
                disabled={asking && !writing}
                pendingLabel={clickNeeded ? "Waiting for the check" : "Reading the ledger"}
                successLabel="Brief written"
                errorLabel="Not sent, try again"
                resetKey={resetKey}
                sweep={{ from: "center", colors: TEAL, change: land }}
                onAction={write}
              >
                Write my brief
              </GlassActionButton>
            </div>
          }
          plain={
            <button type="submit" className="btn mt-3 w-full" disabled={asking}>
              {asking ? (clickNeeded ? "Waiting for the check" : "Reading the ledger") : "Write my brief"}
            </button>
          }
        />
        <ChallengeSlot ref={challenge} clickNeeded={clickNeeded} />
      </form>

      <p className="mt-3 min-h-[1.1rem] text-[0.8125rem] leading-snug text-ink-2" role="status">
        {empty ? "Say who's reading first, or start from one of the briefs below." : asking ? "" : s.note}
      </p>
      <p className="mt-1 text-[0.8125rem] leading-snug text-ink-2">
        Your text goes to OpenAI to write the answer and may be used to improve their models. Keep it non-confidential.
        Every claim links back to the ledger, which is the source.
      </p>

      <div className="mt-5 lg:mt-6">
        <span id={startersId} className="text-sm text-ink-2">
          Or start from
        </span>
        <Starters
          labelledBy={startersId}
          value={chosen}
          onChoose={choose}
          options={[{ value: GENERAL, label: "The general brief" }, ...starters.map((label) => ({ value: label, label }))]}
        />
        <button
          type="button"
          className="mt-2.5 rounded-full bg-white/60 px-3.5 py-1.5 text-sm font-medium text-ink ring-1 ring-ink/[0.06] backdrop-blur-[3px] backdrop-saturate-150 transition-transform duration-150 ease-out active:scale-[0.97]"
          onClick={() => {
            setText("");
            box.current?.focus();
          }}
        >
          Paste a public job ad
        </button>
      </div>
    </div>
  );
}
