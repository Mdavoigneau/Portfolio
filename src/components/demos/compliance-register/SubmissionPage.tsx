/* A submission's page (app/(portal)/submissions/[ref]/page.tsx), read from the
   top: what the submission is, the rounds it has been through, a panel that
   tells the person looking whose move it is, then numbered steps for someone
   with something to do, or the same content as plain sections for someone
   reading, and the record last. The page draws; asked.ts words it. */

import * as React from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { dayOf, formatDue } from "./calendar";
import { DIVISIONS } from "./logic";
import { draftNoteFor, type AskedStep, type ClaudePurpose, type StepId } from "./asked";
import { itemNotes, reviewTrail } from "./register";
import { BTN, FIELD, Fold, FOCUS_RING, Pill, ResultLine, SectionHead, StagePill } from "./controls";
import AskedPanel from "./AskedPanel";
import Trail from "./Trail";
import Findings from "./Findings";
import Record from "./Record";
import Refusals from "./Refusals";
import { FileNotes, FileSet, Uploads, VersionSwitch } from "./Files";
import { AskSignOff, DecisionForm } from "./Decision";
import { OrderLine, RoundForm, TurnsForm } from "./FlowEditor";
import { pageOf, suggestedNote, type PageModel } from "./viewing";
import type { Ctx } from "./types";

/** The steps whose form leaves the page once it has done its job: starting a version, deciding, handing over, setting the next round. */
const MOVES: readonly string[] = ["start", "decide", "hand-over", "round"];

