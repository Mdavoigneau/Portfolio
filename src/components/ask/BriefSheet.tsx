import { Fragment, type CSSProperties } from "react";
import type { BriefView, EvidenceView } from "@/lib/brief-view";
import { askBrief, resetBrief, useBrief } from "./store";

/**
 * The brief, printed on the sheet. Prerendered with the general brief (what crawlers and
 * first-time readers get); once someone asks, it reprints for them. The evidence is always
 * the ledger's own sentences: `segments` come from src/lib/brief.ts, never from a model.
 */

interface Number {
  value: string;
  label: string;
}

interface Props {
  /** the general brief, built at build time */
  initial: BriefView;
  lead: string;
  numbers: Number[];
}

function Mark({ provenance }: { provenance: EvidenceView["provenance"] }) {
  if (provenance !== "team" && provenance !== "self") return null;
  return <span aria-hidden className={`prov mr-1.5 ${provenance === "self" ? "prov-self" : ""}`} />;
}

function Evidence({ e, first }: { e: EvidenceView; first: number }) {
  let i = first;
  return (
    <div className="row border-t border-line py-5">
      <div>
        <h2 className="font-sans text-base font-semibold tracking-normal text-ink">
          <a href={e.href} className="no-underline underline-offset-4 hover:underline">
            {e.title}
          </a>
        </h2>
        <p className="prose-brief mt-1.5">
          {e.segments.map((s, k) =>
            s.mark ? (
              <mark key={k} className="hl" style={{ "--i": i++ } as CSSProperties}>
                {s.text}
              </mark>
            ) : (
              <Fragment key={k}>{s.text}</Fragment>
            )
          )}
        </p>
      </div>
      <aside className="text-sm leading-relaxed text-ink-2 xl:pt-7">
        <span className="block font-semibold text-ink">
          {e.status}, {e.shipped}
        </span>
        {e.metric ? (
          <span className="block">
            <Mark provenance={e.provenance} />
            {e.metric}
            {e.source ? `, ${e.source}` : ""}
          </span>
        ) : null}
        <a href={e.href} className="mt-0.5 inline-block font-semibold text-brand-700 underline decoration-brand-line underline-offset-4">
          {e.miniature ? "Open it, with its miniature" : "Open its page"}
        </a>
      </aside>
    </div>
  );
}

/** "n8n. Everything here was built by hand." highlights only what is missing. */
function Gap({ text }: { text: string }) {
  const cut = text.indexOf(". ");
  const missing = cut > 0 ? text.slice(0, cut) : text.replace(/\.$/, "");
  const rest = cut > 0 ? text.slice(cut) : ".";
  return (
    <p className="prose-brief">
      Not in the ledger: <mark className="hl hl-gap">{missing}</mark>
      {rest}
    </p>
  );
}

export default function BriefSheet({ initial, lead, numbers }: Props) {
  const s = useBrief();
  const general = s.view === null;
  const view = s.view ?? initial;
  const asking = s.phase === "asking";

  let marks = 0;
  const firsts = view.evidence.map((e) => {
    const first = marks;
    marks += e.segments.filter((x) => x.mark).length;
    return first;
  });

  return (
    <div data-asking={asking ? "" : undefined} aria-busy={asking}>
      <div key={s.rev} data-fresh={s.rev > 0 ? "" : undefined}>
        <p className="flex flex-wrap items-baseline gap-x-7 gap-y-1 text-sm text-ink-2">
          {general ? (
            <span className="font-semibold text-ink">The general brief</span>
          ) : view.reader ? (
            <span>
              Brief for <b className="font-semibold text-ink">{view.reader}</b>
            </span>
          ) : (
            <span className="font-semibold text-ink">Your brief</span>
          )}
          {view.evidence.length > 0 ? (
            <span>
              Drawn from{" "}
              <b className="font-semibold text-ink">
                {view.evidence.length} of {view.total} ledger entries
              </b>
            </span>
          ) : null}
          {general ? (
            <a href="/index.md" className="font-medium text-ink-2 underline decoration-line-strong underline-offset-4 lg:ml-auto">
              This page as Markdown
            </a>
          ) : (
            <button type="button" onClick={resetBrief} className="font-semibold text-brand-700 underline decoration-brand-line underline-offset-4">
              Back to the general brief
            </button>
          )}
        </p>

        <h1 className="mt-5 max-w-[53rem] text-[2rem] leading-[1.12] sm:text-[2.5rem]">{view.headline}</h1>

        {general ? (
          <>
            <p className="prose-brief mt-5 max-w-[40rem] text-ink-2">{lead}</p>
            <dl className="mt-8 grid max-w-[53rem] grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
              {numbers.map((n) => (
                <div key={n.label} className="flex flex-col-reverse justify-end border-t-[1.5px] border-ink pt-3">
                  <dt className="mt-2 text-sm leading-snug text-ink-2">{n.label}</dt>
                  <dd className="tnum font-serif text-[1.9rem] leading-none">{n.value}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : null}

        {view.evidence.length > 0 ? (
          <div className="mt-8 border-b border-line">
            {view.evidence.map((e, k) => (
              <Evidence key={e.id} e={e} first={firsts[k] ?? 0} />
            ))}
          </div>
        ) : null}

        {view.gaps.length > 0 ? (
          <div className="mt-6 max-w-[40rem]">
            <h2 className="font-sans text-base font-semibold tracking-normal">What's missing</h2>
            <div className="mt-1.5 space-y-2">
              {view.gaps.map((g) => (
                <Gap key={g} text={g} />
              ))}
            </div>
          </div>
        ) : null}

        {view.followups.length > 0 ? (
          <div className="mt-7 flex flex-wrap items-center gap-2.5">
            <span className="mr-1 text-sm text-ink-2">Ask next</span>
            {view.followups.map((q) => (
              <button key={q} type="button" className="chip w-auto" onClick={() => void askBrief(q)}>
                {q}
              </button>
            ))}
          </div>
        ) : null}

        {general ? (
          <p className="mt-6 text-sm text-ink-2">
            <span className="prov mr-1.5" aria-hidden />
            reported by the team using it
            <span className="prov prov-self ml-5 mr-1.5" aria-hidden />
            my own estimate
            <a href="/work/" className="ml-5 font-semibold text-brand-700 underline decoration-brand-line underline-offset-4">
              See all {view.total} systems
            </a>
          </p>
        ) : null}
      </div>
    </div>
  );
}
