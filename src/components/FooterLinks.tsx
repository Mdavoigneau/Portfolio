import { Fragment, startTransition, useEffect, useState } from "react";
import { Glass, glassLazy } from "@/components/glass";

/**
 * The footer's links, laid over the print as two bodies of Liquid Glass UI's clear glass
 * (FooterGlass). A visit without the glass (src/components/glass.tsx) has the same two pills in
 * CSS, as the kit draws them before its glass is up, and never fetches the kit.
 */

export interface FooterLink {
  href: string;
  label: string;
  external: boolean;
}

export interface FooterGroup {
  title: string;
  links: FooterLink[];
}

interface Props {
  groups: FooterGroup[];
}

const FooterGlass = glassLazy(() => import("./FooterGlass"));

// Below 40rem the print is square and the rows are a size smaller (32 px instead of 40).
const PHONE = "(max-width: 40rem)";

/** False on the server; set as a transition, as useGlass is, so the glass keeps its HTML until it hydrates. */
function usePhone(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = matchMedia(PHONE);
    const update = () => startTransition(() => setPhone(query.matches));
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

export const Out = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 16 16 8M10 8h6v6" />
  </svg>
);

export default function FooterLinks({ groups }: Props) {
  const phone = usePhone();
  return (
    <div className="absolute right-(--sheet-px) bottom-[clamp(1rem,3vw,2rem)] left-(--sheet-px) flex flex-wrap gap-x-5 gap-y-3">
      <Glass plain={<PlainGroups groups={groups} phone={phone} />}>
        <FooterGlass groups={groups} phone={phone} />
      </Glass>
    </div>
  );
}

/** The kit's clear group as it is without WebGL: a frosted white pill, the links, a rule between them. */
function PlainGroups({ groups, phone }: { groups: FooterGroup[]; phone: boolean }) {
  return groups.map((g) => (
    <nav key={g.title} aria-label={g.title}>
      <div
        className={`inline-flex shrink-0 items-center rounded-full border border-black/10 bg-white/60 font-semibold whitespace-nowrap text-neutral-900 shadow-sm backdrop-blur-md select-none ${phone ? "p-0.5" : "p-1"}`}
      >
        {g.links.map((l, i) => (
          <Fragment key={l.href}>
            {i > 0 ? <span aria-hidden="true" className={`mx-0.5 w-px shrink-0 bg-current opacity-20 ${phone ? "h-3.5" : "h-4"}`} /> : null}
            <a
              href={l.href}
              rel={l.external ? "noopener noreferrer" : undefined}
              className={`inline-flex shrink-0 items-center justify-center rounded-full no-underline outline-none focus-visible:ring-2 focus-visible:ring-brand-600 [&_svg]:shrink-0 ${phone ? "h-7 min-w-7 gap-1.5 px-3 text-[13px] [&_svg]:size-3.5" : "h-8 min-w-8 gap-2 px-3.5 text-sm [&_svg]:size-4"}`}
            >
              {l.label}
              {l.external ? <Out /> : null}
            </a>
          </Fragment>
        ))}
      </div>
    </nav>
  ));
}