export default function SubmissionPage({
  ctx,
  submissionId,
  shown,
  onShow,
  onRegister,
  onClaude,
}: {
  ctx: Ctx;
  submissionId: number;
  shown: number | undefined;
  onShow: (version: number | undefined) => void;
  onRegister: () => void;
  onClaude: (purpose: ClaudePurpose) => void;
}) {
  const page = pageOf(ctx.db, ctx.viewerId, submissionId, shown);
  if (!page) return null;
  const { detail, standing, asked } = page;
  const { row } = detail;
  const now = ctx.db.clock;
  const notes = itemNotes(detail.events);
  const noteOn = row.status === "released" || row.status === "withdrawn" ? null : row.id;
  const seen = { version: row.version, stage: standing.pending?.position ?? 0 };
  const { anchor, pending, view, working } = standing;
  const fileCount = detail.files.length === 1 ? "1 file" : `${detail.files.length} files`;
  // A form keeps what was typed until the submission moves on.
  const formKey = `${row.id}-${row.version}-${row.status}-${seen.stage}-${ctx.viewerId}`;

  // What a step just did, said under the panel, because its form has left the page. A refusal stays by its form.
  const moved = ctx.last !== null && MOVES.includes(ctx.last) ? ctx.result(ctx.last) : undefined;

  const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start" });
  const startVersion = () => ctx.send({ type: "start_version", actorId: ctx.viewerId, via: "web", submissionId: row.id }, "start");

  // One numbered step, with the heading asked.ts gives it.
  const numbered = (id: StepId, body: (step: AskedStep) => React.ReactNode) => {
    const index = asked.steps.findIndex((step) => step.id === id);
    const step = asked.steps[index];
    if (!step) return null;
    return (
      <Step id={`cr-step-${id}`} n={index + 1} step={step}>
        {body(step)}
      </Step>
    );
  };

  // After Compliance asked for changes, the order shown is the last round's until the next round is set, then the next round's.
  const orderLabel = anchor ? (anchor.roundSet ? "Next round" : "Last round") : "Review order";
  const orderLine = (
    <OrderLine
      key={`order-${formKey}`}
      ctx={ctx}
      submissionId={row.id}
      label={orderLabel}
      order={standing.nextOrder}
      canChange={standing.canReorder}
    />
  );
  const roundForm =
    standing.setsNextRound && anchor && !anchor.roundSet ? (
      <RoundForm key={`round-${formKey}`} ctx={ctx} submissionId={row.id} version={anchor.version} initial={standing.nextOrder.map((s) => s.teamId)} />
    ) : null;
  const flowForm =
    standing.canChangeTurns && pending ? (
      <TurnsForm
        key={`turns-${formKey}`}
        ctx={ctx}
        submissionId={row.id}
        seen={seen}
        approved={standing.approvedTurns.map((s) => s.team)}
        toCome={standing.turnsToCome.map((s) => s.teamId)}
      />
    ) : null;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-wider text-ink-3">
          <button type="button" onClick={onRegister} className={cn("inline-flex items-center gap-1 rounded-sm hover:text-ink", FOCUS_RING)}>
            <ArrowLeft className="size-3" aria-hidden />
            Register
          </button>
          <span aria-hidden>/</span>
          <span>{row.ref}</span>
        </div>
        <h2 className="font-serif text-[1.35rem] leading-tight text-ink">{row.title}</h2>
        <div className="flex flex-wrap gap-1.5">
          <Pill tone="brand">
            {row.divisionName} · {DIVISIONS[row.division].advice}
          </Pill>
          {row.channel ? <Pill>{row.channel}</Pill> : null}
          <Pill>
            v{row.version} · {row.fileCount === 1 ? "1 file" : `${row.fileCount} files`}
          </Pill>
          <StagePill row={row} />
          {row.neededBy ? (
            <Pill tone={row.status !== "released" && row.status !== "withdrawn" && dayOf(now) > row.neededBy ? "neg" : "neutral"}>
              Needed by {formatDue(row.neededBy, now)}
            </Pill>
          ) : null}
          <Pill>Submitted by {row.submitterName}</Pill>
        </div>
        <Trail trail={reviewTrail(detail)} row={row} yourTurn={standing.canDecide} now={now} />
      </header>

      <AskedPanel
        asked={asked}
        currentVersion={row.version}
        onFiles={() => goTo("cr-step-files")}
        onStartVersion={startVersion}
        onClaude={onClaude}
        onReroute={() => goTo("cr-review-flow")}
        onCurrent={() => onShow(undefined)}
      />
      {moved?.ok ? <ResultLine outcome={moved} /> : null}
      <ResultLine outcome={ctx.result("start")} refusalsOnly />

      {roundForm && anchor && !working ? (
        <section className="flex flex-col gap-3">
          <SectionHead title="Set the next round" aside={`${anchor.team} asked for changes`} />
          {roundForm}
        </section>
      ) : null}

      {standing.stuck && pending ? (
        <p className="rounded-md bg-series-2/15 px-3 py-2 text-[12.5px] text-ink">
          Nobody in {pending.team} can sign off version {row.version}: each of them submitted it, supplied it or already approved a turn of it. An admin
          can add someone to {pending.team} on the Admin page, or someone who can change the review flow can give this turn to another team.
        </p>
      ) : null}

      {asked.ask && pending && view !== "review" ? (
        <section className="flex flex-col gap-3">
          <SectionHead title={asked.ask.title} />
          <AskSignOff key={`ask-${formKey}`} ctx={ctx} submissionId={row.id} seen={seen} people={standing.askable} lead={asked.ask.lead} />
        </section>
      ) : null}

      {flowForm && view !== "review" ? (
        <section id="cr-review-flow" className="flex flex-col gap-3">
          <SectionHead title="Review flow" aside="You can change the turns still to come" />
          {flowForm}
        </section>
      ) : null}

      {standing.canReorder && !working ? <section className="border-t border-line pt-3">{orderLine}</section> : null}

      {asked.steps.length > 0 ? (
        <nav aria-label="Steps" className="flex flex-wrap gap-x-5 gap-y-1 border-y border-line py-2 text-[12.5px]">
          {asked.steps.map((step, index) => (
            <a key={step.id} href={`#cr-step-${step.id}`} className={cn("whitespace-nowrap rounded-sm text-ink-2 hover:text-ink", FOCUS_RING)}>
              <span className="mr-1.5 font-semibold text-brand-700">{index + 1}</span>
              {step.nav}
              {step.count !== undefined ? (
                <Pill tone={step.tone === "neg" ? "neg" : "warn"} className="ml-1.5">
                  {step.count}
                  <span className="sr-only"> open</span>
                </Pill>
              ) : null}
            </a>
          ))}
        </nav>
      ) : null}

      {standing.worklist
        ? numbered("open", (step) => (
            <>
              {step.lead ? <p className="text-[11.5px] text-ink-3">{step.lead}</p> : null}
              <Findings
                finding={standing.worklist as NonNullable<typeof standing.worklist>}
                label={standing.worklist?.version_n === row.version ? "Pre-check" : `Pre-check of version ${standing.worklist?.version_n ?? ""}`}
                notes={notes}
                noteOn={noteOn}
                ctx={ctx}
              />
            </>
          ))
        : null}

      {numbered("files", (step) => (
        <>
          <VersionSwitch page={page} onShow={onShow} />
          {view === "review" ? <FileNotes page={page} /> : null}
          {step.lead ? (
            view === "start_version" ? (
              <div className="flex flex-col items-start gap-2.5 rounded-lg border border-line bg-elevated p-3.5">
                <p className="max-w-[40rem] text-[13px] text-ink">{step.lead}</p>
                <Button className={BTN} onClick={startVersion}>
                  Start version {row.version + 1}
                </Button>
              </div>
            ) : (
              <p className="max-w-[40rem] text-[13px] text-ink-2">{step.lead}</p>
            )
          ) : null}
          <FileSet page={page} ctx={ctx} />
          <Uploads page={page} ctx={ctx} />
        </>
      ))}

      {numbered("context", () => (
        <>
          {detail.brief ? (
            <p className="max-w-[40rem] whitespace-pre-wrap text-[13px] text-ink">
              <span className="mr-2 font-mono text-[10px] uppercase tracking-wider text-ink-3">Brief</span>
              {detail.brief}
            </p>
          ) : null}
          {standing.precheck ? (
            <Findings finding={standing.precheck} label="Pre-check" notes={notes} noteOn={noteOn} ctx={ctx} />
          ) : (
            <p className="text-[12.5px] text-ink-3">No pre-check was saved for version {row.version}. A pre-check is optional.</p>
          )}
          {standing.reviewNotes.map((finding) => (
            <Findings key={finding.id} finding={finding} label={`Draft review notes, ${finding.author_name}`} notes={notes} noteOn={noteOn} ctx={ctx} />
          ))}
        </>
      ))}

      {pending
        ? numbered("decide", (step) => (
            <>
              <p className="max-w-[40rem] text-[13px] text-ink-2">{step.lead}</p>
              {asked.choices ? (
                <DecisionForm
                  key={`decide-${formKey}-${draftNoteFor(detail, ctx.viewerId).length}`}
                  ctx={ctx}
                  submissionId={row.id}
                  seen={seen}
                  choices={asked.choices.items}
                  draftNote={draftNoteFor(detail, ctx.viewerId)}
                  submitter={row.submitterName}
                  via="web"
                  resultKey="decide"
                />
              ) : null}
              {asked.ask ? (
                <Fold summary={asked.ask.title} className="border-t border-line pt-2.5">
                  <div className="mt-2.5">
                    <AskSignOff key={`ask-${formKey}`} ctx={ctx} submissionId={row.id} seen={seen} people={standing.askable} lead={asked.ask.lead} />
                  </div>
                </Fold>
              ) : null}
              {flowForm && asked.reroute ? (
                <div id="cr-review-flow">
                  <Fold summary={`${asked.reroute.text} ${asked.reroute.action ?? ""}`.trim()} className="border-t border-line pt-2.5">
                    <div className="mt-2.5">{flowForm}</div>
                  </Fold>
                </div>
              ) : null}
            </>
          ))
        : null}

      {numbered("round", (step) => (
        <>
          <p className="max-w-[40rem] text-[13px] text-ink-2">{step.lead}</p>
          {roundForm}
        </>
      ))}

      {numbered("handover", (step) => (
        <>
          {orderLine}
          {step.lead ? <p className="text-[12.5px] text-ink-3">{step.lead}</p> : <HandOver key={`hand-${formKey}`} ctx={ctx} page={page} fileCount={fileCount} />}
        </>
      ))}

      {asked.steps.length === 0 ? (
        <>
          <section className="flex flex-col gap-3">
            <SectionHead title={`Files in version ${detail.shownVersion}`} aside={fileCount} />
            <VersionSwitch page={page} onShow={onShow} />
            <FileNotes page={page} />
            <FileSet page={page} ctx={ctx} />
          </section>
          {detail.brief ? (
            <section className="flex flex-col gap-2">
              <SectionHead title="Brief" />
              <p className="max-w-[40rem] whitespace-pre-wrap text-[13px] text-ink">{detail.brief}</p>
            </section>
          ) : null}
          {standing.precheck ? <Findings finding={standing.precheck} label="Pre-check" notes={notes} noteOn={noteOn} ctx={ctx} /> : null}
          {standing.reviewNotes.map((finding) => (
            <Findings key={finding.id} finding={finding} label={`Draft review notes, ${finding.author_name}`} notes={notes} noteOn={noteOn} ctx={ctx} />
          ))}
        </>
      ) : null}

      <Record detail={detail} now={now} open={asked.steps.length === 0} />
      <Refusals ctx={ctx} submissionId={row.id} refLabel={row.ref} />
    </div>
  );
}

