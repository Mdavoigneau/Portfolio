/* The sign-off (DecisionForm.tsx) and asking someone to sign off
   (AskSignOff.tsx). This form, on the page and on the card in Claude, is the
   only way anything is approved or sent back, and every button asks once more
   before acting. The choices, their buttons and their questions come from
   asked.ts, so the page and the card say the same. Both are bound to the
   version and the turn on screen: a decision for anything else is refused. */

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { MAX_ASK_NOTE, type Outcome, type Seen } from "./logic";
import type { Choice } from "./asked";
import { BTN, FIELD, ResultLine } from "./controls";
import type { Ctx } from "./types";

export function DecisionForm({
  ctx,
  submissionId,
  seen,
  choices,
  draftNote,
  submitter,
  via,
  resultKey,
  onSent,
}: {
  ctx: Ctx;
  submissionId: number;
  seen: Seen;
  choices: Choice[];
  draftNote: string;
  submitter: string;
  via: "web" | "claude";
  resultKey: string;
  onSent?: (outcome: Outcome) => void;
}) {
  const [note, setNote] = React.useState(draftNote);
  const [asking, setAsking] = React.useState<Choice | null>(null);
  const confirmRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (asking) confirmRef.current?.focus();
  }, [asking]);

  const noteMissing = note.trim().length < 3;
  // Approving last, as the main button; the ways of sending it back before it.
  const ordered = [...choices].reverse();
  const fieldId = `cr-decision-note-${via}`;

  function submit(choice: Choice) {
    setAsking(null);
    const out = ctx.send({ type: "decide", actorId: ctx.viewerId, via, submissionId, decision: choice.id, note, seen }, resultKey);
    onSent?.(out);
  }

  return (
    <div className="flex flex-col gap-2.5">
      <label htmlFor={fieldId} className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
        Your notes
      </label>
      <p className="text-[11.5px] text-ink-3">
        {draftNote
          ? "Filled in from the draft notes your Claude saved. Read them over and change what you like before you decide."
          : "Type them here. If you review in Claude, the draft it saves is filled in here for you to read and edit."}
      </p>
      <textarea
        id={fieldId}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        rows={4}
        maxLength={4000}
        placeholder="What needs to change, or anything to record with your approval"
        className={FIELD}
      />
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <p className="max-w-md text-[11.5px] text-ink-3">
          A note is needed to send it back, and goes to {submitter} as written. With an approval it is optional, and kept on the record.
        </p>
        <div className="flex flex-wrap gap-2">
          {ordered.map((choice) => (
            <Button
              key={choice.id}
              variant={choice.id === "approve" ? "primary" : "outline"}
              className={BTN}
              disabled={asking !== null || (choice.needsNote && noteMissing)}
              title={choice.needsNote && noteMissing ? "Write a note saying what needs to change" : undefined}
              onClick={() => setAsking(choice)}
            >
              {choice.button}
            </Button>
          ))}
        </div>
      </div>
      {asking ? (
        <div role="alertdialog" aria-labelledby={`${fieldId}-confirm`} aria-describedby={`${fieldId}-confirm-text`} className="flex flex-col gap-2 rounded-lg border border-line-strong bg-surface px-3.5 py-3 shadow-card">
          <p id={`${fieldId}-confirm`} className="text-[13px] font-semibold text-ink">
            {asking.confirm.title}
          </p>
          <p id={`${fieldId}-confirm-text`} className="text-[12.5px] text-ink-2">
            {asking.confirm.message}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button ref={confirmRef} variant={asking.id === "approve" ? "primary" : "outline"} className={cn(BTN, asking.id !== "approve" && "border-neg/50 text-neg")} onClick={() => submit(asking)}>
              {asking.confirm.label}
            </Button>
            <Button variant="ghost" className={BTN} onClick={() => setAsking(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      {/* Once a decision goes through, this form leaves: the page or the card says what it did. */}
      <ResultLine outcome={ctx.result(resultKey)} refusalsOnly />
    </div>
  );
}

/**
 * Asking one person in the team whose turn it is to sign it off: a teammate
 * for a second look, or because whoever asks changed the version and cannot.
 * They are emailed with the message, and it is on the record (AskSignOff).
 */
export function AskSignOff({
  ctx,
  submissionId,
  seen,
  people,
  lead,
}: {
  ctx: Ctx;
  submissionId: number;
  seen: Seen;
  people: Array<{ id: number; name: string }>;
  lead: string;
}) {
  const one = people.length === 1;
  const [person, setPerson] = React.useState(one ? String(people[0]?.id ?? "") : "");
  const [note, setNote] = React.useState("");
  return (
    <form
      className="flex max-w-xl flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        const out = ctx.send({ type: "ask_sign_off", actorId: ctx.viewerId, via: "web", submissionId, person: Number(person), note, seen }, "ask");
        if (out.ok) setNote("");
      }}
    >
      <p className="text-[11.5px] text-ink-3">{lead}</p>
      <div className="flex flex-col gap-1">
        <label htmlFor="cr-ask-person" className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
          Who
        </label>
        <select id="cr-ask-person" required value={person} onChange={(event) => setPerson(event.target.value)} className={cn(FIELD, "h-8 py-0")}>
          {!one ? (
            <option value="" disabled>
              Choose someone
            </option>
          ) : null}
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="cr-ask-note" className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
          Message, if you want one
        </label>
        <textarea
          id="cr-ask-note"
          rows={2}
          maxLength={MAX_ASK_NOTE}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="I changed the risk line in the new version: can you sign it off?"
          className={FIELD}
        />
      </div>
      <div>
        <Button type="submit" variant="outline" className={BTN} disabled={person === ""}>
          Ask to sign off
        </Button>
      </div>
      <ResultLine outcome={ctx.result("ask")} />
    </form>
  );
}
