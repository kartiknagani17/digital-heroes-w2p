import "server-only";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";

/**
 * Server-side PDF rasteriser (pdf.js + @napi-rs/canvas, no system binaries, so
 * it runs on Vercel). Used to:
 *  - turn the print PDF of an uploaded PDF / PDF-compatible .ai into the
 *    high-resolution PRINT.png the PRD asks for alongside the PDF (§07), and
 *  - check uploaded PDFs at upload time (readable, not password-protected,
 *    not an Illustrator file saved without PDF content).
 */

// pdf.js needs its font / cMap / wasm data as files; they are traced into the
// serverless bundle via next.config.ts (outputFileTracingIncludes).
// pdf.js requires a literal trailing "/" (also on Windows, where fs accepts "/").
const PDFJS_DIR = path.join(process.cwd(), "node_modules", "pdfjs-dist").split(path.sep).join("/") + "/";

async function openPdf(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes), // pdf.js takes ownership of the buffer — hand it a copy
    standardFontDataUrl: PDFJS_DIR + "standard_fonts/",
    cMapUrl: PDFJS_DIR + "cmaps/",
    cMapPacked: true,
    wasmUrl: PDFJS_DIR + "wasm/",
    verbosity: 0,
  });
  try {
    return { doc: await task.promise, close: () => task.destroy() };
  } catch (e) {
    await task.destroy();
    throw e;
  }
}

/**
 * Render page 1 of a PDF at `dpi`, cropping `cropMm` off every side (the
 * crop-mark slug of our print PDFs), to a PNG with a transparent background.
 */
export async function rasterizePdfPage(bytes: Uint8Array, o: { dpi: number; cropMm?: number }) {
  const { doc, close } = await openPdf(bytes);
  try {
    const page = await doc.getPage(1);
    const scale = o.dpi / 72;
    const crop = ((o.cropMm ?? 0) / 25.4) * o.dpi;
    const full = page.getViewport({ scale });
    const viewport = page.getViewport({ scale, offsetX: -crop, offsetY: -crop });
    const width = Math.max(1, Math.round(full.width - 2 * crop));
    const height = Math.max(1, Math.round(full.height - 2 * crop));
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext("2d");
    await page.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      canvasContext: ctx as unknown as CanvasRenderingContext2D,
      viewport,
      background: "rgba(0,0,0,0)",
    }).promise;
    return { png: new Uint8Array(canvas.toBuffer("image/png")), widthPx: width, heightPx: height };
  } finally {
    await close();
  }
}

/**
 * Upload-time check for PDF artwork (and PDF-compatible .ai). Returns a
 * customer-facing error, or null when the file can be printed.
 */
export async function checkUploadedPdf(bytes: Uint8Array): Promise<string | null> {
  let opened;
  try {
    opened = await openPdf(bytes);
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException") return "That PDF is password-protected — please upload an unlocked file.";
    return "That PDF couldn't be read — it may be damaged. Please export it again and re-upload.";
  }
  const { doc, close } = opened;
  try {
    if (doc.numPages < 1) return "That PDF has no pages.";
    const page = await doc.getPage(1);
    const text = (await page.getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" ");
    // Illustrator files saved with "Create PDF Compatible File" switched off only
    // contain a placeholder page with this message instead of the artwork.
    if (/saved without PDF Content/i.test(text)) {
      return "That Illustrator file was saved without PDF content. In Illustrator, use Save As → tick “Create PDF Compatible File” (or export a PDF), then upload again.";
    }
    return null;
  } finally {
    await close();
  }
}