function Step({ id, n, step, children }: { id: string; n: number; step: AskedStep; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-6 gap-3">
      <span aria-hidden className="w-5 flex-none font-serif text-[1.4rem] leading-[1.1] text-brand-700">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-line pb-1.5">
          <h3 id={`${id}-title`} className="text-[14px] font-semibold text-ink">
            <span className="sr-only">Step {n}: </span>
            {step.title}
          </h3>
          <span className="text-[11px] text-ink-3">{step.aside}</span>
        </div>
        {children}
      </div>
    </section>
  );
}

/** The hand-over: what changed since the version before, then the button that freezes the files and emails the first team. */
function HandOver({ ctx, page, fileCount }: { ctx: Ctx; page: PageModel; fileCount: string }) {
  const { row } = page.detail;
  const [note, setNote] = React.useState(() => suggestedNote(ctx.db, page));
  const first = page.standing.firstTeam;
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        ctx.send({ type: "hand_over", actorId: ctx.viewerId, via: "web", submissionId: row.id, ...(row.version > 1 ? { note } : {}) }, "hand-over");
      }}
    >
      {row.version > 1 ? (
        <div className="flex flex-col gap-1">
          <label htmlFor="cr-version-note" className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
            What changed since version {row.version - 1}
          </label>
          <textarea
            id="cr-version-note"
            rows={2}
            maxLength={2000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Risk line added to the tile"
            className={FIELD}
          />
        </div>
      ) : null}
      {!page.standing.worklist ? (
        <p className="max-w-[40rem] text-[11.5px] text-ink-3">
          No pre-check is saved. It is optional: Claude can check the files against the rulebook first, and nothing here waits on it.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <span className="text-[11.5px] text-ink-3">
          Freezes {page.detail.files.length === 1 ? "this file" : `these ${fileCount}`} and emails {first}.
        </span>
        <Button type="submit" className={BTN}>
          Hand over to {first}
        </Button>
      </div>
      <ResultLine outcome={ctx.result("hand-over")} refusalsOnly />
    </form>
  );
}
