/**
 * Docket Checker, as a morning in the office of an agricultural group: four harvest docket photos
 * from two invented farms, already read, wait in Dockets To Check. Fix the amber cells beside a
 * photo and press Confirm, which writes the docket into its farm's Hectare Log below.
 *
 * ./logic.ts ports the production Office Scripts; ./review.ts runs each photo through them and
 * holds what the desk changes; ./data.ts is the invented harvest; ./sheet.ts is the log's grid.
 */

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PHOTOS } from "./data";
import { edit, ignore, reviewDesk, START, statusOf, swap, write, writtenRows, type Desk } from "./review";
import { BTN, Change, Figure, TabBar, TabPanel, type TabDef } from "./controls";
import Checker, { DocketState } from "./Checker";
import ToCheck from "./ToCheck";
import Names from "./Names";
import LogTable from "./LogTable";

type Section = "check" | "list" | "names";

/** The docket on screen at the start: the smudged one, with the most to check. */
const FIRST = "4735";

export default function DocketReaderDemo() {
  const [desk, setDesk] = React.useState<Desk>(START);
  const [section, setSection] = React.useState<Section>("check");
  const [selected, setSelected] = React.useState(FIRST);
  const [active, setActive] = React.useState<string | null>(null);
  const [resetKey, setResetKey] = React.useState(0);
  const sectionIds = React.useId();
  const docketIds = React.useId();

  const reviews = React.useMemo(() => reviewDesk(desk), [desk]);
  const status = (id: string) => statusOf(desk.statuses, id);
  const listed = PHOTOS.filter((p) => status(p.id).kind !== "ignored");
  const current = listed.find((p) => p.id === selected) ?? listed[0];
  const v = current ? reviews.get(current.id) : undefined;
  const waiting = listed.filter((p) => status(p.id).kind === "to-check").length;

  function reset() {
    setDesk(START);
    setSection("check");
    setSelected(FIRST);
    setActive(null);
    setResetKey((k) => k + 1);
  }

  function choose(id: string) {
    setSelected(id);
    setActive(null);
  }

  /** Ignore, then on to the next docket still to check. */
  function ignoreDocket(id: string) {
    setDesk(ignore(desk, id));
    const at = PHOTOS.findIndex((p) => p.id === id);
    const rest = listed.filter((p) => p.id !== id);
    const after = rest.filter((p) => PHOTOS.indexOf(p) > at).concat(rest.filter((p) => PHOTOS.indexOf(p) < at));
    const next = after.find((p) => status(p.id).kind === "to-check") ?? after[0];
    if (next) choose(next.id);
  }

  const sections: TabDef[] = [
    { id: "check", label: "Check a docket" },
    { id: "list", label: `Dockets To Check (${waiting})` },
    { id: "names", label: "Docket Names" },
  ];
  const docketTabs: TabDef[] = listed.map((p) => {
    const pv = reviews.get(p.id);
    return {
      id: p.id,
      label: (
        <span className="flex min-w-0 flex-col items-start gap-1">
          <span className="max-w-full truncate font-mono text-[11.5px] font-medium">
            {p.written.docketNo}
            {p.note ? <span className="font-sans font-normal text-ink-3"> · {p.note}</span> : null}
          </span>
          <span className="max-w-full truncate text-[10.5px] text-ink-3">{p.farm}</span>
          {pv ? <DocketState v={pv} status={status(p.id)} /> : null}
        </span>
      ),
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-serif text-lg leading-tight text-ink">Docket Checker</div>
          <div className="mt-0.5 font-mono text-[10.5px] text-ink-3">
            Photos read 20 Nov 2026 · two invented farms, Tellwood Downs and Mallowfield
          </div>
        </div>
        <Button variant="ghost" className={BTN} onClick={reset}>
          <RotateCcw aria-hidden />
          Reset the dockets
        </Button>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-line bg-surface px-4 py-3 md:grid-cols-4">
          <Figure
            label="Cell accuracy"
            value={<Change from="71.7%" to="92.3%" />}
            hint="the 20 sheets the old local engine read worst"
          />
          <Figure label="Errors not asked about" value={<Change from="38" to="3" />} hint="on the same 20 sheets" />
          <Figure label="Unseen sheets" value="95.4%" hint="cell accuracy on 57 sheets" />
          <Figure
            label="Cells to check"
            value="about 4"
            hint="a docket on the newest books, against the office's bar of one or two"
          />
        </div>
        <p className="font-mono text-[10.5px] leading-relaxed text-ink-3">
          Measured on real dockets. A photo takes about 9 s to read and a flow run about 40 s; here the reading is
          precomputed and the checks run as you type.
        </p>
      </div>

      <div>
        <TabBar
          idBase={sectionIds}
          label="Docket Checker"
          tabs={sections}
          value={section}
          onChange={(id) => setSection(id as Section)}
        />
        <TabPanel idBase={sectionIds} selected={section} className="pt-4">
          {section === "check" ? (
            current && v ? (
              <div className="flex flex-col gap-4">
                <TabBar
                  variant="segmented"
                  idBase={docketIds}
                  label="Dockets to check"
                  tabs={docketTabs}
                  value={current.id}
                  onChange={choose}
                />
                <TabPanel idBase={docketIds} selected={current.id}>
                  <Checker
                    key={`${current.id}-${resetKey}`}
                    v={v}
                    status={status(current.id)}
                    answer={desk.answers[current.id]}
                    active={active}
                    onEdit={(field, text) => setDesk((d) => edit(d, current.id, field, text))}
                    onSwap={(meter) => setDesk(swap(desk, v, meter))}
                    onFocusField={setActive}
                    onConfirm={() => setDesk(write(desk, v, true))}
                    onWriteUnconfirmed={() => setDesk(write(desk, v, false))}
                    onIgnore={() => ignoreDocket(current.id)}
                  />
                </TabPanel>
              </div>
            ) : (
              <p className="text-xs text-ink-3">Every docket is ignored, so Dockets To Check is empty. Reset brings them back.</p>
            )
          ) : null}
          {section === "list" ? (
            <ToCheck
              reviews={reviews}
              statuses={desk.statuses}
              onOpen={(id) => {
                choose(id);
                setSection("check");
              }}
            />
          ) : null}
          {section === "names" ? <Names /> : null}
        </TabPanel>
      </div>

      {current ? (
        <LogTable
          key={resetKey}
          farm={current.farm}
          sheet={desk.sheets[current.farm]}
          written={writtenRows(desk, current.farm)}
        />
      ) : null}

      <p className="font-mono text-[11px] leading-relaxed text-ink-3">
        Invented farms, names, logs, contractor and docket photos throughout, with the day fixed at 20 Nov 2026. The
        rules are ported from the production Office Scripts, not imitated, and every Why line and refusal is in their
        own words: toNumber&rsquo;s letters read as digits (S for 5, O for 0) and units dropped; settleDate&rsquo;s
        window of 60 days back to 1 ahead, which puts a one-off year right; the review rules for two numbers in a box,
        digits past the hundredth and writing above the line; the meter arithmetic and its 0.051 slack; REVIEW_BELOW
        at 0.80; decideNames and snap, with Also Written As, the shared first word and the rule that names differing
        by a number or by East and West never merge; check against the machine&rsquo;s last docket, for starts, the
        14-day date window, a machine worked out from its rotor meter and a second photo of one docket; and
        writeDocket, its refusals in production&rsquo;s order, the first empty row and the formulas copied down.
        Run side by side with the production scripts on these photos and on 3,000 random sets of edits, the port
        gives the same answers. Precomputed: the words Document Intelligence read on each photo, already placed by the printed labels (the
        production layout step); the photo itself is drawn. Production reads a photo once; here the read path runs
        again on every edit, and an ignored docket leaves the history the later photos are checked against. Left out:
        the SharePoint folders, the flow and its duplicate-photo hash, farms whose Log Columns differ from the usual,
        and the layout step&rsquo;s own questions. The screen is the miniature&rsquo;s own, not the production
        app&rsquo;s.
      </p>
    </div>
  );
}
