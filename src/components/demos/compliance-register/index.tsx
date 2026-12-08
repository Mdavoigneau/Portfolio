/* A marketing compliance register for a financial institution with two
   licensed entities. Material goes in as a draft, is handed over, and is
   reviewed team by team with Compliance last, until the last approval locks
   the exact files that were looked at. This file only composes: the rules are
   in logic.ts, the page's words in asked.ts, the register's read side in
   register.ts, and Claude's side in claude.ts. */

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "./calendar";
import { refOf, run, type Action, type Outcome } from "./logic";
import { converse, EMPTY_CHAT, type Chat, type Intent } from "./claude";
import { FOCUS_ID, INITIAL, PEOPLE } from "./data";
import { BTN, TabStrip, type TabDef } from "./controls";
import type { Ctx, TabId } from "./types";
import PersonaBar from "./PersonaBar";
import RegisterTable from "./RegisterTable";
import SubmissionPage from "./SubmissionPage";
import ClaudePane from "./ClaudePane";
import RulebookPanel from "./RulebookPanel";

export default function ComplianceRegister() {
  const [db, setDb] = React.useState(INITIAL);
  const [viewerId, setViewerId] = React.useState<number>(PEOPLE.imogen);
  const [focusId, setFocusId] = React.useState(FOCUS_ID);
  const [shown, setShown] = React.useState<number | undefined>(undefined);
  const [tab, setTab] = React.useState<TabId>("submission");
  const [results, setResults] = React.useState<Record<string, Outcome>>({});
  const [last, setLast] = React.useState<string | null>(null);
  const [chat, setChat] = React.useState<Chat>(EMPTY_CHAT);
  const [resetKey, setResetKey] = React.useState(0);

  const record = (key: string, out: Outcome) => {
    setResults((r) => ({ ...r, [key]: out }));
    setLast(key);
  };
  const ctx: Ctx = {
    db,
    viewerId,
    send: (action: Action, key: string) => {
      const out = run(db, action);
      if (out.ok) setDb(out.db);
      record(key, out);
      return out;
    },
    tryOut: (action: Action, key: string) => {
      const out = run(db, action);
      record(key, out);
      return out;
    },
    result: (key) => results[key],
    last,
  };

  function ask(intent: Intent) {
    const out = converse(db, viewerId, focusId, intent);
    setDb(out.db);
    setChat((c) => ({ entries: [...c.entries, ...out.entries], card: out.card ?? c.card }));
    setResults((r) => {
      const next = { ...r };
      delete next.card;
      return next;
    });
    setTab("claude");
  }

  function pressedOnCard(tool: string, outcome: Outcome) {
    setChat((c) => ({
      entries: [...c.entries, { kind: "tool", name: tool, ok: outcome.ok, text: outcome.message, byClick: true }],
      card: outcome.ok ? { mode: "view" } : c.card,
    }));
  }

  function lookAs(id: number) {
    setViewerId(id);
    setShown(undefined);
    setResults({});
    setLast(null);
    setChat(EMPTY_CHAT);
  }

  function open(id: number) {
    setFocusId(id);
    setShown(undefined);
    setResults({});
    setLast(null);
    setChat(EMPTY_CHAT);
    setTab("submission");
  }

  function reset() {
    setDb(INITIAL);
    setViewerId(PEOPLE.imogen);
    setFocusId(FOCUS_ID);
    setShown(undefined);
    setTab("submission");
    setResults({});
    setLast(null);
    setChat(EMPTY_CHAT);
    setResetKey((k) => k + 1);
  }

  const ref = refOf(focusId);
  const tabs: ReadonlyArray<TabDef<TabId>> = [
    { id: "register", label: "Register" },
    { id: "submission", label: <span className="font-mono text-[12px]">{ref}</span>, name: `Submission ${ref}` },
    { id: "claude", label: "In Claude" },
    { id: "rulebook", label: "Rulebook" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-serif text-lg leading-tight text-ink">Marketing compliance register</div>
          <div className="mt-0.5 font-mono text-[10.5px] text-ink-3">
            Two licensed entities, one register · Thu {formatDateTime(db.clock)}, a fixed day
          </div>
        </div>
        <Button variant="ghost" className={BTN} onClick={reset}>
          <RotateCcw aria-hidden />
          Reset the register
        </Button>
      </div>

      <PersonaBar db={db} viewerId={viewerId} focusId={focusId} onViewer={lookAs} />

      <TabStrip tabs={tabs} value={tab} onChange={setTab} label="Register views" idPrefix="cr" />

      <div role="tabpanel" id={`cr-panel-${tab}`} aria-labelledby={`cr-tab-${tab}`} key={`${tab}-${resetKey}`} className="min-h-[18rem]">
        {tab === "register" ? <RegisterTable ctx={ctx} onOpen={open} /> : null}
        {tab === "submission" ? (
          <SubmissionPage
            ctx={ctx}
            submissionId={focusId}
            shown={shown}
            onShow={setShown}
            onRegister={() => setTab("register")}
            onClaude={(purpose) => ask(purpose === "review" ? "review" : "precheck")}
          />
        ) : null}
        {tab === "claude" ? (
          <ClaudePane
            ctx={ctx}
            submissionId={focusId}
            chat={chat}
            onAsk={ask}
            onCard={pressedOnCard}
            onPage={() => setTab("submission")}
            onOpen={open}
          />
        ) : null}
        {tab === "rulebook" ? <RulebookPanel ctx={ctx} /> : null}
      </div>

      <p className="font-mono text-[11px] leading-relaxed text-ink-3">
        Synthetic throughout: an invented advice firm stands in for a financial institution with two licensed entities, with invented people,
        material and findings, and rulebook text that cites only ASIC&rsquo;s public guides RG 234, RG 38 and RG 53. The day is fixed at Thu 10
        Dec 2026, and each change moves the clock three minutes. Ported from the production code, not imitated: the workflow rules (handOver,
        decide, startNewVersion, setReviewOrder with Compliance&rsquo;s hold on the next round, setTurnsToCome, askToSignOff, and signOffBar, so
        nobody signs off a version they supplied), findings numbered and kept across checks (saveFindings, numberFindings, addItemNote), the
        versioned rulebook (saveRulebook), due dates in working days (dueDays, dueState), the register&rsquo;s order, filters and sheet
        (listRegister, isWaitingOn, registerCsv), the page&rsquo;s words (standingOf, whatIsAsked, reviewTrail), the record (describeEvent), and
        the connector&rsquo;s tools under their production names, 12 Claude can call and 8 only the card can, with list_register&rsquo;s
        filters and lines. Each action runs on a copy of the register that is kept only if the rule lets it through, and refusals carry
        production&rsquo;s wording. Simulated: Claude&rsquo;s replies and the findings its checks save are precomputed, though each tool call
        runs the ported rules; uploads are prepared revisions, each a few lines of invented text; emails are recorded, not sent; the cards are
        redrawn in this site&rsquo;s style, and the Viewing as picker stands in for sign-in. Left out: sign-in and passkeys, the admin page, the
        new submission form, deadlines set by hand, withdrawing and removing files on the page, Claude writing files, file storage with real
        previews, reminders and late notices, and SQLite itself.
      </p>
    </div>
  );
}
