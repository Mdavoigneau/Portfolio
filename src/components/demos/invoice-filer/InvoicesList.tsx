/* The Invoices list as the flow fetches it for the script: the rows earlier nights wrote and,
   once the check has run, tonight's rows, with any earlier row a later copy replaced. */

import { cn } from "@/lib/cn";
import { EARLIER } from "./data";
import { ROW, TABLE, TABLE_WRAP, TD, TDR, TH, THR } from "./controls";
import { VerdictPill, money, refOf } from "./verdict";
import type { Ran } from "./types";

export default function InvoicesList({ last, stale }: { last: Ran | null; stale: boolean }) {
  const updates = new Map((last?.night.updates ?? []).map((u) => [u.id, u]));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-ink-2">
        Each night the flow fetches the newest rows of the Invoices list, up to 5,000 (here, the {EARLIER.length} from earlier
        nights), and the script compares every new file with them. Each run starts from the list as it stood before tonight.{" "}
        {last ? `Below, the list as run ${last.n} leaves it.` : "Run the check to add tonight’s rows."}
      </p>
      <div className={cn(TABLE_WRAP, stale && "opacity-80")}>
        <table className={cn(TABLE, "min-w-[46rem]")}>
          <caption className="sr-only">The Invoices list: earlier rows, then tonight&rsquo;s</caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>Row</th>
              <th scope="col" className={TH}>File</th>
              <th scope="col" className={TH}>Supplier</th>
              <th scope="col" className={TH}>Invoice</th>
              <th scope="col" className={THR}>Total</th>
              <th scope="col" className={TH}>Read</th>
              <th scope="col" className={TH}>Filing</th>
              <th scope="col" className={TH}>Site and folder</th>
            </tr>
          </thead>
          <tbody>
            {EARLIER.map((l) => {
              const u = updates.get(l.row.ID);
              return (
                <tr key={l.row.ID} className={ROW}>
                  <td className={cn(TD, "font-mono text-ink-3")}>{l.row.ID}</td>
                  <td className={cn(TD, "text-ink")}>
                    {l.row.Title}
                    {u ? (
                      <span className="block font-mono text-[10.5px] text-ink-2">
                        replaced tonight by {refOf(u.fields.SameAs)}, a later copy
                      </span>
                    ) : null}
                  </td>
                  <td className={cn(TD, "text-ink-2")}>{l.supplier}</td>
                  <td className={cn(TD, "font-mono")}>{l.row.InvoiceNo || "none"}</td>
                  <td className={cn(TDR, "font-mono")}>{money(l.row.Total)}</td>
                  <td className={cn(TD, "whitespace-nowrap text-ink-2")}>{l.readOn}</td>
                  <td className={TD}>
                    <VerdictPill filing={u ? u.fields.Filing : l.row.Filing} />
                  </td>
                  <td className={cn(TD, "font-mono text-[11px]")}>{l.row.FileTo ? `${l.row.FileTo} ${l.row.FileFolder}` : ""}</td>
                </tr>
              );
            })}
            {last
              ? last.night.rows.map((r, i) => (
                  <tr key={`new-${i}`} className={cn(ROW, "bg-brand-tint/25")}>
                    <td className={cn(TD, "font-mono text-brand-700")}>new</td>
                    <td className={cn(TD, "text-ink")}>
                      <span className="font-mono text-ink-3">#{i + 1}</span> {r.Title}
                    </td>
                    <td className={cn(TD, "text-ink-2")}>{r.Supplier || r.SupplierRead}</td>
                    <td className={cn(TD, "font-mono")}>{r.InvoiceNo || "none"}</td>
                    <td className={cn(TDR, "font-mono")}>{money(r.Total)}</td>
                    <td className={cn(TD, "whitespace-nowrap text-ink-2")}>{last.day.readOn}</td>
                    <td className={TD}>
                      <VerdictPill filing={r.Filing} />
                    </td>
                    <td className={cn(TD, "font-mono text-[11px]")}>{r.FileTo ? `${r.FileTo} ${r.FileFolder}` : ""}</td>
                  </tr>
                ))
              : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
