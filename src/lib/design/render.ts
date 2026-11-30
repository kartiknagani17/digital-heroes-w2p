/**
 * The single renderer.
 *
 * `buildScene()` converts a DesignDoc (+ optional CSV row) into a flat list of
 * draw operations in document millimetres. Three back-ends consume it:
 *   - sceneToSvg()          -> designer canvas, proof previews, gallery, PNG (via resvg)
 *   - src/lib/print/pdf.ts  -> vector print-ready PDF
 * Because every output starts from the same scene, the proof the customer
 * approves is geometrically identical to the production file.
 */
import type { Font } from "opentype.js";
import {
  cmdsToSvgPath,
  docShapeCmds,
  elementMatrix,
  ellipseCmds,
  rectCmds,
  resolveHoles,
  transformCmds,
  type Cmd,
  type Matrix,
} from "./geometry";
import { applyVariables, fitText, textToCmds, type FitResult } from "./text";
import type { DesignDoc, FontKey, ImageElement, PrintSpec } from "./types";

export interface FontSource {
  get(key: FontKey): Font | undefined;
}

export type SceneOp =
  | {
      kind: "path";
      id: string;
      cmds: Cmd[];
      fill: string | null;
      stroke: string | null;
      strokeWidth: number;
      /** optional clip region in document mm (text that overflows its box) */
      clip?: Cmd[];
    }
  | {
      kind: "image";
      id: string;
      src: string;
      /** element-local -> document matrix */
      matrix: Matrix;
      w: number;
      h: number;
      fit: ImageElement["fit"];
      naturalWidth: number;
      naturalHeight: number;
    };

export interface Scene {
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  background: string | null;
  /** clip path (bleed-grown product shape) */
  clip: Cmd[];
  ops: SceneOp[];
  fits: Record<string, FitResult>;
  missingFonts: FontKey[];
}

export function buildScene(
  doc: DesignDoc,
  spec: Pick<PrintSpec, "bleedMm">,
  fonts: FontSource,
  row?: Record<string, string> | null,
): Scene {
  const ops: SceneOp[] = [];
  const fits: Record<string, FitResult> = {};
  const missing = new Set<FontKey>();

  for (const el of doc.elements) {
    const m = elementMatrix(el);
    if (el.type === "text") {
      const font = fonts.get(el.font);
      if (!font) {
        missing.add(el.font);
        continue;
      }
      const content = applyVariables(el.text, row);
      const fit = fitText(el, font, content);
      fits[el.id] = fit;
      ops.push({
        kind: "path",
        id: el.id,
        cmds: transformCmds(textToCmds(el, font, fit), m),
        fill: el.color,
        stroke: null,
        strokeWidth: 0,
        // Text that cannot fit is a blocking preflight error, but it must never
        // spill across the rest of the artwork (or off the product) in the
        // canvas, proof or PDF — keep it inside its own box.
        ...(fit.overflow ? { clip: transformCmds(rectCmds(0, 0, el.w, el.h, 0), m) } : {}),
      });
    } else if (el.type === "shape") {
      let local: Cmd[];
      if (el.shape === "ellipse") local = ellipseCmds(el.w / 2, el.h / 2, el.w / 2, el.h / 2);
      else if (el.shape === "line") {
        const t = Math.max(0.1, el.strokeWidth || 0.5);
        local = rectCmds(0, el.h / 2 - t / 2, el.w, t, 0);
      } else local = rectCmds(0, 0, el.w, el.h, el.radius || 0);
      const isLine = el.shape === "line";
      ops.push({
        kind: "path",
        id: el.id,
        cmds: transformCmds(local, m),
        fill: isLine ? (el.stroke !== "none" ? el.stroke : el.fill) : el.fill === "none" ? null : el.fill,
        stroke: isLine || el.stroke === "none" || !el.strokeWidth ? null : el.stroke,
        strokeWidth: isLine ? 0 : el.strokeWidth,
      });
    } else if (el.type === "image") {
      ops.push({
        kind: "image",
        id: el.id,
        src: el.src,
        matrix: m,
        w: el.w,
        h: el.h,
        fit: el.fit,
        naturalWidth: el.naturalWidth,
        naturalHeight: el.naturalHeight,
      });
    }
  }

  return {
    widthMm: doc.widthMm,
    heightMm: doc.heightMm,
    bleedMm: spec.bleedMm,
    background: doc.background && doc.background !== "transparent" ? doc.background : null,
    clip: docShapeCmds(doc, spec.bleedMm),
    ops,
    fits,
    missingFonts: [...missing],
  };
}

/** Placement of an image inside its box for contain/cover, element-local mm. */
export function imagePlacement(op: Extract<SceneOp, { kind: "image" }>) {
  const ar = op.naturalWidth > 0 && op.naturalHeight > 0 ? op.naturalWidth / op.naturalHeight : op.w / op.h;
  const boxAr = op.w / op.h;
  let w = op.w;
  let h = op.h;
  if ((op.fit === "contain" && ar > boxAr) || (op.fit === "cover" && ar < boxAr)) h = op.w / ar;
  else w = op.h * ar;
  return { x: (op.w - w) / 2, y: (op.h - h) / 2, w, h };
}

