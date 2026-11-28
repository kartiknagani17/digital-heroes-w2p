/**
 * Element / document factories and template re-flow for dynamic sizing.
 */
import { allowedRect, constrainElement, uid } from "./geometry";
import type { DesignDoc, DesignElement, PrintSpec, ShapeElement, ShapeKind, TextElement } from "./types";

export function textEl(p: Partial<TextElement> & Pick<TextElement, "x" | "y" | "w" | "h" | "text">): TextElement {
  const size = p.fontSize ?? 24;
  return {
    id: p.id ?? uid(),
    type: "text",
    rotation: 0,
    font: "inter-bold",
    fontSize: size,
    color: "#141412",
    align: "center",
    vAlign: "middle",
    lineHeight: 1.1,
    tracking: 0,
    ...p,
    fit: { mode: "shrink", minSize: Math.max(4, Math.round(size * 0.35)), maxSize: size, minTracking: -40, minScaleX: 0.75, ...(p.fit ?? {}) },
  };
}

export function shapeEl(p: Partial<ShapeElement> & Pick<ShapeElement, "x" | "y" | "w" | "h">): ShapeElement {
  return {
    id: p.id ?? uid(),
    type: "shape",
    rotation: 0,
    shape: "rect",
    fill: "#ff4d00",
    stroke: "none",
    strokeWidth: 0,
    radius: 0,
    ...p,
  };
}

export function blankDoc(widthMm: number, heightMm: number, shape: ShapeKind, spec: PrintSpec): DesignDoc {
  return {
    version: 1,
    widthMm,
    heightMm,
    shape,
    cornerRadiusMm: spec.cornerRadiusMm ?? (shape === "rounded" ? Math.min(widthMm, heightMm) * 0.08 : 0),
    background: "#ffffff",
    elements: [],
  };
}

/**
 * Re-flow a document to a new trim size / shape. Element boxes scale with the
 * canvas on each axis; font limits scale with the smaller axis so the per-
 * placeholder fitting rules keep text proportional. Everything is then
 * re-constrained to the new print area.
 */
export function reflowDoc(doc: DesignDoc, widthMm: number, heightMm: number, shape: ShapeKind, spec: PrintSpec): DesignDoc {
  const sx = widthMm / doc.widthMm;
  const sy = heightMm / doc.heightMm;
  const sf = Math.min(sx, sy);
  const next: DesignDoc = {
    ...doc,
    widthMm,
    heightMm,
    shape,
    cornerRadiusMm: spec.cornerRadiusMm ?? (shape === "rounded" ? Math.min(widthMm, heightMm) * 0.08 : 0),
    elements: doc.elements.map((el): DesignElement => {
      const base = { ...el, x: el.x * sx, y: el.y * sy, w: el.w * sx, h: el.h * sy };
      if (base.type === "text") {
        return {
          ...base,
          fontSize: round1(base.fontSize * sf),
          fit: { ...base.fit, maxSize: round1(base.fit.maxSize * sf), minSize: Math.max(3, round1(base.fit.minSize * sf)) },
        };
      }
      if (base.type === "image") {
        // keep logos undistorted: fit the scaled box to the original aspect
        const ar = el.w / el.h;
        const w = Math.min(base.w, base.h * ar);
        const h = w / ar;
        return { ...base, x: base.x + (base.w - w) / 2, y: base.y + (base.h - h) / 2, w, h };
      }
      return base;
    }),
  };
  next.elements = next.elements.map((el) => constrainElement(el, allowedRect(el, next, spec)));
  return next;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Make sure every id is unique (after duplicating templates). */
export function withFreshIds(doc: DesignDoc): DesignDoc {
  return { ...doc, elements: doc.elements.map((e) => ({ ...e, id: uid() })) };
}

/** Starting document for the designer: a template re-flowed to the chosen size, or a blank canvas. */
export function buildInitialDoc(spec: PrintSpec, config: { widthMm: number; heightMm: number; shape: ShapeKind }, template: DesignDoc | null): DesignDoc {
  if (template) return reflowDoc(withFreshIds(template), config.widthMm, config.heightMm, config.shape, spec);
  return blankDoc(config.widthMm, config.heightMm, config.shape, spec);
}
