"use client";
import { useEffect, useMemo, useState } from "react";
import { clientFontSource, loadFonts } from "@/lib/design/fonts-client";
import { buildScene, fontsUsed, sceneToSvg } from "@/lib/design/render";
import type { DesignDoc, PrintSpec } from "@/lib/design/types";

/**
 * Client-side render of a DesignDoc through the SAME scene builder the print
 * engine uses — used for live configurator previews and proof viewing.
 */
export function DocPreview({
  doc,
  spec,
  row,
  guides = false,
  mirror = false,
  resolveImage,
  className = "",
}: {
  doc: DesignDoc;
  spec: PrintSpec;
  row?: Record<string, string> | null;
  guides?: boolean;
  mirror?: boolean;
  resolveImage?: (src: string) => string | undefined;
  className?: string;
}) {
  const keys = fontsUsed(doc).join(",");
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadFonts(fontsUsed(doc)).then(() => alive && setReady(keys));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);

  const svg = useMemo(() => {
    if (ready !== keys) return null;
    const scene = buildScene(doc, spec, clientFontSource, row ?? null);
    return sceneToSvg(scene, {
      showBleed: guides,
      mirror,
      resolveImage,
      idPrefix: `p${Math.abs(hash(JSON.stringify(doc.elements.map((e) => e.id))))}`,
      guides: guides ? { doc, spec } : null,
    });
  }, [ready, keys, doc, spec, row, guides, mirror, resolveImage]);

  if (!svg) return <div className={`animate-pulse rounded bg-surface-2 ${className}`} style={{ aspectRatio: `${doc.widthMm}/${doc.heightMm}` }} />;
  return <div className={`[&>svg]:block [&>svg]:h-full [&>svg]:w-full ${className}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