export interface SvgOptions {
  /** resolve `storage:` image references to fetchable URLs / data URIs */
  resolveImage?: (src: string) => string | undefined;
  /** include bleed area in the viewBox (print) or crop to trim (preview) */
  showBleed?: boolean;
  /** mirror horizontally (rubber stamps) */
  mirror?: boolean;
  /** draw cut line / holes / safe guides on top (proof) */
  guides?: { doc: DesignDoc; spec: PrintSpec; safe?: boolean; cut?: boolean } | null;
  /** pixel size hints */
  widthPx?: number;
  heightPx?: number;
  idPrefix?: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const f3 = (n: number) => Math.round(n * 1000) / 1000;

export function sceneToSvg(scene: Scene, opts: SvgOptions = {}): string {
  const b = opts.showBleed === false ? 0 : scene.bleedMm;
  const vx = -b;
  const vy = -b;
  const vw = scene.widthMm + 2 * b;
  const vh = scene.heightMm + 2 * b;
  const pid = opts.idPrefix ?? "s";
  const sizeAttrs = opts.widthPx ? ` width="${opts.widthPx}" height="${opts.heightPx ?? Math.round((opts.widthPx * vh) / vw)}"` : "";
  let body = "";
  if (scene.background) body += `<path d="${cmdsToSvgPath(scene.clip)}" fill="${esc(scene.background)}"/>`;
  for (const op of scene.ops) {
    if (op.kind === "path") {
      const fill = op.fill ? esc(op.fill) : "none";
      const stroke = op.stroke ? ` stroke="${esc(op.stroke)}" stroke-width="${f3(op.strokeWidth)}"` : "";
      const path = `<path d="${cmdsToSvgPath(op.cmds)}" fill="${fill}"${stroke}/>`;
      if (op.clip) {
        const clipId = `${pid}-tc-${op.id}`;
        body += `<clipPath id="${clipId}"><path d="${cmdsToSvgPath(op.clip)}"/></clipPath><g clip-path="url(#${clipId})">${path}</g>`;
      } else body += path;
    } else {
      const href = opts.resolveImage ? opts.resolveImage(op.src) : op.src;
      if (!href) continue;
      const p = imagePlacement(op);
      const [a, bb, c, d, e, f] = op.matrix.map(f3);
      const clipId = `${pid}-ic-${op.id}`;
      body +=
        `<clipPath id="${clipId}"><rect x="0" y="0" width="${f3(op.w)}" height="${f3(op.h)}"/></clipPath>` +
        `<g transform="matrix(${a} ${bb} ${c} ${d} ${e} ${f})"><g clip-path="url(#${clipId})">` +
        `<image href="${esc(href)}" x="${f3(p.x)}" y="${f3(p.y)}" width="${f3(p.w)}" height="${f3(p.h)}" preserveAspectRatio="none"/></g></g>`;
    }
  }
  const mirror = opts.mirror ? ` transform="translate(${f3(scene.widthMm)} 0) scale(-1 1)"` : "";
  let guides = "";
  if (opts.guides) guides = guidesSvg(opts.guides.doc, opts.guides.spec, opts.guides.safe ?? true, opts.guides.cut ?? true);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${f3(vx)} ${f3(vy)} ${f3(vw)} ${f3(vh)}"${sizeAttrs}>` +
    `<defs><clipPath id="${pid}-clip"><path d="${cmdsToSvgPath(scene.clip)}"/></clipPath></defs>` +
    `<g clip-path="url(#${pid}-clip)"><g${mirror}>${body}</g></g>${guides}</svg>`
  );
}

/** Cut line, safe area and holes as SVG markup (proofs & designer). */
export function guidesSvg(doc: DesignDoc, spec: PrintSpec, safe = true, cut = true): string {
  let out = "";
  if (cut) out += `<path d="${cmdsToSvgPath(docShapeCmds(doc, 0))}" fill="none" stroke="#ff2bd6" stroke-width="0.35" />`;
  if (safe)
    out += `<path d="${cmdsToSvgPath(docShapeCmds(doc, -spec.safeMm))}" fill="none" stroke="#00a3ff" stroke-width="0.25" stroke-dasharray="1.2 1" />`;
  for (const h of resolveHoles(spec.holes, doc.widthMm, doc.heightMm)) {
    out += `<circle cx="${f3(h.cx)}" cy="${f3(h.cy)}" r="${f3(h.r)}" fill="#e9e6df" stroke="#888" stroke-width="0.25"/>`;
  }
  return out;
}

/** Collect font keys needed by a document. */
export function fontsUsed(doc: DesignDoc): FontKey[] {
  return [...new Set(doc.elements.filter((e) => e.type === "text").map((e) => (e as { font: FontKey }).font))];
}
