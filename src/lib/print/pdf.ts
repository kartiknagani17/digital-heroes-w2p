import "server-only";
/**
 * Vector PDF back-end for the shared scene.
 *
 * Page layout (all production PDFs):
 *   ┌ slug (10 mm) with crop marks + job info ┐
 *   │  ┌ bleed box ───────────────────────┐   │
 *   │  │  ┌ trim box (finished size) ┐    │   │
 *   - TrimBox / BleedBox are written so RIPs and imposition software pick them up.
 *   - Text is already outlined by the scene → no font embedding issues.
 *   - Colours are written as CMYK (pure black → K-only) for print.
 *   - Stamps are mirrored; cut contours / holes go on a magenta hairline layer.
 */
import {
  PDFDocument,
  StandardFonts,
  type PDFFont,
  appendBezierCurve,
  appendQuadraticCurve,
  clip,
  closePath,
  cmyk,
  concatTransformationMatrix,
  drawObject,
  endPath,
  fill,
  fillAndStroke,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  setFillingCmykColor,
  setLineWidth,
  setStrokingCmykColor,
  stroke,
  type PDFImage,
  type PDFOperator,
  type PDFPage,
} from "pdf-lib";
import { docShapeCmds, ellipseCmds, multiply, resolveHoles, scale, translate, type Cmd, type Matrix } from "../design/geometry";
import { imagePlacement, type Scene } from "../design/render";
import type { DesignDoc, PrintSpec } from "../design/types";

const K = 72 / 25.4; // mm -> pt
export const SLUG = 10; // mm

export function hexToCmyk(hex: string): [number, number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const k = 1 - Math.max(r, g, b);
  if (k >= 0.92) return [0, 0, 0, 1]; // near-black → pure K, avoids muddy rich-black text
  const d = 1 - k;
  return [(1 - r - k) / d, (1 - g - k) / d, (1 - b - k) / d, k];
}

function pathOps(cmds: Cmd[]): PDFOperator[] {
  const ops: PDFOperator[] = [];
  for (const c of cmds) {
    if (c[0] === "M") ops.push(moveTo(c[1], c[2]));
    else if (c[0] === "L") ops.push(lineTo(c[1], c[2]));
    else if (c[0] === "C") ops.push(appendBezierCurve(c[1], c[2], c[3], c[4], c[5], c[6]));
    else if (c[0] === "Q") ops.push(appendQuadraticCurve(c[1], c[2], c[3], c[4]));
    else ops.push(closePath());
  }
  return ops;
}

const cm = (m: Matrix) => concatTransformationMatrix(m[0], m[1], m[2], m[3], m[4], m[5]);

export interface PdfPageOptions {
  doc: DesignDoc;
  spec: PrintSpec;
  scene: Scene;
  images: Map<string, PDFImage>;
  mirror?: boolean;
  marks?: boolean;
  cutLayer?: boolean;
  info?: string;
}

export async function addScenePage(pdf: PDFDocument, o: PdfPageOptions): Promise<PDFPage> {
  const b = o.scene.bleedMm;
  const slug = o.marks ? SLUG : 0;
  const W = o.scene.widthMm;
  const H = o.scene.heightMm;
  const pageW = (W + 2 * b + 2 * slug) * K;
  const pageH = (H + 2 * b + 2 * slug) * K;
  const page = pdf.addPage([pageW, pageH]);
  page.setBleedBox(slug * K, slug * K, (W + 2 * b) * K, (H + 2 * b) * K);
  page.setTrimBox((slug + b) * K, (slug + b) * K, W * K, H * K);

  // Base CTM: millimetre units, origin at trim top-left, y pointing down.
  const base: Matrix = [K, 0, 0, -K, (slug + b) * K, pageH - (slug + b) * K];
  const ops: PDFOperator[] = [pushGraphicsState(), cm(base)];

  // Clip everything to the bleed-grown product shape.
  ops.push(...pathOps(o.scene.clip), clip(), endPath());
  if (o.mirror) ops.push(cm([-1, 0, 0, 1, W, 0]));

  if (o.scene.background) {
    ops.push(setFillingCmykColor(...hexToCmyk(o.scene.background)), ...pathOps(o.scene.clip), fill());
  }

  for (const op of o.scene.ops) {
    if (op.kind === "path") {
      if (!op.fill && !op.stroke) continue;
      if (op.clip) ops.push(pushGraphicsState(), ...pathOps(op.clip), clip(), endPath());
      if (op.fill) ops.push(setFillingCmykColor(...hexToCmyk(op.fill)));
      if (op.stroke) ops.push(setStrokingCmykColor(...hexToCmyk(op.stroke)), setLineWidth(op.strokeWidth));
      ops.push(...pathOps(op.cmds), op.fill && op.stroke ? fillAndStroke() : op.fill ? fill() : stroke());
      if (op.clip) ops.push(popGraphicsState());
    } else {
      const img = o.images.get(op.src);
      if (!img) continue;
      const p = imagePlacement(op);
      const name = page.node.newXObject("Image", img.ref);
      ops.push(
        pushGraphicsState(),
        cm(op.matrix),
        // clip to the element box (cover mode)
        moveTo(0, 0),
        lineTo(op.w, 0),
        lineTo(op.w, op.h),
        lineTo(0, op.h),
        closePath(),
        clip(),
        endPath(),
        cm(multiply(translate(p.x, p.y + p.h), scale(p.w, -p.h))),
        drawObject(name),
        popGraphicsState(),
      );
    }
  }
  ops.push(popGraphicsState());

  // Cut contour + drill holes on their own hairline layer (unclipped).
  if (o.cutLayer) {
    ops.push(pushGraphicsState(), cm(base));
    if (o.mirror) ops.push(cm([-1, 0, 0, 1, W, 0]));
    ops.push(setStrokingCmykColor(0, 1, 0, 0), setLineWidth(0.25 / K));
    if (o.spec.cutLine) ops.push(...pathOps(docShapeCmds(o.doc, 0)), stroke());
    for (const h of resolveHoles(o.spec.holes, W, H)) ops.push(...pathOps(ellipseCmds(h.cx, h.cy, h.r, h.r)), stroke());
    ops.push(popGraphicsState());
  }
  page.pushOperators(...ops);

  if (o.marks) drawMarks(page, pdf, { W, H, b, slug, pageH, info: o.info });
  return page;
}

