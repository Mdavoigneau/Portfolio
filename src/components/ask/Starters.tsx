import { useRef, type KeyboardEvent } from "react";
import { Glass, glassLazy } from "@/components/glass";

/**
 * "Or start from": the general brief and the hand-written starters, as one radio group whose
 * selection travels as Liquid Glass UI's lens (GlassLens, on our own markup: the kit's GlassTabs
 * holds short words on one line, and these are sentences). The track is frosted, so the rail's
 * halftone shows through it; the lens bends the labels it passes and settles as a white pill.
 *
 * While it moves, the lens repaints each text node of a label as one line of text. A sentence
 * that wraps would be painted on one line and cut off, so every word is its own node (`Words`):
 * the browser wraps the label, and the lens paints each word where the browser put it.
 *
 * A visit without the glass (src/components/glass.tsx) has the same list with no lens: the white
 * pill jumps to the chosen brief.
 */

const GlassLens = glassLazy(() => import("@/components/liquid-glass/glass-lens"));

/** A label as one inline element per word, so each word is painted where it sits. */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\s+)/).map((part, i) => (part.trim() === "" ? part : <span key={i}>{part}</span>))}
    </>
  );
}

export interface Starter {
  value: string;
  label: string;
}

interface Props {
  options: Starter[];
  /** the brief on the sheet, or null when it is someone's own question */
  value: string | null;
  onChoose: (value: string) => void;
  labelledBy: string;
}

const KEYS: Record<string, (i: number, n: number) => number> = {
  ArrowDown: (i, n) => (i + 1) % n,
  ArrowRight: (i, n) => (i + 1) % n,
  ArrowUp: (i, n) => (i - 1 + n) % n,
  ArrowLeft: (i, n) => (i - 1 + n) % n,
  Home: () => 0,
  End: (_, n) => n - 1,
};

export function Starters({ options, value, onChoose, labelledBy }: Props) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // One tab stop: the selected option, or the first when the sheet holds someone's own question.
  const stop = Math.max(0, options.findIndex((o) => o.value === value));

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const to = KEYS[e.key]?.(i, options.length);
    const next = to === undefined ? undefined : options[to];
    if (to === undefined || !next) return;
    e.preventDefault();
    buttons.current[to]?.focus();
    onChoose(next.value);
  };

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-orientation="vertical"
      data-glass-host=""
      className="relative isolate mt-2 flex flex-col gap-1 rounded-[20px] bg-white/60 p-1 ring-1 ring-ink/[0.06] backdrop-blur-[3px] backdrop-saturate-150"
    >
      <Glass plain={null}>
        <GlassLens value={value} orientation="vertical" />
      </Glass>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={i === stop ? 0 : -1}
            onClick={() => onChoose(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={`relative cursor-pointer rounded-lg px-3.5 py-2.5 text-left text-[0.9rem] leading-snug font-medium outline-none select-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
              on ? "text-ink [[data-glass-traveling]_&]:text-ink-2" : "text-ink-2 hover:text-ink"
            }`}
          >
            {on ? (
              <span
                aria-hidden
                data-glass-highlight=""
                className="absolute inset-0 rounded-lg bg-white shadow-[0_1px_2px_rgba(12,12,9,0.06),0_3px_10px_rgba(12,12,9,0.06)] [[data-glass-moving]_&]:opacity-0"
              />
            ) : null}
            <span className="relative z-20">
              <Words text={o.label} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
