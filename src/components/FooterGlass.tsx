import { Fragment } from "react";
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from "@/components/liquid-glass/glass-button-group";
import { Out, type FooterGroup } from "./FooterLinks";

/**
 * The footer's links as two bodies of Liquid Glass UI's clear glass (GlassButtonGroup), which
 * bends the hills behind them. The links stay plain links; the group gives them one tab stop and
 * arrow keys between them. Fetched only where the visit gets the glass (FooterLinks).
 */
export default function FooterGlass({ groups, phone }: { groups: FooterGroup[]; phone: boolean }) {
  return groups.map((g) => (
    <nav key={g.title} aria-label={g.title}>
      <GlassButtonGroup aria-label={g.title} material="clear" size={phone ? "sm" : "md"}>
        {g.links.map((l, i) => (
          <Fragment key={l.href}>
            {i > 0 ? <GlassButtonGroupSeparator /> : null}
            <GlassButtonGroupItem asChild>
              <a href={l.href} rel={l.external ? "noopener noreferrer" : undefined} className="no-underline">
                {l.label}
                {l.external ? <Out /> : null}
              </a>
            </GlassButtonGroupItem>
          </Fragment>
        ))}
      </GlassButtonGroup>
    </nav>
  ));
}
