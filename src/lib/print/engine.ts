import "server-only";
/**
 * Print-file & variable-data engine (PRD §07). Runs ONLY on the server.
 *
 * Triggered when a proof is approved (the approval gate) or when an admin
 * regenerates files. For every order line it produces, from the APPROVED proof
 * snapshot (never the live, editable design):
 *
 *   single artwork   OrderID_PRODUCT_YYYYMMDD_PRINT.pdf   vector, CMYK, bleed + crop marks
 *                    OrderID_PRODUCT_YYYYMMDD_PRINT.png   raster at the product's DPI
 *   CSV merge        OrderID_PRODUCT_YYYYMMDD_ROW-0001.pdf (one per row, also PNG ≤ 100 rows)
 *                    OrderID_PRODUCT_YYYYMMDD_MERGED.pdf  all rows, one page each
 *                    OrderID_PRODUCT_YYYYMMDD_BUNDLE.zip  every row file + manifest.csv
 *   cut products     OrderID_PRODUCT_YYYYMMDD_CUTLINE.svg dieline / holes for the cutter
 *   uploads          OrderID_PRODUCT_YYYYMMDD_SOURCE.ext  customer file, untouched, plus
 *                    PRINT.pdf (vector for PDF/AI; PNG/JPG/SVG placed) and PRINT.png (every upload type;
 *                    PDF/AI are rasterised from the print PDF with pdf.js, see raster.ts)
 *
 * Files live in the private `print-files` bucket under an order folder:
 *   print-files/DH-10042/DH-10042_RACE-BIBS_20261128_MERGED.pdf
 */
import { Resvg } from "@resvg/resvg-js";
import JSZip from "jszip";
import { cmdsToSvgPath, docShapeCmds, resolveHoles } from "../design/geometry";
import { fontsUsed, buildScene, sceneToSvg, type FontSource, type Scene } from "../design/render";
import { loadServerFonts } from "../design/fonts-server";
import { blankDoc } from "../design/factory";
import type { DesignDoc, PrintSpec, VariableData } from "../design/types";
import { adminClient } from "../supabase/admin";
import { embedAssets, loadAsset, loadDocAssets, parseStorageRef, type LoadedAsset } from "./assets";
import { addScenePage, addUploadedPdfPage, newPdf, SLUG } from "./pdf";
import { rasterizePdfPage } from "./raster";

export const PRINT_BUCKET = "print-files";
const MAX_ROW_UPLOADS = 50; // above this, per-row files are delivered inside the ZIP only
const MAX_ROW_PNGS = 100; // per-row PNGs (~0.3 s each); every row always gets its PDF
const MAX_PX = 7000;

export function fileBase(orderNumber: string, productSlug: string, date: Date) {
  const d = date.toISOString().slice(0, 10).replace(/-/g, "");
  return `${orderNumber}_${productSlug.toUpperCase()}_${d}`;
}

interface Output {
  kind: string;
  fileName: string;
  bytes: Uint8Array;
  contentType: string;
  rowIndex?: number;
  meta?: Record<string, unknown>;
  upload: boolean; // false = only inside the zip
}

// --- PNG resolution metadata ----------------------------------------------------
// resvg writes no pHYs chunk, so RIPs / prepress apps would open a 300 dpi file
// at the 72 dpi default (≈4× too big). Stamp the real print resolution in.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** Insert a pHYs chunk (pixels per metre) right after IHDR. Exported for tests. */
export function withPngDpi(png: Uint8Array, dpi: number): Uint8Array {
  const IHDR_END = 8 + 4 + 4 + 13 + 4; // signature + IHDR length/type/data/crc
  if (png.length < IHDR_END) return png;
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(4 + 4 + 9 + 4);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  chunk[16] = 1; // unit: metre
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, IHDR_END), 0);
  out.set(chunk, IHDR_END);
  out.set(png.subarray(IHDR_END), IHDR_END + chunk.length);
  return out;
}

