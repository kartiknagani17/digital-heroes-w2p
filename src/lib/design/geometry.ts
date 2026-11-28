/**
 * Geometry helpers shared by the designer, preflight and print engine.
 * All values are millimetres unless stated otherwise.
 */
import type { DesignDoc, DesignElement, HoleSpec, PrintSpec } from "./types";

export const PT_TO_MM = 25.4 / 72;
export const MM_TO_PT = 72 / 25.4;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Path command in absolute coordinates. */
export type Cmd =
  | ["M", number, number]
  | ["L", number, number]
  | ["C", number, number, number, number, number, number]
  | ["Q", number, number, number, number]
  | ["Z"];

export type Matrix = [number, number, number, number, number, number]; // a b c d e f

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m1: Matrix, m2: Matrix): Matrix {
  // m1 * m2 (apply m2 first, then m1)
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function translate(tx: number, ty: number): Matrix {
  return [1, 0, 0, 1, tx, ty];
}

export function rotateDeg(deg: number): Matrix {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, -s, c, 0, 0];
}

export function scale(sx: number, sy: number): Matrix {
  return [sx, 0, 0, sy, 0, 0];
}

/** Local element space (origin top-left of the box) -> document space. */
export function elementMatrix(el: Pick<DesignElement, "x" | "y" | "w" | "h" | "rotation">): Matrix {
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  // translate(cx,cy) * rotate * translate(-w/2,-h/2)
  return multiply(translate(cx, cy), multiply(rotateDeg(el.rotation || 0), translate(-el.w / 2, -el.h / 2)));
}

export function transformCmds(cmds: Cmd[], m: Matrix): Cmd[] {
  return cmds.map((c) => {
    switch (c[0]) {
      case "M":
      case "L": {
        const [x, y] = apply(m, c[1], c[2]);
        return [c[0], x, y] as Cmd;
      }
      case "Q": {
        const [x1, y1] = apply(m, c[1], c[2]);
        const [x, y] = apply(m, c[3], c[4]);
        return ["Q", x1, y1, x, y] as Cmd;
      }
      case "C": {
        const [x1, y1] = apply(m, c[1], c[2]);
        const [x2, y2] = apply(m, c[3], c[4]);
        const [x, y] = apply(m, c[5], c[6]);
        return ["C", x1, y1, x2, y2, x, y] as Cmd;
      }
      default:
        return c;
    }
  });
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function cmdsToSvgPath(cmds: Cmd[]): string {
  let out = "";
  for (const c of cmds) {
    if (c[0] === "Z") out += "Z";
    else out += c[0] + (c.slice(1) as number[]).map(r3).join(" ");
  }
  return out;
}

// ------------------------------------------------------------------ shapes --
const K = 0.5522847498;

export function rectCmds(x: number, y: number, w: number, h: number, r = 0): Cmd[] {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr <= 0.001) {
    return [["M", x, y], ["L", x + w, y], ["L", x + w, y + h], ["L", x, y + h], ["Z"]];
  }
  const k = rr * K;
  return [
    ["M", x + rr, y],
    ["L", x + w - rr, y],
    ["C", x + w - rr + k, y, x + w, y + rr - k, x + w, y + rr],
    ["L", x + w, y + h - rr],
    ["C", x + w, y + h - rr + k, x + w - rr + k, y + h, x + w - rr, y + h],
    ["L", x + rr, y + h],
    ["C", x + rr - k, y + h, x, y + h - rr + k, x, y + h - rr],
    ["L", x, y + rr],
    ["C", x, y + rr - k, x + rr - k, y, x + rr, y],
    ["Z"],
  ];
}

export function ellipseCmds(cx: number, cy: number, rx: number, ry: number): Cmd[] {
  const kx = rx * K;
  const ky = ry * K;
  return [
    ["M", cx + rx, cy],
    ["C", cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry],
    ["C", cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy],
    ["C", cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry],
    ["C", cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy],
    ["Z"],
  ];
}

/** Outline of the product shape, optionally grown (bleed) or shrunk (safe). */
export function docShapeCmds(doc: Pick<DesignDoc, "widthMm" | "heightMm" | "shape" | "cornerRadiusMm">, grow = 0): Cmd[] {
  const { widthMm: W, heightMm: H } = doc;
  if (doc.shape === "circle" || doc.shape === "oval") {
    return ellipseCmds(W / 2, H / 2, W / 2 + grow, H / 2 + grow);
  }
  const r = doc.shape === "rounded" ? Math.max(0, (doc.cornerRadiusMm || 0) + grow) : 0;
  return rectCmds(-grow, -grow, W + 2 * grow, H + 2 * grow, grow > 0 && doc.shape === "rect" ? 0 : r);
}

