/**
 * Text layout + per-placeholder fitting.
 *
 * Text is converted to vector outlines with opentype.js, so the browser preview,
 * the PNG and the PDF all draw identical glyph shapes (and printers receive
 * outlined text — no missing-font surprises on the production floor).
 *
 * Fitting order (PRD §04/§07):
 *   1. shrink font size from maxSize towards minSize until the text fits the box
 *   2. tighten horizontal tracking towards minTracking
 *   3. condense horizontally towards minScaleX
 *   4. still too big: keep shrinking below minSize until the whole text fits
 *      (only a box too small for 1pt text is flagged as overflow)
 */
import type { Font, Glyph } from "opentype.js";
import { PT_TO_MM, type Cmd } from "./geometry";
import type { TextElement } from "./types";

export interface FitResult {
  fontSizePt: number;
  tracking: number;
  scaleX: number;
  overflow: boolean;
  /** true when the engine had to change anything from the nominal settings */
  adjusted: boolean;
  lines: string[];
}

interface Measured {
  width: number;
  height: number;
}

export function applyVariables(text: string, row?: Record<string, string> | null): string {
  if (!row) return text;
  return text.replace(/\{\{\s*([\w .-]+?)\s*\}\}/g, (m, key: string) => {
    const hit = Object.keys(row).find((k) => k.trim().toLowerCase() === key.trim().toLowerCase());
    return hit !== undefined ? String(row[hit] ?? "") : m;
  });
}

export function extractPlaceholders(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\{\{\s*([\w .-]+?)\s*\}\}/g)) out.add(m[1].trim());
  return [...out];
}

// Per-character mapping (no GSUB shaping): deterministic and robust across fonts.
function glyphsFor(font: Font, line: string): Glyph[] {
  return Array.from(line).map((ch) => font.charToGlyph(ch));
}

function lineAdvance(font: Font, glyphs: Glyph[], sizeMm: number, trackingEm: number): number {
  const s = sizeMm / font.unitsPerEm;
  let w = 0;
  for (let i = 0; i < glyphs.length; i++) {
    w += (glyphs[i].advanceWidth ?? 0) * s;
    if (i < glyphs.length - 1) {
      w += font.getKerningValue(glyphs[i], glyphs[i + 1]) * s;
      w += (trackingEm / 1000) * sizeMm;
    }
  }
  return w;
}

function blockHeight(font: Font, lines: number, sizeMm: number, lineHeight: number) {
  const s = sizeMm / font.unitsPerEm;
  const capBlock = (font.ascender - font.descender) * s;
  return capBlock + Math.max(0, lines - 1) * sizeMm * lineHeight;
}

function measure(font: Font, lines: string[], sizePt: number, tracking: number, lineHeight: number, scaleX: number): Measured {
  const sizeMm = sizePt * PT_TO_MM;
  let width = 0;
  for (const l of lines) width = Math.max(width, lineAdvance(font, glyphsFor(font, l), sizeMm, tracking) * scaleX);
  return { width, height: blockHeight(font, lines.length, sizeMm, lineHeight) };
}

/** Absolute floor for the last-resort shrink (step 4). */
export const FIT_FLOOR_PT = 1;

