import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { DEMO_INFO, type DemoInfo } from "@/lib/demos";

/**
 * The miniatures' components, code-split: each one loads only when its project page
 * scrolls it into view. Their captions live in src/lib/demos.ts.
 */
const COMPONENTS: Record<string, LazyExoticComponent<ComponentType>> = {
  "team-planner": lazy(() => import("./team-planner")),
  "refurb-price": lazy(() => import("./flipfinder")),
  "mp-email": lazy(() => import("./EmailPipelineDemo")),
  "smsf-agent": lazy(() => import("./SmsfAgentDemo")),
  "compliance-reviewer": lazy(() => import("./ComplianceReviewerDemo")),
  "asx-scanner": lazy(() => import("./asx-scanner")),
  "smsf-intake": lazy(() => import("./smsf-intake")),
  "trend-following": lazy(() => import("./trend-following")),
  "irep-claim": lazy(() => import("./irep-terminal")),
  "unit-trust": lazy(() => import("./unit-trust")),
};

export interface DemoEntry extends DemoInfo {
  Component: LazyExoticComponent<ComponentType>;
}

export const DEMOS: Record<string, DemoEntry> = Object.fromEntries(
  Object.entries(COMPONENTS).flatMap(([id, Component]) => {
    const info = DEMO_INFO[id];
    return info ? [[id, { ...info, Component }]] : [];
  })
);

export { DEMO_PAGES, hasAnyDemo, hasDemo, hasDemoPage, type DemoPage } from "@/lib/demos";
