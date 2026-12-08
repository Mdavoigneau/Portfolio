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
  "compliance-reviewer": lazy(() => import("./compliance-register")),
  "asx-scanner": lazy(() => import("./asx-scanner")),
  "smsf-intake": lazy(() => import("./smsf-intake")),
  "trend-following": lazy(() => import("./trend-following")),
  "irep-claim": lazy(() => import("./irep-terminal")),
  "unit-trust": lazy(() => import("./unit-trust")),
  "invoice-payments": lazy(() => import("./invoice-payments")),
  "invoice-filer": lazy(() => import("./invoice-filer")),
  "feedlot-margins": lazy(() => import("./feedlot-margins")),
  "ag-news-digest": lazy(() => import("./news-digest")),
  "docket-reader": lazy(() => import("./docket-reader")),
  "fuel-map": lazy(() => import("./fuel-map")),
  "pasture-biomass": lazy(() => import("./pasture-biomass")),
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
