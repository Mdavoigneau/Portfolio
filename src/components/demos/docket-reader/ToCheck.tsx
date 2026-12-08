/* Dockets To Check, the list the photos wait in: one row per photo, as read-docket.main.ts returns
   it for the flow to add. Asked names the cells to check and Why says why, both in the script's own
   words; As read keeps what the reader made of the photo, before anyone typed. An ignored docket is
   off the list. */

import { cn } from "@/lib/cn";
import { PHOTOS } from "./data";
import { AS_READ, statusOf, type Reviewed, type Status } from "./review";
import { DocketState } from "./Checker";
import { AMBER_TEXT, FOCUS_RING, ROW, TABLE, TABLE_WRAP, TD, TH } from "./controls";

export interface ToCheckProps {
  reviews: Map<string, Reviewed>;
  statuses: Record<string, Status>;
  onOpen: (id: string) => void;
}

export default function ToCheck({ reviews, statuses, onOpen }: ToCheckProps) {
  const listed = PHOTOS.filter((p) => statusOf(statuses, p.id).kind !== "ignored");
  const ignored = PHOTOS.filter((p) => statusOf(statuses, p.id).kind === "ignored");
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-xs leading-relaxed text-ink-2">
        Each photo becomes a row of this list when it is read. Asked names the cells to check and Why says why, in
        the script&rsquo;s own words; As read keeps what the reader made of the photo. Here Asked and Why follow your
        edits, as the checks run again on every one.
      </p>
      <div className={TABLE_WRAP}>
        <table className={cn(TABLE, "min-w-[46rem]")}>
          <thead>
            <tr>
              <th scope="col" className={TH}>
                Docket
              </th>
              <th scope="col" className={TH}>
                Asked
              </th>
              <th scope="col" className={TH}>
                Why
              </th>
              <th scope="col" className={TH}>
                As read
              </th>
              <th scope="col" className={TH}>
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {listed.map((p) => {
              const v = reviews.get(p.id);
              if (!v) return null;
              const asked = v.row.Asked ? v.row.Asked.split(" ") : [];
              const why = v.row.Why ? v.row.Why.split("\n") : [];
              return (
                <tr key={p.id} className={ROW}>
                  <td className={cn(TD, "w-[8.5rem]")}>
                    <div className="font-mono text-[11.5px] font-medium text-ink">
                      {v.row.Title}
                      {p.note ? <span className="font-sans font-normal text-ink-3"> · {p.note}</span> : null}
                    </div>
                    <div className="text-[11px] text-ink-3">{p.farm}</div>
                    <div className="text-[11px] text-ink-3">
                      {v.row.CheckedAgainst ? `checked against ${v.row.CheckedAgainst}` : "no earlier docket"}
                    </div>
                    <div className="mt-1.5">
                      <DocketState v={v} status={statusOf(statuses, p.id)} />
                    </div>
                  </td>
                  <td className={cn(TD, "w-[8rem]")}>
                    {asked.length ? (
                      <ul className="flex flex-wrap gap-1">
                        {asked.map((a) => (
                          <li key={a} className={cn("rounded bg-series-2/15 px-1 font-mono text-[10.5px]", AMBER_TEXT)}>
                            {a}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-[11px] text-ink-3">nothing</span>
                    )}
                  </td>
                  <td className={cn(TD, "min-w-[16rem]")}>
                    {why.length ? (
                      <ul className="space-y-1">
                        {why.map((w) => (
                          <li key={w} className="font-mono text-[10.5px] leading-snug text-ink-2">
                            {w}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-[11px] text-ink-3">nothing</span>
                    )}
                  </td>
                  <td className={cn(TD, "w-[13rem]")}>
                    <details className="group">
                      <summary
                        className={cn(
                          "cursor-pointer rounded-sm text-[11px] text-brand-700 marker:text-ink-3 hover:underline",
                          FOCUS_RING
                        )}
                      >
                        The reader&rsquo;s JSON
                      </summary>
                      <code className="mt-1 block break-all font-mono text-[10px] leading-snug text-ink-2">
                        {JSON.stringify(AS_READ[p.id]?.raw ?? {})}
                      </code>
                    </details>
                  </td>
                  <td className={cn(TD, "text-right")}>
                    <button
                      type="button"
                      onClick={() => onOpen(p.id)}
                      className={cn(
                        "rounded-md px-2 py-1 text-[11px] font-medium text-brand-700 hover:bg-brand-tint",
                        FOCUS_RING
                      )}
                    >
                      Open<span className="sr-only"> docket {v.row.Title}{p.note ? `, ${p.note}` : ""}</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {ignored.length ? (
        <p className="text-[11px] leading-relaxed text-ink-3">
          Ignored, so off the list:{" "}
          {ignored.map((p) => p.written.docketNo + (p.note ? ` (${p.note})` : "")).join(", ")}. Reset brings{" "}
          {ignored.length === 1 ? "it" : "them"} back.
        </p>
      ) : null}
    </div>
  );
}
