/* The rulebook every check runs against (lib/rulebook.ts). Each save is a new
   version and the old ones are kept, so a saved check can always be read next
   to the rules it was made under. Compliance owns it; anyone else who tries
   to change it is refused in the rule's own words. Version 1 is the starter
   the register is seeded with, so it has no author, as in production. */

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatDay } from "./calendar";
import { canEditRulebook, currentRulebook, teamById, userById, type Db, type RulebookVersion } from "./logic";
import { BTN, FIELD, FOCUS_RING, Fold, ResultLine, ROW, SectionHead, TABLE, TABLE_WRAP, TD, TH } from "./controls";
import type { Ctx } from "./types";

export default function RulebookPanel({ ctx }: { ctx: Ctx }) {
  const { db } = ctx;
  const current = currentRulebook(db);
  const versions = [...db.rulebook].sort((a, b) => b.version - a.version);
  const [reading, setReading] = React.useState<number | null>(null);
  const shown = versions.find((v) => v.version === reading) ?? current;
  const viewer = userById(db, ctx.viewerId);
  const compliance = db.users.filter((u) => u.active && teamById(db, u.team_id)?.kind === "compliance").map((u) => u.name);

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[44rem] text-[13px] text-ink-2">
        The rulebook takes the place of the old library of legislation. Compliance owns it, Claude reads it at the start of every check, and every
        saved check records the version it used. It guides a check and does not decide one. Version 1 is the starter the register began with,
        based on RG 234 and RG 38. The rule text is invented for the miniature and cites only ASIC&rsquo;s public regulatory guides RG 234, RG 38
        and RG 53.
      </p>

      <div className={TABLE_WRAP}>
        <table className={cn(TABLE, "min-w-[32rem]")}>
          <caption className="sr-only">Rulebook versions, newest first</caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>
                Version
              </th>
              <th scope="col" className={TH}>
                Saved
              </th>
              <th scope="col" className={TH}>
                What changed
              </th>
              <th scope="col" className={TH}>
                <span className="sr-only">Read</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {versions.map((version) => (
              <tr key={version.version} className={ROW}>
                <td className={cn(TD, "tnum whitespace-nowrap font-mono text-[11px] text-ink")}>
                  v{version.version}
                  {version.version === current.version ? <span className="ml-1.5 font-sans text-[10.5px] text-pos">current</span> : null}
                </td>
                <td className={cn(TD, "whitespace-nowrap text-ink-2")}>
                  {formatDay(version.created_at, db.clock)}, {author(db, version) ?? "seeded"}
                </td>
                <td className={cn(TD, "text-ink-2")}>{version.note}</td>
                <td className={cn(TD, "text-right")}>
                  <button
                    type="button"
                    aria-pressed={shown.version === version.version}
                    onClick={() => setReading(version.version)}
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-[11px]",
                      FOCUS_RING,
                      shown.version === version.version ? "border-brand-line bg-brand-tint text-brand-700" : "border-line-strong text-ink-2 hover:bg-sunken",
                    )}
                  >
                    {shown.version === version.version ? "Reading" : "Read"}
                    <span className="sr-only"> version {version.version}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section aria-labelledby="cr-rulebook-title" className="flex flex-col gap-2.5 rounded-lg border border-line bg-surface px-4 py-3.5">
        <SectionHead
          id="cr-rulebook-title"
          title={`Rulebook v${shown.version}`}
          aside={savedLine(db, shown)}
        />
        <Prose text={shown.body} />
      </section>

      {viewer && canEditRulebook(db, viewer) ? (
        <Fold summary={`Change the rulebook, as ${viewer.name}`} className="border-t border-line-strong pt-3">
          <Editor key={`${current.version}-${ctx.viewerId}`} ctx={ctx} />
        </Fold>
      ) : (
        <div className="flex flex-col gap-2 border-t border-line-strong pt-3">
          <p className="text-[12.5px] text-ink-2">
            Only Compliance can change the rulebook.{" "}
            {compliance.length > 0 ? `To change it here, view the miniature as ${compliance.join(" or ")}.` : ""}
          </p>
          <div>
            <Button
              variant="ghost"
              className={BTN}
              onClick={() =>
                ctx.tryOut({ type: "save_rulebook", actorId: ctx.viewerId, body: `${current.body}\nOne more line.`, note: "Tidied a line." }, "rulebook-try")
              }
            >
              Try saving a change anyway
            </Button>
          </div>
          <ResultLine outcome={ctx.result("rulebook-try")} />
        </div>
      )}
    </div>
  );
}

