/**
 * The CSV Converter, on an invented feedlot: pick a closed period and a date
 * basis, convert it, and get one CSV row per sale line in the 34 columns of
 * the gross-margin report, plus Cattle Class, for a Power BI report.
 *
 *   ./logic.ts   the production rules: periods, the extractor's selection and
 *                gates, the anomaly scan, derive_row, reconcile, the folder
 *   ./data.ts    the invented movements, Jan to Apr 2026, with the day fixed
 *   ./view.ts    the controls' state and how a cell is shown
 *
 * A run is one call to runExport, which returns the next folder instead of
 * writing files.
 */

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DEFAULT_BASIS, listedFindings, longDate, replayRuns, runExport, type Basis, type FolderFile, type RunResult, type Window } from "./logic";
import { ALLOCATED_THROUGH, DATABASE, EARLIER_RUNS, FIRST_DATA_YEAR, TODAY, TOOL_VERSION } from "./data";
import { currentWindow, type Selection } from "./view";
import { BTN, Panel, TabPanel, TabStrip, type TabDef } from "./controls";
import PeriodPicker from "./PeriodPicker";
import WindowPanel from "./WindowPanel";
import Timeline from "./Timeline";
import RunPanel from "./RunPanel";
import CsvTab from "./CsvTab";
import AnomaliesTab from "./AnomaliesTab";
import DetailsTab from "./DetailsTab";
import FolderTab from "./FolderTab";

type TabId = "csv" | "anomalies" | "details" | "folder";

/** "Last month ended" first, as the converter opens: closing a month and
    exporting it is the whole job. */
const INITIAL_SELECTION: Selection = {
  preset: "month",
  pick: { year: 2026, month: 3 },
  from: "2026-02-01",
  to: "2026-03-31",
  basis: DEFAULT_BASIS,
};
const INITIAL_FOLDER: FolderFile[] = replayRuns(DATABASE, EARLIER_RUNS);
const FIRST_MONTH = { year: FIRST_DATA_YEAR, month: 1 };
const LAST_MONTH = { year: Number(TODAY.slice(0, 4)), month: Number(TODAY.slice(5, 7)) };

export default function FeedlotMarginsDemo() {
  const [sel, setSel] = React.useState<Selection>(INITIAL_SELECTION);
  const [folder, setFolder] = React.useState<FolderFile[]>(INITIAL_FOLDER);
  const [result, setResult] = React.useState<RunResult | null>(null);
  const [runs, setRuns] = React.useState(0);
  const [tab, setTab] = React.useState<TabId>("folder");
  const tabsId = React.useId();

  const current = currentWindow(sel, TODAY);

  function run(w: Window, basis: Basis, skipPending: boolean) {
    const r = runExport(DATABASE, folder, w, basis, { skipPending, today: TODAY });
    setResult(r);
    setFolder(r.folder);
    setRuns((n) => n + 1);
    setTab(r.ok ? "csv" : "details");
  }

  function reset() {
    setSel(INITIAL_SELECTION);
    setFolder(INITIAL_FOLDER);
    setResult(null);
    setRuns(0);
    setTab("folder");
  }

  const tabs: TabDef[] = [
    { id: "csv", label: "CSV", count: result?.ok ? result.rows.length : null },
    { id: "anomalies", label: "Anomalies", count: result?.quality ? listedFindings(result.quality).length : null },
    { id: "details", label: "Details" },
    { id: "folder", label: "Folder", count: folder.length },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-serif text-lg leading-tight text-ink">CSV Converter</div>
          <div className="mt-0.5 font-mono text-[10.5px] text-ink-3">
            v{TOOL_VERSION} · today {longDate(TODAY)} · allocation run through {longDate(ALLOCATED_THROUGH)}
          </div>
        </div>
        <Button variant="ghost" className={BTN} onClick={reset}>
          <RotateCcw aria-hidden />
          Reset
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Panel>
          <PeriodPicker
            sel={sel}
            onChange={setSel}
            today={TODAY}
            firstMonth={FIRST_MONTH}
            lastMonth={LAST_MONTH}
            minDate={`${FIRST_DATA_YEAR - 1}-01-01`}
          />
        </Panel>
        <Panel>
          <WindowPanel window={current.window} error={current.error} basis={sel.basis} today={TODAY} movements={DATABASE.movements} />
        </Panel>
      </div>

      <Timeline
        movements={DATABASE.movements}
        window={current.window}
        basis={sel.basis}
        today={TODAY}
        allocatedThrough={ALLOCATED_THROUGH}
      />

      <Panel>
        <RunPanel
          window={current.window}
          basis={sel.basis}
          folder={folder}
          result={result}
          runs={runs}
          onConvert={() => current.window && run(current.window, sel.basis, false)}
          onConvertAnyway={() => result && run(result.window, result.basis, true)}
        />
      </Panel>

      <div>
        <TabStrip tabs={tabs} value={tab} onChange={(id) => setTab(id as TabId)} idBase={tabsId} label="What the last run produced" />
        <div className="min-h-[14rem]">
          <TabPanel idBase={tabsId} id={tab}>
            {tab === "csv" ? <CsvTab key={runs} result={result} /> : null}
            {tab === "anomalies" ? <AnomaliesTab result={result} /> : null}
            {tab === "details" ? <DetailsTab result={result} /> : null}
            {tab === "folder" ? <FolderTab folder={folder} result={result} /> : null}
          </TabPanel>
        </div>
      </div>

      <p className="font-mono text-[11px] leading-relaxed text-ink-3">
        Invented feedlot, consignments, buyers and figures throughout, with the day fixed at {longDate(TODAY)} and the
        month-end allocation run through March. Ported from the production code, not imitated: the period presets and
        the Australian financial year named for the year it ends in; the half-open date window; kill-date and
        move-date selection, with the gate that drops a sale whose kill sheet never arrived but keeps a condemned
        carcase; the pending-allocation stop and Convert anyway, which marks the file PROVISIONAL; the borrowed and
        lent counts; the anomaly scan and its three severities; derive_row&rsquo;s per-head and per-kg rules and its
        blanks, with pay weight standing in for a missing carcase weight and in-weight behind cattle cost per kg;
        Python&rsquo;s float text and minimal CSV quoting; the total sort order; the reconciliation grades against
        the one month with report figures on record; and publishing through a .part file and one rename, replacing
        the same period&rsquo;s other-basis file and warning about overlaps. Simulated: the database is a list in
        memory, the PowerShell extractor and the Python builder run as TypeScript functions, and the folder is a list,
        so nothing touches a disk. The timeline and the bridge table are drawn for this page; the converter reports
        the same counts as lines in its log. Two small departures: a custom range compares years as well as months,
        and Convert anyway reruns the period that stopped, where the converter reruns whatever the controls show. Left
        out: the database and folder pickers, Cancel, the override for a failed reconciliation, the rejected-extract
        file and the column aliasing for renamed database fields.
      </p>
    </div>
  );
}
