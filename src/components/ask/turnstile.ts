/**
 * Cloudflare Turnstile, loaded only when someone asks a question that goes to the model.
 * Returns a one-use token for the Worker to verify, or undefined when no site key is
 * configured (local development) or the check could not run. The Worker decides what a
 * missing token means; nothing is trusted here.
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

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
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

export async function turnstileToken(siteKey: string): Promise<string | undefined> {
  if (!siteKey) return undefined;
  try {
    await load();
  } catch {
    return undefined;
  }
  const api = window.turnstile;
  if (!api) return undefined;

  return new Promise<string | undefined>((resolve) => {
    // Shown only if Cloudflare decides the visitor must interact; otherwise it stays invisible.
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;right:1rem;bottom:1rem;z-index:60";
    document.body.append(host);
    let id: string | null = null;
    const finish = (token?: string) => {
      window.clearTimeout(timer);
      if (id) api.remove(id);
      host.remove();
      resolve(token);
    };
    const timer = window.setTimeout(() => finish(), 20_000);
    id = api.render(host, {
      sitekey: siteKey,
      appearance: "interaction-only",
      callback: (token: string) => finish(token),
      "error-callback": () => finish(),
      "timeout-callback": () => finish(),
    });
  });
}
