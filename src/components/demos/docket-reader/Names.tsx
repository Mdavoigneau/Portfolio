/* Docket Names, the office's list the reader matches names against: each farm's machines and
   paddocks, the operators and the farms, each with the other spellings it is written as. A retired
   name stays on the list for the record; the flow passes only the active ones. */

import { cn } from "@/lib/cn";
import { DOCKET_NAMES, FARMS } from "./data";
import { otherSpellings } from "./logic";
import { shortForms } from "./review";
import { Pill, ROW, TABLE, TABLE_WRAP, TD, TH } from "./controls";

/** The list's kinds, each against the docket line it is matched with. */
const GROUPS: { kind: string; line: string; perFarm: boolean }[] = [
  { kind: "Machine", line: "Machine ID", perFarm: true },
  { kind: "Paddock", line: "Paddock", perFarm: true },
  { kind: "Operator", line: "Operator", perFarm: false },
  { kind: "Farm", line: "Property", perFarm: false },
];

function NameChip({ name, also, active }: { name: string; also: string | null | undefined; active: boolean }) {
  const spellings = otherSpellings(also);
  return (
    <li className="inline-flex flex-wrap items-baseline gap-x-1">
      <span className={cn("text-ink", !active && "text-ink-3 line-through")}>{name}</span>
      {spellings.length ? <span className="text-[11px] text-ink-3">also {spellings.join(" or ")}</span> : null}
      {active ? null : (
        <Pill tone="neutral" className="self-center">
          retired
        </Pill>
      )}
    </li>
  );
}

export default function Names() {
  const rows = GROUPS.flatMap((g) =>
    (g.perFarm ? FARMS.map((f): string => f) : [""]).map((farm) => ({
      ...g,
      farm,
      names: DOCKET_NAMES.filter((n) => n.kind === g.kind && n.farm === farm),
    }))
  );
  const short = shortForms();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-ink-2">
        The office keeps this list. Each name is matched with its line on the docket, a farm&rsquo;s machines and
        paddocks only on that farm&rsquo;s dockets, and the list is taken as complete: a name not on it is asked
        about.
      </p>
      <div className={TABLE_WRAP}>
        <table className={cn(TABLE, "min-w-[34rem]")}>
          <thead>
            <tr>
              <th scope="col" className={TH}>
                Kind
              </th>
              <th scope="col" className={TH}>
                Farm
              </th>
              <th scope="col" className={TH}>
                Names, with Also Written As
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.kind}-${r.farm}`} className={ROW}>
                <th scope="row" className={cn(TD, "w-[7rem] text-left font-medium text-ink")}>
                  {r.kind}
                  <div className="text-[10.5px] font-normal text-ink-3">the {r.line} line</div>
                </th>
                <td className={cn(TD, "w-[7.5rem] text-ink-2")}>{r.farm || "any farm"}</td>
                <td className={TD}>
                  <ul className="flex flex-wrap gap-x-3 gap-y-1">
                    {r.names.map((n) => (
                      <NameChip key={n.name} name={n.name} also={n.also} active={n.active} />
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-1.5 text-xs leading-relaxed text-ink-2">
        <li>
          <span className="font-medium text-ink">Also Written As.</span> Each spelling listed there counts as the
          name: Kai O is Kai Ostrowski, Pine Rdg is Pine Ridge.
        </li>
        <li>
          <span className="font-medium text-ink">A shared first word.</span> Where every name of a kind on a farm
          begins with the same word, each is matched without it too:{" "}
          {short.map((s, i) => (
            <span key={`${s.farm}-${s.kind}`}>
              {i ? "; " : ""}
              {s.farm} {s.kind.toLowerCase()}s as <span className="font-mono text-[11px]">{s.forms.join(", ")}</span>
            </span>
          ))}
          .
        </li>
        <li>
          <span className="font-medium text-ink">Never merged.</span> Names that differ only by a number, or by East
          and West, are never taken for each other: a Pump 16 is asked about, not read as Pump 15, and Bore East is
          never Bore West.
        </li>
        <li>
          <span className="font-medium text-ink">Retired.</span> A retired name stays here for the record, but the
          flow passes only active names to the reader, so a docket that still says Old Orchard is asked about.
        </li>
      </ul>
    </div>
  );
}
