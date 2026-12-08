/* The register in Claude (lib/connector/tools.ts and the cards it shows). The
   person asks; Claude calls tools; a card in the chat shows the register or
   one submission. Claude's replies are precomputed, and every tool call runs
   the ported rules on this register. The point is the line between them: the
   model proposes, a person decides. The tools that approve, send back or hand
   over are visible to the card only, so the one way to reach them is a
   person's own click. */

import { Check, MousePointerClick, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { Outcome } from "./logic";
import { draftNoteFor } from "./asked";
import { reviewTrail } from "./register";
import { CARD_TOOLS, listRegisterTool, MODEL_TOOLS, prompts, type Card, type Chat, type ChatEntry, type Intent, type RegisterShow, type Tool } from "./claude";
import { BTN, Fold, FOCUS_RING, LINK, Pill, ResultLine, SectionLabel, SMALL_BTN, StagePill } from "./controls";
import { DecisionForm } from "./Decision";
import Trail from "./Trail";
import { pageOf } from "./viewing";
import type { Ctx } from "./types";

export default function ClaudePane({
  ctx,
  submissionId,
  chat,
  onAsk,
  onCard,
  onPage,
  onOpen,
}: {
  ctx: Ctx;
  submissionId: number;
  chat: Chat;
  onAsk: (intent: Intent) => void;
  /** A button on the card was pressed: the card-only tool it called, and what the register said. */
  onCard: (tool: string, outcome: Outcome) => void;
  /** Back to the page of the submission in hand. */
  onPage: () => void;
  /** To the page of a submission listed on the register card. */
  onOpen: (id: number) => void;
}) {
  const asks = prompts(ctx.db, ctx.viewerId, submissionId);
  const viewer = ctx.db.users.find((u) => u.id === ctx.viewerId);
  const used = new Set(chat.entries.flatMap((entry) => (entry.kind === "tool" ? [entry.name] : [])));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-[44rem] flex-col gap-1">
        <p className="font-serif text-[15px] leading-snug text-ink">The model proposes, a person decides.</p>
        <p className="text-[13px] text-ink-2">
          Connected to the register, Claude can read it, check the files against the rulebook and save what it finds, as advice. Approving, sending
          back and handing over sit behind buttons on the card it shows, which call tools Claude cannot see.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-2">
            <SectionLabel className="mb-0">Ask, as {viewer?.name ?? "you"}</SectionLabel>
            <div className="flex flex-wrap gap-1.5">
              {asks.map((ask) => (
                <Button key={ask.intent} variant="outline" className={SMALL_BTN} onClick={() => onAsk(ask.intent)}>
                  {ask.text}
                </Button>
              ))}
            </div>
            <p className="font-mono text-[10.5px] text-ink-3">Replies precomputed. The tools run the ported rules on this register.</p>
          </div>

          {chat.entries.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line-strong px-3.5 py-4 text-[12.5px] text-ink-3">
              Nothing asked yet. Each question shows the tools Claude would call and what the register answered.
            </p>
          ) : (
            <ol aria-label="The conversation" className="flex flex-col gap-2.5">
              {chat.entries.map((entry, index) => (
                <Entry key={index} entry={entry} />
              ))}
            </ol>
          )}

          {chat.card?.mode === "register" ? (
            <RegisterCardView ctx={ctx} show={chat.card.show} onOpen={onOpen} />
          ) : chat.card ? (
            <CardView ctx={ctx} submissionId={submissionId} card={chat.card} onCard={onCard} onPage={onPage} />
          ) : null}
        </div>

        <aside aria-label="The connector's tools" className="flex flex-col gap-4">
          <ToolList title={`Claude can call: ${MODEL_TOOLS.length}`} tools={MODEL_TOOLS} used={used} />
          <ToolList title={`Card only, hidden from Claude: ${CARD_TOOLS.length}`} tools={CARD_TOOLS} used={used} />
          <Fold summary="What each tool does" className="text-[12px]">
            <dl className="mt-2 flex flex-col gap-1.5 text-[11.5px]">
              {[...MODEL_TOOLS, ...CARD_TOOLS].map((tool) => (
                <div key={tool.name}>
                  <dt className="font-mono text-[10.5px] text-ink">{tool.name}</dt>
                  <dd className="text-ink-3">{tool.does}</dd>
                </div>
              ))}
            </dl>
          </Fold>
        </aside>
      </div>
    </div>
  );
}

