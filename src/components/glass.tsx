import { Component, lazy, startTransition, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";

/**
 * Liquid Glass, or the plain page. The kit is the heaviest code on the page (about 65 KB gzip),
 * so a visit that cannot use it well never fetches it:
 *
 * - Base.astro's head script marks the page `data-plain` before it is drawn on a metered or slow
 *   connection (Save-Data; Chrome's 2G, or its estimate under 0.5 Mbps; a first byte that took
 *   over 0.8s, for browsers that do not say) or on a device under 4 GB of memory (Chrome says).
 * - `glassAllowed` adds the graphics: WebGL2 on real hardware, not a software stand-in.
 * - `?glass=off` and `?glass=on` override both.
 *
 * The server renders the glass (Astro waits for lazy components), so a visit that gets it sees no
 * change. A plain visit keeps that HTML until the page is live, then swaps in plain parts drawn
 * as the kit draws itself without WebGL, so nothing moves; `GlassOrPlain` is for the one part
 * whose plain version looks different ("Write my brief"). A glass part that fails to load or to
 * run turns the whole page plain.
 */

type Mode = "both" | "glass" | "plain";

const listeners = new Set<() => void>();
let checked: boolean | undefined;

/**
 * WebGL2 on the device's own graphics, not drawn in software. The browser refuses the context
 * where it would fall back to software; where software was chosen outright, its name says so.
 */
function graphicsOk(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    // Firefox names the renderer itself; Chrome and Safari answer "WebKit WebGL" and name it in the extension.
    let renderer = String(gl.getParameter(gl.RENDERER));
    const info = /^webkit webgl$/i.test(renderer) ? gl.getExtension("WEBGL_debug_renderer_info") : null;
    if (info) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

/** Whether this visit gets the glass. The server renders it, always. */
export function glassAllowed(): boolean {
  if (typeof document === "undefined") return true;
  const root = document.documentElement;
  if (root.hasAttribute("data-plain")) return false;
  if (checked === undefined) {
    checked = /[?&]glass=on(&|$)/.test(location.search) || graphicsOk();
    if (!checked) root.setAttribute("data-plain", "graphics");
  }
  return checked;
}

/** Turns the page plain from here on. */
function goPlain(why: string) {
  if (document.documentElement.hasAttribute("data-plain")) return;
  document.documentElement.setAttribute("data-plain", why);
  listeners.forEach((l) => l());
}

/**
 * "both" while the page hydrates (what the server rendered), then "glass" or "plain".
 *
 * The change is a transition, not an urgent update. A glass part whose code is still on its way
 * has not hydrated yet; an urgent update to it makes React drop the server's HTML and show the
 * part's fallback until the code arrives, so "Write my brief" vanished for up to 2s on a cold
 * visit and the figures fell back to their plain cards. A transition waits for the part to
 * hydrate, and the server's glass stays on screen meanwhile.
 */
export function useGlass(): Mode {
  const [mode, setMode] = useState<Mode>("both");
  useEffect(() => {
    const update = () => startTransition(() => setMode(glassAllowed() ? "glass" : "plain"));
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return mode;
}

/**
 * A kit component, fetched only where the visit gets the glass. Elsewhere it never loads, and the
 * server's HTML for it stays as it is until `useGlass` swaps the plain part in.
 */
// (`any` as React's own `lazy` has it: a component of any props.)
export function glassLazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  let ready: { default: T } | undefined;
  const get = () => load().then((m) => (ready = m));
  // Started when the island's code runs, not when React first renders the part: no extra round trip.
  if (typeof document !== "undefined" && glassAllowed()) void get().catch(() => {});
  return lazy(() => {
    if (!glassAllowed()) return new Promise<never>(() => {});
    // Already here: React takes a thenable that answers at once, and hydrates the part on the
    // spot. A promise, even a settled one, would make it wait first.
    const m = ready;
    if (m) return { then: (done: (value: { default: T }) => void) => done(m) } as unknown as Promise<{ default: T }>;
    return get();
  });
}

/** Shows `plain` if the glass fails to load or to run, and turns the rest of the page plain. */
class GlassBoundary extends Component<{ plain: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    goPlain("failed");
  }
  override render() {
    return this.state.failed ? this.props.plain : this.props.children;
  }
}

/** The glass, or `plain`, which looks the same as the kit's own HTML for it so nothing moves. */
export function Glass({ plain, children }: { plain: ReactNode; children: ReactNode }) {
  if (useGlass() === "plain") return <>{plain}</>;
  return (
    <GlassBoundary plain={plain}>
      <Suspense fallback={plain}>{children}</Suspense>
    </GlassBoundary>
  );
}

/**
 * For a part whose plain version looks different: the server renders both, and the head script's
 * mark shows the right one before the page is drawn (global.css). Once the page is live, the
 * other one goes.
 */
export function GlassOrPlain({ glass, plain }: { glass: ReactNode; plain: ReactNode }) {
  const mode = useGlass();
  return (
    <>
      {mode === "plain" ? null : (
        <div data-glass-only="" className="contents">
          <GlassBoundary plain={null}>
            <Suspense fallback={null}>{glass}</Suspense>
          </GlassBoundary>
        </div>
      )}
      {mode === "glass" ? null : (
        <div data-plain-only="" className="contents">
          {plain}
        </div>
      )}
    </>
  );
}
