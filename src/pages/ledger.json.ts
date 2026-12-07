import type { APIRoute } from "astro";
import { ledgerJson } from "@/lib/ledger-text";

/** The whole ledger as data: every entry, its status, its figures and where each figure came from. */
export const GET: APIRoute = () =>
  new Response(JSON.stringify(ledgerJson(), null, 2), { headers: { "Content-Type": "application/json; charset=utf-8" } });
