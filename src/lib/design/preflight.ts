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
          message:
            el.fit.mode === "shrink"
              ? `${label} does not fit its box even at the ${fit.fontSizePt}pt minimum — shorten the text, enlarge the box or lower Min size.`
              : `${label} does not fit its box at ${fit.fontSizePt}pt — shorten the text, enlarge the box or turn on Shrink to fit.`,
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
    // Round products: the rectangular safe area does not describe a curved cut,
    // so check the ink itself (outlined glyphs / image box) against the safe
    // ellipse. Text and images past it would be trimmed — that is blocking.
    // Decorative shapes may run up to, but not across, the cut line.
    if ((doc.shape === "circle" || doc.shape === "oval") && !el.bleed) {
      const cx = doc.widthMm / 2;
      const cy = doc.heightMm / 2;
      const inset = el.type === "shape" ? 0 : spec.safeMm;
      const rx = Math.max(0.5, cx - inset);
      const ry = Math.max(0.5, cy - inset);
      const pts = inkPoints(el, scene);
      const outside = pts.some(([x, y]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1.0 + 1e-3);
      if (outside) {
        issues.push({
          level: "error",
          code: "round-edge",
          elementId: el.id,
          message: el.type === "shape" ? `${label} crosses the curved cut line — move it inward.` : `${label} crosses the curved safe zone and would be trimmed — move it inward or make it smaller.`,
        });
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

/**
 * Points on what an element actually inks, in document mm. Text and shapes use
 * their outlined paths from the scene, sampled along each curve; images use
 * their box corners.
 */
function inkPoints(el: DesignDoc["elements"][number], scene: Scene | null): [number, number][] {
  const op = scene?.ops.find((o) => o.id === el.id && o.kind === "path");
  if (op && op.kind === "path" && el.type !== "image") {
    const pts: [number, number][] = [];
    let px = 0;
    let py = 0;
    const T = [0.25, 0.5, 0.75, 1];
    for (const c of op.cmds) {
      if (c[0] === "M" || c[0] === "L") {
        [px, py] = [c[1], c[2]];
        pts.push([px, py]);
      } else if (c[0] === "Q") {
        for (const t of T) {
          const u = 1 - t;
          pts.push([u * u * px + 2 * u * t * c[1] + t * t * c[3], u * u * py + 2 * u * t * c[2] + t * t * c[4]]);
        }
        [px, py] = [c[3], c[4]];
      } else if (c[0] === "C") {
        for (const t of T) {
          const u = 1 - t;
          pts.push([
            u * u * u * px + 3 * u * u * t * c[1] + 3 * u * t * t * c[3] + t * t * t * c[5],
            u * u * u * py + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6],
          ]);
        }
        [px, py] = [c[5], c[6]];
      }
    }
    if (pts.length) return pts;
    if (el.type === "text") return []; // empty text inks nothing
  }
  // No outlines yet (designer still loading fonts): box corners would falsely
  // flag round shapes, so wait for the scene. The server always has one.
  if (!scene && el.type !== "image") return [];
  return elementCorners(el);
}

/** Server-side enforcement: snap every element back inside its allowed region. */
export function enforcePrintArea(doc: DesignDoc, spec: PrintSpec): DesignDoc {
  return { ...doc, elements: doc.elements.map((el) => constrainElement(el, allowedRect(el, doc, spec))) };
}

export const hasBlockingIssues = (issues: PreflightIssue[]) => issues.some((i) => i.level === "error");
