import type { Action, Db, Outcome } from "./logic";

export type TabId = "register" | "submission" | "claude" | "rulebook";

/** Runs an action for real: it either goes through, or is refused and writes nothing. The outcome shows under the control keyed `key`. */
export type Send = (action: Action, key: string) => Outcome;

/** The latest outcome of the control keyed `key`. */
export type Result = (key: string) => Outcome | undefined;

/** What every part of the page needs: the register, who is looking, and the way to change it. */
export interface Ctx {
  db: Db;
  viewerId: number;
  send: Send;
  /** Runs an action on a copy of the register and throws the copy away: for showing what the rules refuse. */
  tryOut: Send;
  result: Result;
  /** The control that answered last, so a page can repeat a step's answer once that step's form has gone. */
  last: string | null;
}
