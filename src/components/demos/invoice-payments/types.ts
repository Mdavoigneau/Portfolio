import type { Action, Outcome, PaymentsState, TabId, Views } from "./logic";

/** What every tab receives: the libraries, everything the screens read, the one dispatch path, the last
    outcome on this tab, a way to another tab, and the invoice to open on arrival. */
export interface TabProps {
  state: PaymentsState;
  v: Views;
  send: (action: Action) => Outcome;
  result: Outcome | undefined;
  goTo: (tab: TabId, open?: string | null) => void;
  open: string | null;
}
