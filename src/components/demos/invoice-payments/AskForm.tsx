/* Send for manager approval: the dialog behind btn_AskManager (Approved) and btn_AskManagerMgr (Manager
   approval). Production runs the InvoiceApproval flow once per invoice; it writes only the comment. */

import * as React from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { neededComment, type Config, type Person } from "./logic";
import { BTN, CommentText, INPUT, REVEAL } from "./controls";

export default function AskForm({
  config,
  count,
  onSend,
  onCancel,
}: {
  config: Config;
  count: number;
  onSend: (approver: Person, note: string) => void;
  onCancel: () => void;
}) {
  const id = React.useId();
  const [email, setEmail] = React.useState(config.approvers[0]?.email ?? "");
  const [note, setNote] = React.useState("");
  const approver = config.approvers.find((a) => a.email === email) ?? config.approvers[0];
  const selectRef = React.useRef<HTMLSelectElement>(null);
  React.useEffect(() => selectRef.current?.focus(), []);
  if (approver === undefined) return null;
  const bracket = neededComment(approver, config.today, config.me, "").trimEnd();

  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      className={cn("rounded-lg border border-brand-line bg-brand-tint/40 px-3.5 py-3", REVEAL)}
    >
      <div id={`${id}-title`} className="text-[13px] font-semibold text-ink">
        Send {count} for manager approval
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
        <label className="flex flex-col gap-1 text-[11px] text-ink-2">
          Manager
          <select ref={selectRef} className={INPUT} value={email} onChange={(e) => setEmail(e.target.value)}>
            {config.approvers.map((a) => (
              <option key={a.email} value={a.email}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-ink-2">
          Note for the manager (optional)
          <input
            className={INPUT}
            value={note}
            maxLength={200}
            placeholder="Why it needs their approval"
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-ink-2">
        Each approval comment will start with <CommentText text={bracket} className="font-mono text-[10.5px]" />.
        The request reaches {approver.name} in Outlook or Teams, with the file attached.
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button className={BTN} onClick={() => onSend(approver, note)}>
          <Send aria-hidden />
          Yes, send
        </Button>
        <Button variant="ghost" className={BTN} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