function drawMarks(page: PDFPage, pdf: PDFDocument, g: { W: number; H: number; b: number; slug: number; pageH: number; info?: string }) {
  const reg = cmyk(1, 1, 1, 1); // registration colour
  const x0 = (g.slug + g.b) * K;
  const y0 = (g.slug + g.b) * K;
  const x1 = x0 + g.W * K;
  const y1 = y0 + g.H * K;
  const off = (g.b + 2) * K;
  const len = 5 * K;
  const t = 0.25;
  const line = (sx: number, sy: number, ex: number, ey: number) =>
    page.drawLine({ start: { x: sx, y: sy }, end: { x: ex, y: ey }, thickness: t, color: reg });
  for (const [x, dir] of [
    [x0, -1],
    [x1, 1],
  ] as const) {
    line(x, y0 - off, x, y0 - off - len);
    line(x, y1 + off, x, y1 + off + len);
    line(x + dir * off, y0, x + dir * (off + len), y0);
    line(x + dir * off, y1, x + dir * (off + len), y1);
  }
  if (g.info) {
    const info = Array.from(g.info).map((ch) => (ch.charCodeAt(0) <= 0xff ? ch : "?")).join("");
    let font = helv.get(pdf);
    if (!font) {
      font = pdf.embedStandardFont(StandardFonts.Helvetica);
      helv.set(pdf, font);
    }
    const avail = page.getWidth() - 4 * K;
    const size = Math.max(2.5, Math.min(6, (6 * avail) / font.widthOfTextAtSize(info, 6)));
    page.drawText(info, { x: 2 * K, y: 2.5 * K, size, color: cmyk(0, 0, 0, 1), font });
  }
}

const helv = new WeakMap<PDFDocument, PDFFont>();

/**
 * Place the first page of a customer-supplied PDF (or PDF-compatible .ai) on a
 * production page: same bleed / trim boxes and crop marks as designer output.
 * The artwork stays vector. If its aspect ratio matches the bleed size it is
 * treated as already including bleed; otherwise it is fitted (contain) to trim.
 */
export async function addUploadedPdfPage(
  pdf: PDFDocument,
  o: { source: Uint8Array; widthMm: number; heightMm: number; bleedMm: number; mirror?: boolean; info?: string },
): Promise<{ page: PDFPage; includesBleed: boolean }> {
  const [art] = await pdf.embedPdf(o.source, [0]);
  const b = o.bleedMm;
  const W = o.widthMm;
  const H = o.heightMm;
  const slug = SLUG;
  const pageW = (W + 2 * b + 2 * slug) * K;
  const pageH = (H + 2 * b + 2 * slug) * K;
  const page = pdf.addPage([pageW, pageH]);
  page.setBleedBox(slug * K, slug * K, (W + 2 * b) * K, (H + 2 * b) * K);
  page.setTrimBox((slug + b) * K, (slug + b) * K, W * K, H * K);

  const ar = art.width / art.height;
  const includesBleed = b > 0 && Math.abs(ar - (W + 2 * b) / (H + 2 * b)) < Math.abs(ar - W / H);
  const boxW = (includesBleed ? W + 2 * b : W) * K;
  const boxH = (includesBleed ? H + 2 * b : H) * K;
  const s = Math.min(boxW / art.width, boxH / art.height);
  const w = art.width * s;
  const h = art.height * s;
  const x = (pageW - w) / 2;
  const y = (pageH - h) / 2;
  const name = page.node.newXObject("EmbeddedPdfPage", art.ref);
  page.pushOperators(
    pushGraphicsState(),
    // clip to the bleed box so oversize artwork never spills into the slug
    moveTo(slug * K, slug * K),
    lineTo(pageW - slug * K, slug * K),
    lineTo(pageW - slug * K, pageH - slug * K),
    lineTo(slug * K, pageH - slug * K),
    closePath(),
    clip(),
    endPath(),
    // stamps / engraving: mirror about the page centre
    ...(o.mirror ? [cm([-1, 0, 0, 1, pageW, 0])] : []),
    cm([s, 0, 0, s, x, y]),
    drawObject(name),
    popGraphicsState(),
  );
  drawMarks(page, pdf, { W, H, b, slug, pageH, info: o.info });
  return { page, includesBleed };
}

export async function newPdf(title: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setProducer("Digital Heroes Print Engine");
  pdf.setCreator("Digital Heroes Web-to-Print");
  pdf.setCreationDate(new Date());
  return pdf;
}
