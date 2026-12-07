/// <reference path="../.astro/types.d.ts" />

interface ImportMetaEnv {
  /** Turnstile site key (public). Empty in local dev unless you set it. */
  readonly PUBLIC_TURNSTILE_SITE_KEY?: string;
}
