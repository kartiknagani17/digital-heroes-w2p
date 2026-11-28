"use client";
import { FileText } from "lucide-react";
import { useEffect, useState } from "react";
import type { DesignDoc, PrintSpec } from "@/lib/design/types";
import { browserClient } from "@/lib/supabase/client";
import { DocPreview } from "./doc-preview";
import { Mockup } from "./mockup";

/** Shows order / proof artwork: designer documents are re-rendered with the shared renderer. */
export function OrderArtwork({
  doc,
  spec,
  row,
  upload,
  swatch,
  guides = false,
  mockup = true,
}: {
  doc: DesignDoc | null;
  spec: PrintSpec;
  row?: Record<string, string> | null;
  upload?: { url: string | null; name: string; mime: string | null } | null;
  swatch?: string | null;
  guides?: boolean;
  mockup?: boolean;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!doc) return;
    const refs = doc.elements.filter((e) => e.type === "image" && e.src.startsWith("storage:artwork/")).map((e) => (e as { src: string }).src);
    if (!refs.length) return;
    browserClient()
      .storage.from("artwork")
      .createSignedUrls(refs.map((r) => r.slice("storage:artwork/".length)), 3600)
      .then(({ data }) => {
        if (data) setUrls(Object.fromEntries(data.filter((d) => d.signedUrl).map((d) => [`storage:artwork/${d.path}`, d.signedUrl as string])));
      });
  }, [doc]);

  if (doc) {
    const art = <DocPreview doc={doc} spec={spec} row={row} guides={guides} resolveImage={(s) => (s.startsWith("storage:") ? urls[s] : s)} />;
    if (!mockup || guides) return art;
    return (
      <Mockup spec={spec} shape={doc.shape} aspect={doc.widthMm / doc.heightMm} materialSwatch={swatch}>
        {art}
      </Mockup>
    );
  }
  if (upload) {
    const isImg = upload.mime?.startsWith("image/") && upload.url;
    // PDF and PDF-compatible .ai files: show the first page in the browser's PDF viewer
    const isPdf = !isImg && upload.url && (upload.mime === "application/pdf" || /\.(pdf|ai)$/i.test(upload.name));
    const icon = <FileText size={56} strokeWidth={1.2} className="text-muted" />;
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-center">
        {isImg ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={upload.url!} alt={upload.name} className="max-h-64 rounded shadow" />
        ) : isPdf ? (
          <object data={`${upload.url}#toolbar=0&navpanes=0&view=Fit`} type="application/pdf" aria-label={`Preview of ${upload.name}`} className="h-72 w-full max-w-md rounded border border-line bg-white shadow">
            {/* shown when the browser can't render PDFs inline (e.g. some mobile browsers) */}
            <div className="grid h-full place-items-center">{icon}</div>
          </object>
        ) : (
          icon
        )}
        <div className="text-sm font-semibold">{upload.name}</div>
        {upload.url && (
          <a href={upload.url} target="_blank" rel="noreferrer" className="text-xs font-semibold underline decoration-accent underline-offset-4">
            Open file
          </a>
        )}
      </div>
    );
  }
  return null;
}