export function fitText(el: TextElement, font: Font, content: string): FitResult {
  const lines = content.split(/\r?\n/);
  const fits = (sizePt: number, tracking: number, sx: number) => {
    const m = measure(font, lines, sizePt, tracking, el.lineHeight, sx);
    return m.width <= el.w + 1e-6 && m.height <= el.h + 1e-6;
  };

  // Fixed size is honoured whenever it fits. Text must always end up fully
  // inside its box, so fixed-size text that would overflow is shrunk too.
  let fit = el.fit;
  if (fit.mode === "none") {
    if (fits(el.fontSize, el.tracking, 1)) {
      return { fontSizePt: el.fontSize, tracking: el.tracking, scaleX: 1, overflow: false, adjusted: false, lines };
    }
    // only the size changes; the designer's tracking and proportions are kept
    fit = { ...fit, minSize: el.fontSize, maxSize: el.fontSize, minTracking: el.tracking, minScaleX: 1 };
  }

  const maxSize = Math.max(fit.minSize, fit.maxSize);
  const minSize = Math.max(FIT_FLOOR_PT, Math.min(fit.minSize, maxSize));

  if (fits(maxSize, el.tracking, 1)) {
    return { fontSizePt: maxSize, tracking: el.tracking, scaleX: 1, overflow: false, adjusted: false, lines };
  }

  // 1. binary search the largest size that fits (0.1pt precision)
  if (fits(minSize, el.tracking, 1)) {
    let lo = minSize;
    let hi = maxSize;
    while (hi - lo > 0.1) {
      const mid = (lo + hi) / 2;
      if (fits(mid, el.tracking, 1)) lo = mid;
      else hi = mid;
    }
    return { fontSizePt: Math.floor(lo * 10) / 10, tracking: el.tracking, scaleX: 1, overflow: false, adjusted: true, lines };
  }

  // 2. at minimum size, tighten tracking
  const minTracking = Math.min(el.tracking, fit.minTracking);
  for (let t = el.tracking; t >= minTracking; t -= 5) {
    if (fits(minSize, t, 1)) {
      return { fontSizePt: minSize, tracking: t, scaleX: 1, overflow: false, adjusted: true, lines };
    }
  }

  // 3. condense horizontally
  const m = measure(font, lines, minSize, minTracking, el.lineHeight, 1);
  const needed = el.w / Math.max(m.width, 0.0001);
  const scaleX = Math.max(fit.minScaleX || 1, Math.min(1, needed));
  if (fits(minSize, minTracking, scaleX)) {
    return { fontSizePt: minSize, tracking: minTracking, scaleX, overflow: false, adjusted: true, lines };
  }

  // 4. last resort: keep shrinking below the minimum size until the whole text
  //    fits its box — text is never cut off or left hanging outside it.
  if (fits(FIT_FLOOR_PT, minTracking, scaleX)) {
    let lo = FIT_FLOOR_PT;
    let hi = minSize;
    while (hi - lo > 0.1) {
      const mid = (lo + hi) / 2;
      if (fits(mid, minTracking, scaleX)) lo = mid;
      else hi = mid;
    }
    return { fontSizePt: Math.floor(lo * 10) / 10, tracking: minTracking, scaleX, overflow: false, adjusted: true, lines };
  }

  // Box is too small for the text even at the floor size (degenerate box).
  return { fontSizePt: FIT_FLOOR_PT, tracking: minTracking, scaleX, overflow: true, adjusted: true, lines };
}

/** Lay out text as outline path commands in element-local coordinates (mm). */
export function textToCmds(el: TextElement, font: Font, fit: FitResult): Cmd[] {
  const sizeMm = fit.fontSizePt * PT_TO_MM;
  const s = sizeMm / font.unitsPerEm;
  const totalH = blockHeight(font, fit.lines.length, sizeMm, el.lineHeight);
  let top = 0;
  if (el.vAlign === "middle") top = (el.h - totalH) / 2;
  else if (el.vAlign === "bottom") top = el.h - totalH;

  const cmds: Cmd[] = [];
  fit.lines.forEach((line, i) => {
    const glyphs = glyphsFor(font, line);
    const lineW = lineAdvance(font, glyphs, sizeMm, fit.tracking) * fit.scaleX;
    let x0 = 0;
    if (el.align === "center") x0 = (el.w - lineW) / 2;
    else if (el.align === "right") x0 = el.w - lineW;
    const baseline = top + font.ascender * s + i * sizeMm * el.lineHeight;

    let pen = 0; // un-scaled pen position
    glyphs.forEach((g, gi) => {
      const p = g.getPath(0, 0, sizeMm);
      const ox = pen;
      const mapX = (x: number) => x0 + (ox + x) * fit.scaleX;
      const mapY = (y: number) => baseline + y;
      for (const c of p.commands) {
        if (c.type === "M") cmds.push(["M", mapX(c.x), mapY(c.y)]);
        else if (c.type === "L") cmds.push(["L", mapX(c.x), mapY(c.y)]);
        else if (c.type === "Q") cmds.push(["Q", mapX(c.x1), mapY(c.y1), mapX(c.x), mapY(c.y)]);
        else if (c.type === "C") cmds.push(["C", mapX(c.x1), mapY(c.y1), mapX(c.x2), mapY(c.y2), mapX(c.x), mapY(c.y)]);
        else if (c.type === "Z") cmds.push(["Z"]);
      }
      pen += (g.advanceWidth ?? 0) * s;
      if (gi < glyphs.length - 1) {
        pen += font.getKerningValue(g, glyphs[gi + 1]) * s;
        pen += (fit.tracking / 1000) * sizeMm;
      }
    });
  });
  return cmds;
}