/** The product's print DPI, capped so the long edge stays within MAX_PX. */
function pngDpi(wMm: number, hMm: number, specDpi?: number) {
  const dpi = specDpi || 300;
  const longMm = Math.max(wMm, hMm);
  return (longMm / 25.4) * dpi > MAX_PX ? Math.floor((MAX_PX * 25.4) / longMm) : dpi;
}

export function renderPng(scene: Scene, spec: PrintSpec, resolve: (s: string) => string | undefined, mirror = false) {
  const wMm = scene.widthMm + 2 * scene.bleedMm;
  const hMm = scene.heightMm + 2 * scene.bleedMm;
  const dpi = pngDpi(wMm, hMm, spec.dpi);
  const widthPx = Math.round((wMm / 25.4) * dpi);
  const svg = sceneToSvg(scene, { resolveImage: resolve, mirror, showBleed: true });
  const png = new Resvg(svg, { fitTo: { mode: "width", value: widthPx }, background: "rgba(255,255,255,0)" }).render().asPng();
  return { png: withPngDpi(new Uint8Array(png), dpi), dpi, widthPx, heightPx: Math.round((hMm / 25.4) * dpi) };
}

export function cutlineSvg(doc: DesignDoc, spec: PrintSpec, mirror = false) {
  const holes = resolveHoles(spec.holes, doc.widthMm, doc.heightMm)
    .map((h) => `<circle cx="${h.cx}" cy="${h.cy}" r="${h.r}" fill="none" stroke="#FF00FF" stroke-width="0.1"/>`)
    .join("");
  const flip = mirror ? ` transform="translate(${doc.widthMm} 0) scale(-1 1)"` : "";
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${doc.widthMm}mm" height="${doc.heightMm}mm" viewBox="0 0 ${doc.widthMm} ${doc.heightMm}">` +
    `<g id="CutContour"${flip}><path d="${cmdsToSvgPath(docShapeCmds(doc, 0))}" fill="none" stroke="#FF00FF" stroke-width="0.1"/>${holes}</g></svg>`
  );
}

function csvEscape(v: unknown) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

interface ItemJob {
  orderNumber: string;
  productSlug: string;
  productName: string;
  materialName: string;
  quantity: number;
  copiesPerRow: number;
  spec: PrintSpec;
  doc: DesignDoc | null;
  vars: VariableData | null;
  uploadPath: string | null;
  /** Trim size / shape of the order line — needed to place uploaded artwork. */
  size?: { widthMm: number; heightMm: number; shape: DesignDoc["shape"] };
  proofVersion: number;
  date: Date;
}

