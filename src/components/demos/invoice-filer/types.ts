import type { Night, Reading } from "./logic";
import type { Day, Editable, Edits } from "./data";

/** One press of the Run button: the day, the files as sent, and what the check made of them. */
export interface Ran {
  n: number; // 1 for the first run
  day: Day;
  readings: Reading[];
  night: Night;
  signature: string; // the day and the copies as typed, to tell when the inbox has changed since
}

export type TabId = "inbox" | "list" | "books";

/** What the inbox tab needs from the page's state. */
export interface InboxProps {
  idBase: string;
  day: Day;
  last: Ran | null;
  before: Ran | null;
  stale: boolean; // the day or a copy has changed since the last run
  edits: Edits;
  selected: number;
  onSelect: (id: number) => void;
  onEdit: (id: number, value: Editable | null) => void;
}
