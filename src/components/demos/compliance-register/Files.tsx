/* A version's files (FileSet.tsx), with what each one says, and the uploads
   that can come up next. Uploads are precomposed: each button adds one file
   revision through addFile, and a file with the same name replaces the old one. */

import * as React from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatBytes, formatDateTime } from "./calendar";
import { userById } from "./logic";
import { FOCUS_ID } from "./data";
import { revisionOf, upload } from "./material";
import type { FileRow } from "./register";
import { BTN, FOCUS_RING, ResultLine } from "./controls";
import type { PageModel } from "./viewing";
import { uploadsFor } from "./viewing";
import type { Ctx } from "./types";

/** Which version is shown: the switch production makes with ?v= in the address. */
export function VersionSwitch({ page, onShow }: { page: PageModel; onShow: (version: number | undefined) => void }) {
  const { versions, shownVersion, row } = page.detail;
  if (versions.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Versions">
      <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-ink-3">Version</span>
      {versions.map((v) => (
        <button
          key={v.n}
          type="button"
          aria-pressed={v.n === shownVersion}
          onClick={() => onShow(v.n === row.version ? undefined : v.n)}
          className={cn(
            "h-7 min-w-7 rounded-full border px-2 font-mono text-[11px]",
            FOCUS_RING,
            v.n === shownVersion ? "border-brand-line bg-brand-tint text-brand-700" : "border-line-strong text-ink-2 hover:text-ink",
          )}
        >
          v{v.n}
          {v.n === row.version ? <span className="sr-only"> (current)</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Notes on the version shown: whether it is the approved, locked set, and what changed in it. */
export function FileNotes({ page }: { page: PageModel }) {
  const shown = page.detail.versions.find((v) => v.n === page.detail.shownVersion);
  if (!shown) return null;
  return (
    <>
      {shown.locked_at ? <p className="text-[12px] text-pos">Locked on {formatDateTime(shown.locked_at)}. These are the approved files.</p> : null}
      {shown.note ? (
        <p className="max-w-[40rem] whitespace-pre-wrap border-l-2 border-line-strong pl-3 text-[13px]">
          <span className="mr-2 font-mono text-[10px] uppercase tracking-wider text-ink-3">What changed in version {shown.n}</span>
          {shown.note}
        </p>
      ) : null}
    </>
  );
}

export function FileSet({ page, ctx }: { page: PageModel; ctx: Ctx }) {
  const { files, shownVersion } = page.detail;
  if (files.length === 0) {
    return <p className="rounded-lg border border-dashed border-line-strong px-3 py-3 text-[12.5px] text-ink-3">Version {shownVersion} has no files yet.</p>;
  }
  return (
    <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
      {files.map((file) => (
        <FileItem key={file.id} file={file} uploader={userById(ctx.db, file.uploaded_by)?.name ?? "Someone"} />
      ))}
    </ul>
  );
}

function FileItem({ file, uploader }: { file: FileRow; uploader: string }) {
  const [open, setOpen] = React.useState(false);
  const preview = revisionOf(file.path)?.preview ?? [];
  const id = `cr-file-${file.id}`;
  return (
    <li className="px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="font-mono text-[12px] text-ink">{file.name}</span>
        <span className="tnum text-[11px] text-ink-3">
          {formatBytes(file.size)} · sha256 <span className="font-mono">{file.sha256.slice(0, 12)}</span>
        </span>
      </div>
      <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3 text-[11px] text-ink-3">
        <span>
          Uploaded by {uploader}, {formatDateTime(file.created_at)}
        </span>
        {preview.length > 0 ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen((o) => !o)}
            className={cn("rounded-sm text-ink-2 underline underline-offset-2 hover:text-ink", FOCUS_RING)}
          >
            {open ? "Hide what it says" : "What it says"}
          </button>
        ) : null}
      </div>
      {open ? (
        <dl id={id} className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-md bg-sunken px-3 py-2 text-[12px]">
          {preview.map((line) => (
            <React.Fragment key={line.part}>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-ink-3">{line.part}</dt>
              <dd className="text-ink">{line.text}</dd>
            </React.Fragment>
          ))}
        </dl>
      ) : null}
    </li>
  );
}

/** The upload buttons, for whoever may change the open version's files. */
export function Uploads({ page, ctx }: { page: PageModel; ctx: Ctx }) {
  const offers = uploadsFor(ctx.db, page);
  if (!page.standing.canEdit) return null;
  const { row } = page.detail;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-line-strong px-3 py-3">
      {offers.length === 0 ? (
        <p className="text-[12px] text-ink-3">
          {row.id === FOCUS_ID ? "Every prepared file is in. Hand it over when you are ready." : "The miniature has no other files prepared for this submission."}
        </p>
      ) : (
        <>
          <p className="text-[12px] text-ink-3">
            Upload a file. In the miniature the files are prepared: each button adds one, and a file with the same name replaces the one in the version.
          </p>
          <div className="flex flex-wrap gap-2">
            {offers.map((offer) => {
              const file = revisionOf(offer.path);
              if (!file) return null;
              return (
                <Button
                  key={offer.path}
                  variant="outline"
                  className={BTN}
                  title={offer.change ?? undefined}
                  onClick={() => ctx.send({ type: "add_file", actorId: ctx.viewerId, via: "web", submissionId: row.id, file: upload(offer.path) }, "upload")}
                >
                  <Upload aria-hidden />
                  {offer.replaces ? `Upload the revised ${file.name}` : `Upload ${file.name}`}
                </Button>
              );
            })}
          </div>
          {offers.some((o) => o.change) ? (
            <ul className="flex flex-col gap-0.5 text-[11.5px] text-ink-3">
              {offers
                .filter((o) => o.change)
                .map((o) => (
                  <li key={o.path}>
                    {revisionOf(o.path)?.name}: {o.change}
                  </li>
                ))}
            </ul>
          ) : null}
        </>
      )}
      <ResultLine outcome={ctx.result("upload")} />
    </div>
  );
}