// --------------------------------------------------------------- bounding --
export function rotatedBBox(el: Pick<DesignElement, "x" | "y" | "w" | "h" | "rotation">): Rect {
  const m = elementMatrix(el);
  const pts = [apply(m, 0, 0), apply(m, el.w, 0), apply(m, el.w, el.h), apply(m, 0, el.h)];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY };
}

export function elementCorners(el: Pick<DesignElement, "x" | "y" | "w" | "h" | "rotation">): [number, number][] {
  const m = elementMatrix(el);
  return [apply(m, 0, 0), apply(m, el.w, 0), apply(m, el.w, el.h), apply(m, 0, el.h)];
}

export function safeRect(doc: Pick<DesignDoc, "widthMm" | "heightMm">, spec: Pick<PrintSpec, "safeMm">): Rect {
  const s = spec.safeMm;
  return { x: s, y: s, w: Math.max(1, doc.widthMm - 2 * s), h: Math.max(1, doc.heightMm - 2 * s) };
}

export function bleedRect(doc: Pick<DesignDoc, "widthMm" | "heightMm">, spec: Pick<PrintSpec, "bleedMm">): Rect {
  const b = spec.bleedMm;
  return { x: -b, y: -b, w: doc.widthMm + 2 * b, h: doc.heightMm + 2 * b };
}

/** Region an element is allowed to occupy. */
export function allowedRect(el: DesignElement, doc: DesignDoc, spec: PrintSpec): Rect {
  return el.bleed && el.type !== "text" ? bleedRect(doc, spec) : safeRect(doc, spec);
}

/**
 * Print-area constraint: shrink (if needed) and shift an element so its rotated
 * bounding box sits completely inside the allowed region. Used live while
 * dragging in the designer AND again on the server before a proof is created,
 * so unprintable artwork can never reach production.
 */
export function constrainElement<T extends DesignElement>(el: T, area: Rect): T {
  let next = { ...el };
  let bb = rotatedBBox(next);
  if (bb.w > area.w + 1e-6 || bb.h > area.h + 1e-6) {
    const f = Math.min(area.w / bb.w, area.h / bb.h);
    const cx = next.x + next.w / 2;
    const cy = next.y + next.h / 2;
    const w = next.w * f;
    const h = next.h * f;
    next = { ...next, w, h, x: cx - w / 2, y: cy - h / 2 };
    bb = rotatedBBox(next);
  }
  let dx = 0;
  let dy = 0;
  if (bb.x < area.x) dx = area.x - bb.x;
  else if (bb.x + bb.w > area.x + area.w) dx = area.x + area.w - (bb.x + bb.w);
  if (bb.y < area.y) dy = area.y - bb.y;
  else if (bb.y + bb.h > area.y + area.h) dy = area.y + area.h - (bb.y + bb.h);
  return { ...next, x: next.x + dx, y: next.y + dy };
}

export function isInside(el: DesignElement, area: Rect, tol = 0.05): boolean {
  const bb = rotatedBBox(el);
  return (
    bb.x >= area.x - tol &&
    bb.y >= area.y - tol &&
    bb.x + bb.w <= area.x + area.w + tol &&
    bb.y + bb.h <= area.y + area.h + tol
  );
}

/** Absolute hole centres for a given trim size. */
export function resolveHoles(holes: HoleSpec[] | undefined, W: number, H: number) {
  return (holes ?? []).map((h) => {
    let x = W / 2;
    let y = H / 2;
    if (h.anchor.includes("l")) x = h.dx;
    if (h.anchor.includes("r")) x = W - h.dx;
    if (h.anchor === "tc" || h.anchor === "bc") x = W / 2 + 0 * h.dx;
    if (h.anchor.startsWith("t")) y = h.dy;
    if (h.anchor.startsWith("b")) y = H - h.dy;
    if (h.anchor === "ml" || h.anchor === "mr") y = H / 2;
    return { cx: x, cy: y, r: h.r };
  });
}

export function rectsOverlap(a: Rect, b: Rect) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