/** Who saved a version. The starter was seeded rather than saved by someone, so it has none. */
function author(db: Db, version: RulebookVersion): string | null {
  return userById(db, version.created_by)?.name ?? null;
}

function savedLine(db: Db, version: RulebookVersion): string {
  const day = formatDay(version.created_at, db.clock);
  const name = author(db, version);
  return name ? `Saved ${day} by ${name}` : `Seeded ${day} as the starter`;
}

/** Saving a new version: the whole text, and a line saying what changed (saveRulebook refuses an empty note, or no change at all). */
function Editor({ ctx }: { ctx: Ctx }) {
  const current = currentRulebook(ctx.db);
  const [body, setBody] = React.useState(current.body);
  const [note, setNote] = React.useState("");
  return (
    <form
      className="mt-3 flex flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        ctx.send({ type: "save_rulebook", actorId: ctx.viewerId, body, note }, "rulebook");
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="cr-rulebook-body" className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
          Rulebook text
        </label>
        <textarea
          id="cr-rulebook-body"
          rows={12}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          className={cn(FIELD, "font-mono text-[11px]")}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="cr-rulebook-note" className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
          What changed, in a line
        </label>
        <input
          id="cr-rulebook-note"
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Warnings sit next to the claim they qualify"
          className={cn(FIELD, "h-8 py-0")}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="submit" className={BTN}>
          Save as version {current.version + 1}
        </Button>
        <span className="text-[11.5px] text-ink-3">Checks saved from then on record the new version. Earlier checks keep theirs.</span>
      </div>
      <ResultLine outcome={ctx.result("rulebook")} />
    </form>
  );
}

type Block = { kind: "title" | "heading" | "para"; text: string } | { kind: "bullets" | "numbered"; items: string[] };

/** The rulebook is plain Markdown: headings, lists and paragraphs, drawn here without a Markdown library. */
function blocks(body: string): Block[] {
  const out: Block[] = [];
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const last = out[out.length - 1];
    if (line.startsWith("## ")) out.push({ kind: "heading", text: line.slice(3) });
    else if (line.startsWith("# ")) out.push({ kind: "title", text: line.slice(2) });
    else if (line.startsWith("- ")) {
      if (last?.kind === "bullets") last.items.push(line.slice(2));
      else out.push({ kind: "bullets", items: [line.slice(2)] });
    } else if (/^\d+\.\s/.test(line)) {
      const text = line.replace(/^\d+\.\s/, "");
      if (last?.kind === "numbered") last.items.push(text);
      else out.push({ kind: "numbered", items: [text] });
    } else out.push({ kind: "para", text: line });
  }
  return out;
}

function Prose({ text }: { text: string }) {
  return (
    <div className="flex max-w-[44rem] flex-col gap-2 text-[12.5px] leading-relaxed text-ink">
      {blocks(text).map((block, index) => {
        switch (block.kind) {
          case "title":
            return (
              <p key={index} className="font-serif text-[15px] text-ink">
                {block.text}
              </p>
            );
          case "heading":
            return (
              <p key={index} className="mt-1 font-mono text-[10px] uppercase tracking-wider text-ink-3">
                {block.text}
              </p>
            );
          case "para":
            return <p key={index}>{block.text}</p>;
          case "bullets":
            return (
              <ul key={index} className="flex list-disc flex-col gap-1 pl-5">
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            );
          case "numbered":
            return (
              <ol key={index} className="flex list-decimal flex-col gap-1 pl-5">
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            );
        }
      })}
    </div>
  );
}
