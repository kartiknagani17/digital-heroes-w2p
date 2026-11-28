import "server-only";
/**
 * Image asset resolution for the print engine. Design documents reference
 * customer uploads as `storage:artwork/<path>`; these are fetched with the
 * service-role client and turned into data URIs (for resvg) and embedded
 * images (for pdf-lib). SVG logos are rasterised at production resolution.
 */
import { Resvg } from "@resvg/resvg-js";
import type { PDFDocument, PDFImage } from "pdf-lib";
import type { DesignDoc } from "../design/types";
import { adminClient } from "../supabase/admin";

export interface LoadedAsset {
  src: string;
  mime: string;
  bytes: Uint8Array;
  dataUri: string;
}

export function parseStorageRef(src: string): { bucket: string; path: string } | null {
  if (!src.startsWith("storage:")) return null;
  const rest = src.slice("storage:".length);
  const i = rest.indexOf("/");
  if (i <= 0) return null;
  const bucket = rest.slice(0, i);
  // design documents may only reference artwork or gallery assets, never production files
  if (bucket !== "artwork" && bucket !== "gallery") return null;
  return { bucket, path: rest.slice(i + 1) };
}

function sniffMime(bytes: Uint8Array, fallback = "application/octet-stream") {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  const head = new TextDecoder().decode(bytes.slice(0, 256)).trimStart();
  if (head.startsWith("<svg") || head.startsWith("<?xml")) return "image/svg+xml";
  if (head.startsWith("%PDF")) return "application/pdf";
  return fallback;
}

export async function loadAsset(src: string): Promise<LoadedAsset | null> {
  try {
    let bytes: Uint8Array;
    let mime: string;
    const ref = parseStorageRef(src);
    if (ref) {
      const { data, error } = await adminClient().storage.from(ref.bucket).download(ref.path);
      if (error || !data) return null;
      bytes = new Uint8Array(await data.arrayBuffer());
      mime = sniffMime(bytes, data.type);
    } else if (src.startsWith("data:")) {
      const m = src.match(/^data:([^;,]+)(;base64)?,(.*)$/);
      if (!m) return null;
      bytes = m[2] ? Uint8Array.from(Buffer.from(m[3], "base64")) : new TextEncoder().encode(decodeURIComponent(m[3]));
      mime = m[1];
    } else if (/^https:\/\//.test(src)) {
      // Only our own Supabase project is fetched server-side (no SSRF via design JSON).
      const host = new URL(src).host;
      if (host !== new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://invalid").host) return null;
      const r = await fetch(src);
      if (!r.ok) return null;
      bytes = new Uint8Array(await r.arrayBuffer());
      mime = sniffMime(bytes, r.headers.get("content-type") ?? "");
    } else return null;
    return { src, mime, bytes, dataUri: `data:${mime};base64,${Buffer.from(bytes).toString("base64")}` };
  } catch {
    return null;
  }
}

export async function loadDocAssets(doc: DesignDoc): Promise<Map<string, LoadedAsset>> {
  const srcs = [...new Set(doc.elements.filter((e) => e.type === "image").map((e) => (e as { src: string }).src))];
  const out = new Map<string, LoadedAsset>();
  await Promise.all(
    srcs.map(async (s) => {
      const a = await loadAsset(s);
      if (a) out.set(s, a);
    }),
  );
  return out;
}

/** Embed assets into a PDF; SVGs are rasterised to PNG at ~600 dpi of their placed size. */
export async function embedAssets(pdf: PDFDocument, assets: Map<string, LoadedAsset>, doc: DesignDoc): Promise<Map<string, PDFImage>> {
  const out = new Map<string, PDFImage>();
  for (const [src, a] of assets) {
    try {
      if (a.mime === "image/png") out.set(src, await pdf.embedPng(a.bytes));
      else if (a.mime === "image/jpeg") out.set(src, await pdf.embedJpg(a.bytes));
      else if (a.mime === "image/svg+xml") {
        const el = doc.elements.find((e) => e.type === "image" && e.src === src);
        const widthPx = Math.min(4000, Math.max(300, Math.round(((el?.w ?? 50) / 25.4) * 600)));
        const png = new Resvg(Buffer.from(a.bytes), { fitTo: { mode: "width", value: widthPx } }).render().asPng();
        out.set(src, await pdf.embedPng(png));
      }
    } catch (e) {
      console.error("embed failed", src, e);
    }
  }
  return out;
}
