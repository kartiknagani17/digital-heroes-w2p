/**
 * Preflight: production checks run live in the designer and again on the
 * server before a proof can be issued. Errors block; warnings inform.
 */
import { allowedRect, constrainElement, elementCorners, isInside, resolveHoles, rotatedBBox, rectsOverlap } from "./geometry";
import type { Scene } from "./render";
import { extractPlaceholders } from "./text";
import type { DesignDoc, PreflightIssue, PrintSpec, VariableData } from "./types";

export function preflight(doc: DesignDoc, spec: PrintSpec, scene: Scene | null, vars?: VariableData | null): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  if (doc.elements.length === 0 && (!doc.background || doc.background === "transparent" || doc.background === "#ffffff")) {
    issues.push({ level: "error", code: "empty", message: "The design is empty — add text, a logo or a shape." });
  }

  for (const el of doc.elements) {
    const label = el.name || (el.type === "text" ? `“${el.text.slice(0, 18)}”` : el.type);
    if (!isInside(el, allowedRect(el, doc, spec))) {
      issues.push({ level: "error", code: "outside", elementId: el.id, message: `${label} is outside the printable area.` });
    }
    if (el.type === "text") {
      if (!el.text.trim()) issues.push({ level: "warning", code: "empty-text", elementId: el.id, message: "An empty text box will not print." });
      const fit = scene?.fits[el.id];
      if (fit?.overflow) {
        issues.push({
          level: "error",
          code: "overflow",
          elementId: el.id,
          message: `${label} does not fit even at ${fit.fontSizePt}pt — enlarge the box or shorten the text.`,
        });
      } else if (fit?.adjusted) {
        issues.push({
          level: "info",
          code: "fitted",
          elementId: el.id,
          message: `${label} auto-fitted to ${fit.fontSizePt}pt${fit.scaleX < 1 ? `, condensed ${Math.round(fit.scaleX * 100)}%` : ""}.`,
        });
      }
      if (fit && fit.fontSizePt < 5) {
        issues.push({ level: "warning", code: "tiny", elementId: el.id, message: `${label} prints below 5pt and may be hard to read.` });
      }
      for (const ph of extractPlaceholders(el.text)) {
        if (!vars) {
          issues.push({ level: "warning", code: "placeholder", elementId: el.id, message: `Placeholder {{${ph}}} needs a CSV upload to be filled.` });
        } else if (!vars.headers.some((h) => h.trim().toLowerCase() === ph.toLowerCase())) {
          issues.push({ level: "error", code: "missing-column", elementId: el.id, message: `CSV has no “${ph}” column for {{${ph}}}.` });
        }
      }
      if (spec.colourMode === "mono" && spec.inks?.length && !spec.inks.some((i) => i.hex.toLowerCase() === el.color.toLowerCase())) {
        issues.push({ level: "warning", code: "ink", elementId: el.id, message: `${label} will be produced in ${spec.inks[0].name}.` });
      }
    }
    if (el.type === "image") {
      const dpi = el.naturalWidth > 0 ? el.naturalWidth / (el.w / 25.4) : 0;
      if (dpi > 0 && dpi < 150) {
        issues.push({ level: "warning", code: "low-res", elementId: el.id, message: `Image prints at ~${Math.round(dpi)} dpi — 300 dpi recommended.` });
      }
      if (spec.colourMode === "mono") {
        issues.push({ level: "info", code: "mono-image", elementId: el.id, message: "Images are reproduced in a single ink / engraving tone." });
      }
    }
    // Holes (cable-tie / fixing points) are no-print zones.
    for (const h of resolveHoles(spec.holes, doc.widthMm, doc.heightMm)) {
      if (el.bleed) continue;
      if (rectsOverlap(rotatedBBox(el), { x: h.cx - h.r, y: h.cy - h.r, w: h.r * 2, h: h.r * 2 })) {
        issues.push({ level: "warning", code: "hole", elementId: el.id, message: `${label} overlaps a fixing hole.` });
        break;
      }
    }
    // Round products: corners outside the safe ellipse may be cut.
    if ((doc.shape === "circle" || doc.shape === "oval") && !el.bleed) {
      const rx = doc.widthMm / 2 - spec.safeMm;
      const ry = doc.heightMm / 2 - spec.safeMm;
      const out = elementCorners(el).some(([x, y]) => ((x - doc.widthMm / 2) / rx) ** 2 + ((y - doc.heightMm / 2) / ry) ** 2 > 1.02);
      if (out && el.type !== "shape") {
        issues.push({ level: "warning", code: "round-edge", elementId: el.id, message: `${label} reaches the curved edge — check the cut line.` });
      }
    }
  }

  if (vars) {
    if (vars.rows.length === 0) issues.push({ level: "error", code: "csv-empty", message: "The CSV has no data rows." });
    if (scene === null) {
      /* row-level overflow is checked by the engine per row */
    }
  }
  return issues;
}

/** Server-side enforcement: snap every element back inside its allowed region. */
export function enforcePrintArea(doc: DesignDoc, spec: PrintSpec): DesignDoc {
  return { ...doc, elements: doc.elements.map((el) => constrainElement(el, allowedRect(el, doc, spec))) };
}

export const hasBlockingIssues = (issues: PreflightIssue[]) => issues.some((i) => i.level === "error");
