import { forwardRef } from "react";

/**
 * Where Cloudflare's check appears: in the ask form, under the button. It is empty and
 * takes no space unless Cloudflare wants a click; then one line says why the box is there.
 */
export const ChallengeSlot = forwardRef<HTMLDivElement, { clickNeeded: boolean }>(function ChallengeSlot({ clickNeeded }, ref) {
  return (
    <>
      <p aria-live="polite" className={`text-[0.8125rem] font-medium leading-snug text-ink${clickNeeded ? " mt-3" : ""}`}>
        {clickNeeded ? "Cloudflare needs one click to check you're a person. Tick the box below to send your question." : ""}
      </p>
      <div ref={ref} className={clickNeeded ? "mt-2" : undefined} />
    </>
  );
});
