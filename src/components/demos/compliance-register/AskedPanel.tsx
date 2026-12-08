/* The first thing on a submission's page: whose move it is, said to the person
   looking, and what is asked of them (Panel.tsx). Every word comes from
   asked.ts, which the card in Claude reads too. */

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { CHECKS_LABEL, type Asked, type ClaudePurpose } from "./asked";
import { AMBER_TEXT, BTN, LINK } from "./controls";

const TONES: Record<Asked["tone"], { box: string; label: string; title: string }> = {
  plain: { box: "border-line bg-elevated", label: "text-ink-3", title: "text-ink" },
  turn: { box: "border-line bg-elevated", label: AMBER_TEXT, title: "text-ink" },
  changes: { box: "border-neg/40 bg-neg/5", label: "text-neg", title: "text-neg" },
  done: { box: "border-pos/40 bg-pos/5", label: "text-pos", title: "text-ink" },
};

export default function AskedPanel({
  asked,
  currentVersion,
  onFiles,
  onStartVersion,
  onClaude,
  onReroute,
  onCurrent,
}: {
  asked: Asked;
  currentVersion: number;
  onFiles: () => void;
  onStartVersion: () => void;
  onClaude: (purpose: ClaudePurpose) => void;
  onReroute: () => void;
  onCurrent: () => void;
}) {
  const look = TONES[asked.tone];
  return (
    <section aria-labelledby="cr-asked-title" className={cn("flex flex-col gap-3 rounded-lg border px-4 py-4", look.box)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className={cn("font-mono text-[10px] uppercase tracking-wider", look.label)}>{asked.label}</span>
        {asked.aside ? <span className="text-[11px] text-ink-3">{asked.aside}</span> : null}
      </div>
      <h3 id="cr-asked-title" className={cn("max-w-[40rem] font-serif text-[16px] leading-snug", look.title)}>
        {asked.title}
      </h3>

      {asked.checks ? (
        <p className="max-w-[40rem] text-[13px] text-ink">
          <span className="mr-2 font-mono text-[10px] uppercase tracking-wider text-ink-3">{CHECKS_LABEL}</span>
          {asked.checks}
        </p>
      ) : null}
      {asked.flowChange ? (
        <p className="max-w-[40rem] whitespace-pre-wrap border-l-2 border-line-strong pl-3 text-[13px]">
          <span className="mr-2 font-mono text-[10px] uppercase tracking-wider text-ink-3">{asked.flowChange.heading}</span>
          {asked.flowChange.note}
        </p>
      ) : null}
      {asked.askedBy ? (
        <p className="max-w-[40rem] whitespace-pre-wrap border-l-2 border-series-2 pl-3 text-[13px]">
          <span className="mr-2 font-mono text-[10px] uppercase tracking-wider text-ink-3">{asked.askedBy.heading}</span>
          {asked.askedBy.note}
        </p>
      ) : null}
      {asked.quote ? (
        <blockquote
          className={cn(
            "max-w-[40rem] whitespace-pre-wrap text-[13px]",
            asked.tone === "changes" ? "text-ink" : "border-l-2 border-line-strong pl-3 text-ink-2",
          )}
        >
          {asked.quote}
        </blockquote>
      ) : null}
      {asked.body.map((sentence) => (
        <p key={sentence} className="max-w-[40rem] text-[13px] text-ink-2">
          {sentence}
        </p>
      ))}

      {asked.choices ? (
        <div className="flex flex-col gap-1.5 border-t border-line pt-3">
          <p className="text-[13px] font-medium text-ink">{asked.choices.lead}</p>
          <ul className="flex max-w-[40rem] flex-col gap-1 text-[13px] text-ink-2">
            {asked.choices.items.map((choice) => (
              <li key={choice.id}>
                <span className="font-medium text-ink">{choice.label}</span> {choice.when} {choice.then}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {asked.ways ? (
        <div className={cn("flex flex-col gap-2.5 border-t pt-3", asked.tone === "changes" ? "border-neg/30" : "border-line")}>
          <p className="text-[13px] font-medium text-ink">{asked.ways.lead}</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Way
              title="On your own"
              text={asked.ways.own}
              action={
                asked.ways.ownAction.kind === "start_version" ? (
                  <Button variant="outline" className={BTN} onClick={onStartVersion}>
                    {asked.ways.ownAction.label}
                  </Button>
                ) : (
                  <Button variant="outline" className={BTN} onClick={onFiles}>
                    {asked.ways.ownAction.label}
                  </Button>
                )
              }
            />
            <Way
              title="With Claude"
              text={asked.ways.claude}
              action={
                <Button variant="outline" className={BTN} onClick={() => asked.ways && onClaude(asked.ways.claudePurpose)}>
                  {asked.ways.claudeLabel}
                </Button>
              }
            />
          </div>
        </div>
      ) : null}

      {asked.reroute ? (
        <p className="text-[11.5px] text-ink-3">
          {asked.reroute.text}
          {asked.reroute.action ? (
            <>
              {" "}
              <button type="button" className={LINK} onClick={onReroute}>
                {asked.reroute.action}
              </button>
            </>
          ) : null}
        </p>
      ) : null}

      {asked.view === "old_version" ? (
        <div>
          <Button variant="outline" className={BTN} onClick={onCurrent}>
            Go to version {currentVersion}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function Way({ title, text, action }: { title: string; text: string; action: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-line bg-surface px-3.5 py-3">
      <h4 className="text-[13px] font-semibold text-ink">{title}</h4>
      <p className="text-[12.5px] leading-relaxed text-ink-2">{text}</p>
      <div className="mt-auto pt-1">{action}</div>
    </div>
  );
}
