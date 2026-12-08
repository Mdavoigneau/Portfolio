/* What the check reads besides the files: the PO book log, the sites and their person folders,
   and the supplier list. */

import { Check, CircleHelp } from "lucide-react";
import { cn } from "@/lib/cn";
import { BOOKS, PERSON_FOLDERS, SUPPLIERS } from "./data";
import { SITES, poName, rangeName } from "./logic";
import { AMBER_TEXT, Panel, ROW, SectionLabel, TABLE, TABLE_WRAP, TD, TH } from "./controls";
import { siteName } from "./verdict";

export default function BookLog() {
  // The flow sends the person folders it found as SITE|folder pairs.
  const folders = PERSON_FOLDERS.split(";").map((pair) => pair.split("|"));
  const bySite = SITES.filter((s) => folders.some(([site]) => site === s.code));

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-ink-2">
        The one rule for filing without a person: the PO on an invoice is in a book the log confirms as one site&rsquo;s.
        Anything less waits for the accounts team, with its reason: a site the log only guesses, a book shared between sites or
        marked missing, five digits with no D that could be a paper PO or a digital one, or a site that files by person with no
        folder for the book&rsquo;s holder.
      </p>

      <div className={TABLE_WRAP}>
        <table className={cn(TABLE, "min-w-[40rem]")}>
          <caption className="sr-only">The PO book log</caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>Book</th>
              <th scope="col" className={TH}>Kind</th>
              <th scope="col" className={TH}>Held by</th>
              <th scope="col" className={TH}>Enterprise</th>
              <th scope="col" className={TH}>Site</th>
              <th scope="col" className={TH}>Status</th>
            </tr>
          </thead>
          <tbody>
            {BOOKS.map((b) => (
              <tr key={b.first} className={ROW}>
                <td className={cn(TD, "whitespace-nowrap font-mono text-ink")}>{rangeName(b.first, b.last)}</td>
                <td className={cn(TD, "text-ink-2")}>{poName(b.first).startsWith("D") ? "Digital" : "Paper"}</td>
                <td className={cn(TD, "text-ink")}>{b.holder}</td>
                <td className={cn(TD, "text-ink-2")}>{b.enterprise}</td>
                <td className={TD}>
                  {b.site === "MIXED" ? (
                    <span className="text-ink-2">
                      <span className="font-mono">MIXED</span>, several sites
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="font-mono text-ink">{b.site}</span>
                      {b.confirmed ? (
                        <span className="inline-flex items-center gap-0.5 text-pos">
                          <Check className="size-3" aria-hidden />
                          confirmed
                        </span>
                      ) : (
                        <span className={cn("inline-flex items-center gap-0.5", AMBER_TEXT)}>
                          <CircleHelp className="size-3" aria-hidden />
                          a guess
                        </span>
                      )}
                    </span>
                  )}
                </td>
                <td className={cn(TD, b.status === "Missing" ? "font-medium text-neg" : "text-ink-2")}>{b.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 @xl:grid-cols-2">
        <Panel>
          <SectionLabel>Sites</SectionLabel>
          <ul className="flex flex-col gap-1 text-xs">
            {SITES.map((s) => (
              <li key={s.code}>
                <span className="inline-block w-9 font-mono text-ink">{s.code}</span>
                <span className="text-ink-2">{s.name}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
            Each site files by month, and a month closes on the 19th of the month after it. The addresses on an invoice can name
            a site, but only as a suggestion for the accounts team: an address never files an invoice.
          </p>
        </Panel>
        <Panel>
          <SectionLabel>Person folders the flow found</SectionLabel>
          {bySite.map((s) => (
            <p key={s.code} className="text-xs leading-relaxed text-ink-2">
              {siteName(s.code)} ({s.code}) files FY27 by person:{" "}
              {folders
                .filter(([site]) => site === s.code)
                .map(([, folder]) => folder)
                .map((folder, i) => (
                  <span key={folder}>
                    {i > 0 ? ", " : ""}
                    <span className="font-mono text-[11px] text-ink">{folder}</span>
                  </span>
                ))}
              .
            </p>
          ))}
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
            There, an invoice goes in the folder of the person who holds its book. A holder with no folder waits for one.
          </p>
        </Panel>
      </div>

      <Panel>
        <SectionLabel>Our supplier list</SectionLabel>
        <p className="text-xs leading-relaxed text-ink-2">{SUPPLIERS.join(", ")}.</p>
        <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
          The name read is matched by its words, the rarer words counting for more, so MARROWBANK STOCKFEEDS on an invoice is
          Marrowbank Stockfeeds here, and Pellmore Rural Supplies Pty Ltd is not taken for Wexcombe Rural Supplies.
        </p>
      </Panel>
    </div>
  );
}