function ToolList({ title, tools, used }: { title: string; tools: readonly Tool[]; used: Set<string> }) {
  return (
    <div>
      <SectionLabel>{title}</SectionLabel>
      <ul className="flex flex-wrap gap-1">
        {tools.map((tool) => {
          const on = used.has(tool.name);
          return (
            <li
              key={tool.name}
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10.5px]",
                on ? "border-brand-line bg-brand-tint text-brand-700" : "border-line text-ink-2",
              )}
            >
              {on ? <Check className="size-3" aria-hidden /> : null}
              {tool.name}
              {on ? <span className="sr-only">, used in this chat</span> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Entry({ entry }: { entry: ChatEntry }) {
  if (entry.kind === "you") {
    return (
      <li className="ml-auto max-w-[85%] rounded-lg bg-brand-tint px-3 py-2 text-[13px] text-ink">
        <span className="sr-only">You: </span>
        {entry.text}
      </li>
    );
  }
  if (entry.kind === "tool") {
    return (
      <li className="flex flex-col gap-1 border-l-2 border-line-strong pl-3">
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-ink">
          {entry.byClick ? <MousePointerClick className="size-3.5 text-brand-700" aria-hidden /> : <Wrench className="size-3.5 text-ink-3" aria-hidden />}
          <span>{entry.name}</span>
          {entry.byClick ? <Pill tone="brand">your click</Pill> : null}
          <Pill tone={entry.ok ? "pos" : "neg"}>{entry.ok ? "answered" : "refused"}</Pill>
        </div>
        <p className="font-mono text-[11px] leading-relaxed text-ink-2">{entry.text}</p>
        {entry.lines ? (
          <ul className="flex list-disc flex-col gap-0.5 pl-4 font-mono text-[10.5px] leading-relaxed text-ink-3">
            {entry.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
      </li>
    );
  }
  return (
    <li className="flex max-w-[95%] flex-col gap-1 text-[13px] text-ink">
      <span className="font-mono text-[10px] uppercase tracking-wider text-ink-3">Claude</span>
      <p>{entry.text}</p>
      {entry.items ? (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[12.5px] text-ink-2">
          {entry.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * The register as a card in the chat (list_register's card): each submission
 * with its stage and who it waits on. It only shows; acting on one is done on
 * its page, or on its own card.
 */
function RegisterCardView({ ctx, show, onOpen }: { ctx: Ctx; show: RegisterShow; onOpen: (id: number) => void }) {
  const card = listRegisterTool(ctx.db, ctx.viewerId, show);
  if (!card) return null;
  return (
    <section aria-labelledby="cr-register-card-title" className="flex flex-col gap-3 rounded-lg border border-line-strong bg-surface p-3.5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-3">Card in the chat · the register</span>
        <span className="tnum font-mono text-[10.5px] text-ink-3">{card.total === 1 ? "1 submission" : `${card.total} submissions`}</span>
      </div>
      <h4 id="cr-register-card-title" className="font-serif text-[15px] leading-snug text-ink">
        {card.heading}
      </h4>
      {card.rows.length === 0 ? (
        <p className="text-[12.5px] text-ink-3">{card.summary}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {card.rows.map(({ row, waitingOn, waiting, late }) => (
            <li key={row.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => onOpen(row.id)}
                  className={cn("rounded-sm text-left text-[12.5px] font-medium text-ink underline-offset-2 hover:text-brand-700 hover:underline", FOCUS_RING)}
                >
                  <span className="mr-1.5 font-mono text-[11px] font-normal text-ink-3">{row.ref}</span>
                  {row.title}
                </button>
                <div className="text-[11px] text-ink-3">
                  {row.divisionName} · v{row.version}, {row.fileCount === 1 ? "1 file" : `${row.fileCount} files`}
                </div>
                {waitingOn ? (
                  <div className={cn("text-[11px]", late ? "font-medium text-neg" : "text-ink-2")}>
                    Waiting on {waitingOn} {waiting}
                  </div>
                ) : null}
              </div>
              <StagePill row={row} />
            </li>
          ))}
        </ul>
      )}
      <p className="border-t border-line pt-2.5 text-[11px] text-ink-3">
        This card only shows the register. Open a submission to act on it: its page, or its own card, holds the buttons.
      </p>
    </section>
  );
}

/** The card in the chat (the connector's app): the submission as the page shows it, and in two cases the person's buttons. */
function CardView({
  ctx,
  submissionId,
  card,
  onCard,
  onPage,
}: {
  ctx: Ctx;
  submissionId: number;
  card: Exclude<Card, { mode: "register" }>;
  onCard: (tool: string, outcome: Outcome) => void;
  onPage: () => void;
}) {
  const page = pageOf(ctx.db, ctx.viewerId, submissionId);
  if (!page) return null;
  const { detail, standing, asked } = page;
  const { row } = detail;
  const now = ctx.db.clock;

  return (
    <section aria-labelledby="cr-card-title" className="flex flex-col gap-3 rounded-lg border border-line-strong bg-surface p-3.5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-3">Card in the chat · {row.ref}</span>
        <StagePill row={row} />
      </div>
      <h4 id="cr-card-title" className="font-serif text-[15px] leading-snug text-ink">
        {row.title}
      </h4>
      <Trail trail={reviewTrail(detail)} row={row} yourTurn={standing.canDecide} now={now} />
      <p className="text-[12.5px] text-ink">
        <span className="mr-2 font-mono text-[10px] uppercase tracking-wider text-ink-3">{asked.label}</span>
        {asked.title}
      </p>

      {card.mode === "decision" ? (
        asked.choices ? (
          <DecisionForm
            key={`${card.seen.version}-${card.seen.stage}-${ctx.viewerId}`}
            ctx={ctx}
            submissionId={row.id}
            seen={card.seen}
            choices={asked.choices.items}
            draftNote={draftNoteFor(detail, ctx.viewerId)}
            submitter={row.submitterName}
            via="claude"
            resultKey="card"
            onSent={(outcome) => onCard("confirm_decision", outcome)}
          />
        ) : (
          <p className="text-[12.5px] text-ink-3">There is no choice to make here now: the turn moved on after Claude showed this card.</p>
        )
      ) : null}

      {card.mode === "hand_over" ? (
        <div className="flex flex-col items-start gap-2">
          <Button
            className={BTN}
            onClick={() => onCard("confirm_hand_over", ctx.send({ type: "hand_over", actorId: ctx.viewerId, via: "claude", submissionId: row.id }, "card"))}
          >
            Hand over to {standing.firstTeam}
          </Button>
          <ResultLine outcome={ctx.result("card")} />
        </div>
      ) : null}

      {card.mode === "view" ? <ResultLine outcome={ctx.result("card")} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
        <p className="max-w-[30rem] text-[11px] text-ink-3">
          {card.mode === "view"
            ? "This card only shows where it stands. Buttons appear on it when you ask for your choices, or to hand it over."
            : "These buttons call tools hidden from Claude. Only your click reaches them."}
        </p>
        <button type="button" onClick={onPage} className={cn(LINK, "text-[11.5px]")}>
          Open the page
        </button>
      </div>
    </section>
  );
}
