/**
 * Cloudflare Turnstile, loaded only when someone asks a question that goes to the model.
 * Returns a one-use token for the Worker to verify, or undefined when no site key is
 * configured (local development) or the check could not run. The Worker decides what a
 * missing token means; nothing is trusted here.
 *
 * The widget renders in the ask form, under the button (see ChallengeSlot). It stays
 * invisible unless Cloudflare wants a click, and the form is told when that starts and
 * ends, so it can say why a box appeared.
 */

interface TurnstileApi {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export interface ChallengeUi {
  /** where the widget goes; without one it falls back to the bottom-right corner */
  host: HTMLElement | null;
  /** true when Cloudflare starts asking for a click, false once that is over */
  onClickNeeded?: (needed: boolean) => void;
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** Long enough for the invisible check. Past it, the question is sent without a token. */
const QUIET_MS = 20_000;
/** Once a click is asked for, the visitor needs time to notice the box and use it. */
const CLICK_MS = 120_000;

let loading: Promise<void> | null = null;

function load(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("turnstile failed to load"));
    };
    document.head.append(s);
  });
  return loading;
}

export async function turnstileToken(siteKey: string, ui?: ChallengeUi): Promise<string | undefined> {
  if (!siteKey) return undefined;
  try {
    await load();
  } catch {
    return undefined;
  }
  const api = window.turnstile;
  if (!api) return undefined;

  return new Promise<string | undefined>((resolve) => {
    const slot = ui?.host?.isConnected ? ui.host : null;
    const host = document.createElement("div");
    if (!slot) host.style.cssText = "position:fixed;right:1rem;bottom:1rem;z-index:60";
    (slot ?? document.body).append(host);

    let id: string | null = null;
    let timer = 0;
    let settled = false;
    const finish = (token?: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      ui?.onClickNeeded?.(false);
      if (id) api.remove(id);
      host.remove();
      resolve(token);
    };
    const giveUpAfter = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => finish(), ms);
    };

    giveUpAfter(QUIET_MS);
    id = api.render(host, {
      sitekey: siteKey,
      appearance: "interaction-only",
      size: "flexible",
      theme: "light",
      callback: (token: string) => finish(token),
      "error-callback": () => finish(),
      "timeout-callback": () => finish(),
      "before-interactive-callback": () => {
        giveUpAfter(CLICK_MS);
        ui?.onClickNeeded?.(true);
      },
      "after-interactive-callback": () => ui?.onClickNeeded?.(false),
    });
  });
}
