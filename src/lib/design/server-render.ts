import "server-only";
import { loadServerFonts } from "./fonts-server";
import { buildScene, fontsUsed, sceneToSvg } from "./render";
import type { DesignDoc, PrintSpec } from "./types";

/** Server-side SVG of a document (gallery, template thumbnails, invoices). */
export async function renderDocSvg(
  doc: DesignDoc,
  spec: PrintSpec,
  opts: { row?: Record<string, string> | null; id?: string; resolveImage?: (s: string) => string | undefined } = {},
) {
  const fonts = await loadServerFonts(fontsUsed(doc));
  const scene = buildScene(doc, spec, fonts, opts.row ?? null);
  return sceneToSvg(scene, { showBleed: false, idPrefix: opts.id ?? "g", resolveImage: opts.resolveImage });
}
