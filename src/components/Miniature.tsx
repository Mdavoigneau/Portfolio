import { Suspense, useEffect, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DEMOS } from "@/components/demos";

function Waiting() {
  return <div className="grid h-48 place-items-center text-sm text-ink-3">Loading the miniature</div>;
}

/**
 * One working miniature. The page hydrates this only when its section scrolls into view
 * (client:visible), and the miniature's own code is a separate chunk fetched then. On the
 * server it renders the placeholder, so the static HTML never depends on a miniature.
 */
export default function Miniature({ id }: { id: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const demo = DEMOS[id];
  if (!demo) return null;
  return (
    <TooltipProvider delayDuration={150} skipDelayDuration={300}>
      {ready ? (
        <Suspense fallback={<Waiting />}>
          <demo.Component />
        </Suspense>
      ) : (
        <Waiting />
      )}
    </TooltipProvider>
  );
}