/** Pixel size of a PNG / JPEG / SVG, read from the file itself. */
export function imageSize(bytes: Uint8Array, mime: string): { w: number; h: number } | null {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === "image/png" && bytes.length > 24) return { w: dv.getUint32(16), h: dv.getUint32(20) };
  if (mime === "image/jpeg") {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1];
      const len = dv.getUint16(i + 2);
      // SOF0–SOF15 carry the frame size (C4 / C8 / CC are not frames)
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { w: dv.getUint16(i + 7), h: dv.getUint16(i + 5) };
      i += 2 + len;
    }
    return null;
  }
  if (mime === "image/svg+xml") {
    try {
      const r = new Resvg(Buffer.from(bytes));
      return { w: r.width, h: r.height };
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Wrap uploaded raster / SVG artwork in a one-element design document so it
 * goes through the same scene → PDF / PNG / cut-line pipeline as designer
 * artwork. Artwork whose aspect ratio matches the bleed size is assumed to
 * include bleed; otherwise it is fitted (contain) to the trim.
 */
export function uploadDoc(src: string, nat: { w: number; h: number }, size: NonNullable<ItemJob["size"]>, spec: PrintSpec): DesignDoc {
  const { widthMm: W, heightMm: H, shape } = size;
  const b = spec.bleedMm;
  const ar = nat.w / nat.h;
  const withBleed = b > 0 && Math.abs(ar - (W + 2 * b) / (H + 2 * b)) < Math.abs(ar - W / H);
  return {
    ...blankDoc(W, H, shape, spec),
    background: "transparent",
    elements: [
      {
        id: "upload",
        type: "image",
        name: "Uploaded artwork",
        src,
        naturalWidth: nat.w,
        naturalHeight: nat.h,
        fit: "contain",
        rotation: 0,
        bleed: withBleed,
        ...(withBleed ? { x: -b, y: -b, w: W + 2 * b, h: H + 2 * b } : { x: 0, y: 0, w: W, h: H }),
      },
    ],
  };
}

/** Pure generation step (no DB writes) — also used by the dev render script. */
export async function buildOutputs(job: ItemJob, fontsOverride?: FontSource): Promise<Output[]> {
  const base = fileBase(job.orderNumber, job.productSlug, job.date);
  const outputs: Output[] = [];
  const W = job.doc?.widthMm ?? job.size?.widthMm;
  const H = job.doc?.heightMm ?? job.size?.heightMm;
  const info = (row?: number) =>
    `${job.orderNumber} · ${job.productName} · ${W ?? "?"}×${H ?? "?"} mm · ${job.materialName} · proof v${job.proofVersion}` +
    (row !== undefined ? ` · row ${row + 1}` : ` · qty ${job.quantity}`);

  let doc = job.doc;
  if (!doc && job.uploadPath) {
    // Uploaded finished artwork: keep the customer's file untouched as SOURCE,
    // then produce the same print-ready outputs as designer jobs.
    const src = `storage:${job.uploadPath}`;
    const asset = parseStorageRef(src) ? await loadAsset(src) : null;
    if (!asset) throw new Error("Uploaded artwork could not be read from storage.");
    const ext = (job.uploadPath.split(".").pop() || "bin").toLowerCase();
    outputs.push({ kind: "source", fileName: `${base}_SOURCE.${ext}`, bytes: asset.bytes, contentType: asset.mime, upload: true });
    if (!job.size) throw new Error("Order size is required to place uploaded artwork.");

    if (["image/png", "image/jpeg", "image/svg+xml"].includes(asset.mime)) {
      const nat = imageSize(asset.bytes, asset.mime);
      if (!nat || !nat.w || !nat.h) throw new Error("Uploaded image dimensions could not be read.");
      doc = uploadDoc(src, nat, job.size, job.spec); // → PRINT.pdf + PRINT.png + CUTLINE.svg below
    } else if (asset.mime === "application/pdf") {
      // PDF / PDF-compatible .ai: placed as vector in the PDF, with bleed, trim box and crop marks.
      const pdf = await newPdf(`${base}_PRINT`);
      const { includesBleed } = await addUploadedPdfPage(pdf, {
        source: asset.bytes,
        widthMm: job.size.widthMm,
        heightMm: job.size.heightMm,
        bleedMm: job.spec.bleedMm,
        mirror: Boolean(job.spec.mirror),
        info: info(),
      });
      const pdfBytes = await pdf.save();
      outputs.push({ kind: "print_pdf", fileName: `${base}_PRINT.pdf`, bytes: pdfBytes, contentType: "application/pdf", upload: true, meta: { source: "upload", vector: true, includesBleed } });
      // PRD §07: a high-resolution PNG alongside the PDF. Rasterise the print PDF
      // itself (same placement, bleed and mirroring) at the product DPI, cropping
      // off the crop-mark slug so the PNG covers exactly the bleed area.
      const dpi = pngDpi(job.size.widthMm + 2 * job.spec.bleedMm, job.size.heightMm + 2 * job.spec.bleedMm, job.spec.dpi);
      const png = await rasterizePdfPage(pdfBytes, { dpi, cropMm: SLUG });
      outputs.push({
        kind: "print_png",
        fileName: `${base}_PRINT.png`,
        bytes: withPngDpi(png.png, dpi),
        contentType: "image/png",
        upload: true,
        meta: { dpi, widthPx: png.widthPx, heightPx: png.heightPx, source: "upload" },
      });
      if (job.spec.cutLine || job.spec.holes?.length) {
        const cutDoc = blankDoc(job.size.widthMm, job.size.heightMm, job.size.shape, job.spec);
        outputs.push({ kind: "cutline_svg", fileName: `${base}_CUTLINE.svg`, bytes: new TextEncoder().encode(cutlineSvg(cutDoc, job.spec, Boolean(job.spec.mirror))), contentType: "image/svg+xml", upload: true });
      }
    }
    // Legacy PostScript .ai is refused at upload (createUploadQuoteAction), so every
    // accepted upload reaches here as PDF, SVG, PNG or JPG. Older orders: SOURCE only.
  }

  if (doc) {
    const spec = job.spec;
    const fonts = fontsOverride ?? (await loadServerFonts(fontsUsed(doc)));
    const assets: Map<string, LoadedAsset> = await loadDocAssets(doc);
    const resolve = (s: string) => assets.get(s)?.dataUri;
    const cutLayer = Boolean(spec.cutLine || spec.holes?.length);
    const mirror = Boolean(spec.mirror);
    const rows = job.vars?.rows?.length ? job.vars.rows : null;

    if (!rows) {
      const scene = buildScene(doc, spec, fonts, null);
      const pdf = await newPdf(`${base}_PRINT`);
      const images = await embedAssets(pdf, assets, doc);
      await addScenePage(pdf, { doc, spec, scene, images, mirror, marks: true, cutLayer, info: info() });
      outputs.push({ kind: "print_pdf", fileName: `${base}_PRINT.pdf`, bytes: await pdf.save(), contentType: "application/pdf", upload: true });
      const png = renderPng(scene, spec, resolve, mirror);
      outputs.push({
        kind: "print_png",
        fileName: `${base}_PRINT.png`,
        bytes: png.png,
        contentType: "image/png",
        upload: true,
        meta: { dpi: png.dpi, widthPx: png.widthPx, heightPx: png.heightPx },
      });
    } else {
      const merged = await newPdf(`${base}_MERGED`);
      const mergedImages = await embedAssets(merged, assets, doc);
      const zip = new JSZip();
      const manifest: string[] = [["row", "file", ...(job.vars?.headers ?? []), "copies", "fitted"].map(csvEscape).join(",")];
      const uploadRows = rows.length <= MAX_ROW_UPLOADS;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const scene = buildScene(doc, spec, fonts, row);
        await addScenePage(merged, { doc, spec, scene, images: mergedImages, mirror, marks: true, cutLayer, info: info(i) });
        const one = await newPdf(`${base}_ROW-${pad(i + 1)}`);
        const oneImages = await embedAssets(one, assets, doc);
        await addScenePage(one, { doc, spec, scene, images: oneImages, mirror, marks: true, cutLayer, info: info(i) });
        const name = `${base}_ROW-${pad(i + 1)}.pdf`;
        const bytes = await one.save();
        zip.file(name, bytes);
        outputs.push({ kind: "row_pdf", fileName: name, bytes, contentType: "application/pdf", rowIndex: i, upload: uploadRows, meta: { row } });
        if (rows.length <= MAX_ROW_PNGS) {
          const png = renderPng(scene, spec, resolve, mirror);
          const pngName = `${base}_ROW-${pad(i + 1)}.png`;
          zip.file(pngName, png.png);
          outputs.push({ kind: "row_png", fileName: pngName, bytes: png.png, contentType: "image/png", rowIndex: i, upload: uploadRows, meta: { dpi: png.dpi } });
        }
        const fitted = Object.values(scene.fits).some((f) => f.adjusted) ? "yes" : "no";
        manifest.push([i + 1, name, ...(job.vars?.headers ?? []).map((h) => row[h]), job.copiesPerRow, fitted].map(csvEscape).join(","));
      }
      const mergedBytes = await merged.save();
      zip.file(`${base}_MERGED.pdf`, mergedBytes);
      zip.file(`${base}_MANIFEST.csv`, manifest.join("\n"));
      outputs.push({ kind: "merged_pdf", fileName: `${base}_MERGED.pdf`, bytes: mergedBytes, contentType: "application/pdf", upload: true, meta: { pages: rows.length } });
      outputs.push({ kind: "manifest_csv", fileName: `${base}_MANIFEST.csv`, bytes: new TextEncoder().encode(manifest.join("\n")), contentType: "text/csv", upload: true });
      if (cutLayer) zip.file(`${base}_CUTLINE.svg`, cutlineSvg(doc, spec, mirror));
      const zipBytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
      outputs.push({ kind: "bundle_zip", fileName: `${base}_BUNDLE.zip`, bytes: zipBytes, contentType: "application/zip", upload: true, meta: { rows: rows.length } });
    }
    if (cutLayer) {
      outputs.push({
        kind: "cutline_svg",
        fileName: `${base}_CUTLINE.svg`,
        bytes: new TextEncoder().encode(cutlineSvg(doc, spec, mirror)),
        contentType: "image/svg+xml",
        upload: true,
      });
    }
  }
  return outputs;
}

const pad = (n: number) => String(n).padStart(4, "0");

/**
 * Generate and store all production files for an order, from approved proofs.
 * Idempotent: previous outputs for the order are replaced.
 */
export async function generatePrintFiles(orderId: string): Promise<{ count: number }> {
  const db = adminClient();
  const { data: order, error } = await db.from("orders").select("id, order_number").eq("id", orderId).single();
  if (error || !order) throw new Error("Order not found");
  const { data: items } = await db.from("order_items").select("*").eq("order_id", orderId);

  // clear previous run — and drop the "ready" flag first, so a render that fails
  // part-way never leaves the job showing "files unlocked" with no files behind it
  await db.from("orders").update({ files_ready: false }).eq("id", orderId);
  const { data: existing } = await db.from("print_files").select("storage_path").eq("order_id", orderId);
  if (existing?.length) {
    await db.storage.from(PRINT_BUCKET).remove(existing.map((e: { storage_path: string }) => e.storage_path));
    await db.from("print_files").delete().eq("order_id", orderId);
  }

  let count = 0;
  for (const item of items ?? []) {
    const { data: proof } = await db
      .from("proofs")
      .select("*")
      .eq("order_item_id", item.id)
      .eq("status", "approved")
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!proof) throw new Error("Approval gate: no approved proof for this order line.");

    const snap = item.product_snapshot as { slug: string; name: string; material: string; print_spec: PrintSpec };
    const outputs = await buildOutputs({
      orderNumber: order.order_number,
      productSlug: snap.slug,
      productName: snap.name,
      materialName: snap.material,
      quantity: item.quantity,
      copiesPerRow: Number(item.config?.copiesPerRow ?? 1),
      spec: snap.print_spec,
      doc: proof.document as DesignDoc | null,
      vars: proof.variable_data as VariableData | null,
      uploadPath: proof.upload_path,
      size: { widthMm: Number(item.config?.widthMm), heightMm: Number(item.config?.heightMm), shape: item.config?.shape ?? "rect" },
      proofVersion: proof.version,
      date: new Date(proof.decided_at ?? Date.now()),
    });

    // upload in parallel batches — order folders can hold dozens of files
    const toUpload = outputs.filter((o) => o.upload);
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < toUpload.length; i += 8) {
      const batch = toUpload.slice(i, i + 8);
      const done = await Promise.all(
        batch.map(async (out) => {
          const path = `${order.order_number}/${out.fileName}`;
          const { error: upErr } = await db.storage.from(PRINT_BUCKET).upload(path, out.bytes, { contentType: out.contentType, upsert: true });
          if (upErr) throw new Error(`Upload failed for ${out.fileName}: ${upErr.message}`);
          return {
            order_id: orderId,
            order_item_id: item.id,
            proof_id: proof.id,
            kind: out.kind,
            file_name: out.fileName,
            storage_path: path,
            row_index: out.rowIndex ?? null,
            bytes: out.bytes.byteLength,
            meta: out.meta ?? {},
          };
        }),
      );
      rows.push(...done);
    }
    if (rows.length) await db.from("print_files").insert(rows);
    count += rows.length;
  }
  await db.from("orders").update({ files_ready: true }).eq("id", orderId);
  return { count };
}
