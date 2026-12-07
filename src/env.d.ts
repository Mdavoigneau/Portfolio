/// <reference path="../.astro/types.d.ts" />

interface ImportMetaEnv {
  /**
   * Overrides the Turnstile site key (public). Unset, builds use TURNSTILE_SITE_KEY from
   * src/lib/site.ts and `astro dev` uses none.
   */
  readonly PUBLIC_TURNSTILE_SITE_KEY?: string;
}
