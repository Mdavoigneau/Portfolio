import { useLayoutEffect, useRef } from "react";
import { Glass, glassLazy } from "@/components/glass";
import { bandField, drawDots } from "@/lib/halftone";

/**
 * The headline numbers of the general brief, each on a Liquid Glass UI GlassCard held over a
 * patch of the site's halftone: the one place on the paper where the glass has something to
 * bend. The dots hold still, so the cards draw once and then only when the band changes size.
 *
 * A visit without the glass (src/components/glass.tsx) has frosted cards in CSS: what the kit's
 * card is before its glass draws, so the page does not change when it goes plain.
 */

const GlassCard = glassLazy(() => import("@/components/liquid-glass/glass-card"));

const CARD = "flex min-h-[8.25rem] flex-col justify-between gap-3.5 rounded-lg p-4";
/** GlassCard's own look without WebGL: white at its 85% tint over a 3px frost, and its shadow. */
const PLAIN_CARD =
  "border border-transparent bg-white/85 text-neutral-900 backdrop-blur-[3px] backdrop-saturate-150 shadow-[0_16.5px_36px_rgba(0,0,0,0.08),0_26.4px_55.9px_rgba(0,0,0,0.08)]";

export interface Figure {
  value: string;
  label: string;
}

const BAND = "radial-gradient(130% 160% at 0% 0%, #f8faf4 0%, #eef2e8 55%, #e6eee1 100%)";

export function NumbersBand({ numbers }: { numbers: Figure[] }) {
  const dots = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const cv = dots.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const ink = getComputedStyle(cv).getPropertyValue("--color-brand").trim() || "#00786f";
    const paint = () => {
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (w === 0 || h === 0) return;
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawDots(g, w, h, 6, ink, (x, y) => bandField(x, y, w, h));
    };
    paint();
    const resized = new ResizeObserver(paint);
    resized.observe(cv);
    return () => resized.disconnect();
  }, []);

  return (
    <div className="@container relative mt-8 max-w-[53rem] rounded-xl p-3 sm:p-3.5" style={{ background: BAND }}>
      <canvas ref={dots} aria-hidden="true" className="absolute inset-0 block size-full rounded-[inherit]" />
      <div role="list" className="relative grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        <Glass
          plain={numbers.map((n) => (
            <div key={n.label} role="listitem" className={`${PLAIN_CARD} ${CARD}`}>
              <FigureText figure={n} />
            </div>
          ))}
        >
          {numbers.map((n) => (
            <GlassCard key={n.label} role="listitem" className={CARD}>
              <FigureText figure={n} />
            </GlassCard>
          ))}
        </Glass>
      </div>
    </div>
  );
}

function FigureText({ figure }: { figure: Figure }) {
  return (
    <>
      <span className="tnum font-serif text-[2rem] leading-none text-ink">{figure.value}</span>
      <span className="text-[0.8125rem] leading-snug text-ink-2">{figure.label}</span>
    </>
  );
}
