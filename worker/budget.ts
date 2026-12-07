import { DurableObject } from "cloudflare:workers";
import { dailyBudget, utcDay, type AppEnv } from "./env";

/**
 * The daily token budget: "after x tokens, stop".
 *
 * One instance (a fixed name) holds one row per UTC day in its SQLite storage. Spending is
 * two-phase so that concurrent requests cannot overshoot the ceiling:
 *
 *   reserve(estimate)          checks used + estimate <= budget and adds the estimate
 *   settle(day, estimate, n)   swaps the estimate for what the provider really billed
 *
 * Each method runs to completion without awaiting anything, and a Durable Object runs one
 * piece of JavaScript at a time, so the check and the write cannot be interleaved with
 * another request's. The estimate is deliberately high, so the sum of what is really spent
 * stays under the sum of what was reserved.
 */

export interface Reservation {
  ok: boolean;
  /** the UTC day the reservation was booked under; settle() needs it back */
  day: string;
  /** tokens counted for that day after this call */
  used: number;
  budget: number;
}

export interface Usage {
  day: string;
  used: number;
  budget: number;
}

const DAY_MS = 86_400_000;
const KEEP_DAYS = 7;

const whole = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

export class TokenBudget extends DurableObject<AppEnv> {
  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, used INTEGER NOT NULL) WITHOUT ROWID");
  }

  #read(day: string): number {
    const rows = this.ctx.storage.sql.exec<{ used: number }>("SELECT used FROM usage WHERE day = ?", day).toArray();
    return whole(rows[0]?.used ?? 0);
  }

  #write(day: string, used: number): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO usage (day, used) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET used = excluded.used",
      day,
      whole(used)
    );
  }

  /** Book `estimate` tokens against today, unless that would pass the ceiling. */
  reserve(estimate: number): Reservation {
    const now = Date.now();
    const day = utcDay(now);
    const budget = dailyBudget(this.env);
    const want = whole(estimate);
    this.ctx.storage.sql.exec("DELETE FROM usage WHERE day < ?", utcDay(now - KEEP_DAYS * DAY_MS));

    const used = this.#read(day);
    if (want === 0 || used + want > budget) return { ok: false, day, used, budget };
    this.#write(day, used + want);
    return { ok: true, day, used: used + want, budget };
  }

  /** Replace a reservation with the real cost (0 when the provider billed nothing). Returns today's count. */
  settle(day: string, estimate: number, actual: number): Usage {
    this.#write(day, this.#read(day) - whole(estimate) + whole(actual));
    return this.usage();
  }

  usage(): Usage {
    const day = utcDay(Date.now());
    return { day, used: this.#read(day), budget: dailyBudget(this.env) };
  }
}

/**
 * The one instance. The hint only matters the first time it is created: it puts the object
 * in Oceania, where this site's readers are, rather than wherever the first request came from.
 */
export const budgetOf = (env: AppEnv) => env.BUDGET.getByName("daily-token-budget", { locationHint: "oc" });
