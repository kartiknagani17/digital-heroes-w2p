"use client";
/**
 * Interactive design canvas.
 *
 * Layer 1: the artwork, rendered by the shared scene renderer (identical to the
 *          print engine output).
 * Layer 2: an SVG overlay in the same mm coordinate system with hit areas,
 *          selection handles, print-area guides and snapping lines.
 *
 * Every move / resize / rotate is passed through constrainElement(), so
 * elements physically cannot leave the printable area.
 */
import { useMemo, useRef, useState } from "react";
import { allowedRect, apply, bleedRect, cmdsToSvgPath, constrainElement, docShapeCmds, elementMatrix, resolveHoles, rotateDeg } from "@/lib/design/geometry";
import type { Scene } from "@/lib/design/render";
import { sceneToSvg } from "@/lib/design/render";
import type { DesignDoc, DesignElement, PrintSpec } from "@/lib/design/types";

type Drag =
  | { mode: "move"; id: string; start: [number, number]; orig: DesignElement }
  | { mode: "resize"; id: string; corner: [number, number]; orig: DesignElement; keepAspect: boolean }
  | { mode: "rotate"; id: string; orig: DesignElement };

const SNAP = 1.5; // mm

export function DesignCanvas({
  doc,
  spec,
  scene,
  selectedId,
  onSelect,
  onChange,
  onCommit,
  resolveImage,
  showGuides,
  issuesFor,
}: {
  doc: DesignDoc;
  spec: PrintSpec;
  scene: Scene | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** live change during a drag (not recorded in history) */
  onChange: (el: DesignElement) => void;
  /** drag finished → record history */
  onCommit: () => void;
  resolveImage: (src: string) => string | undefined;
  showGuides: boolean;
  issuesFor: (id: string) => "error" | "warning" | null;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [snapLines, setSnapLines] = useState<{ x?: number; y?: number }>({});
  const b = bleedRect(doc, spec);

  const art = useMemo(
    () => (scene ? sceneToSvg(scene, { showBleed: true, resolveImage, idPrefix: "cv" }) : ""),
    [scene, resolveImage],
  );

  const toDoc = (e: { clientX: number; clientY: number }): [number, number] => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return [p.x, p.y];
  };

  const selected = doc.elements.find((e) => e.id === selectedId) ?? null;
  const handleR = Math.max(doc.widthMm, doc.heightMm) / 70;

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toDoc(e);
    const o = drag.orig;
    let next: DesignElement = o;
    if (drag.mode === "move") {
      next = { ...o, x: o.x + p[0] - drag.start[0], y: o.y + p[1] - drag.start[1] };
      // snap element centre to canvas centre lines
      const cx = next.x + next.w / 2;
      const cy = next.y + next.h / 2;
      const lines: { x?: number; y?: number } = {};
      if (Math.abs(cx - doc.widthMm / 2) < SNAP) {
        next.x = doc.widthMm / 2 - next.w / 2;
        lines.x = doc.widthMm / 2;
      }
      if (Math.abs(cy - doc.heightMm / 2) < SNAP) {
        next.y = doc.heightMm / 2 - next.h / 2;
        lines.y = doc.heightMm / 2;
      }
      setSnapLines(lines);
    } else if (drag.mode === "resize") {
      const c: [number, number] = [o.x + o.w / 2, o.y + o.h / 2];
      const inv = rotateDeg(-o.rotation);
      const local = apply(inv, p[0] - c[0], p[1] - c[1]);
      const fixed: [number, number] = [(-drag.corner[0] * o.w) / 2, (-drag.corner[1] * o.h) / 2];
      let w = Math.max(2, Math.abs(local[0] - fixed[0]));
      let h = Math.max(2, Math.abs(local[1] - fixed[1]));
      if (drag.keepAspect || e.shiftKey) {
        const ar = o.w / o.h;
        if (w / h > ar) h = w / ar;
        else w = h * ar;
      }
      const lc: [number, number] = [fixed[0] + (drag.corner[0] * w) / 2, fixed[1] + (drag.corner[1] * h) / 2];
      const wc = apply(rotateDeg(o.rotation), lc[0], lc[1]);
      const ncx = c[0] + wc[0];
      const ncy = c[1] + wc[1];
      next = { ...o, w, h, x: ncx - w / 2, y: ncy - h / 2 };
    } else if (drag.mode === "rotate") {
      const c: [number, number] = [o.x + o.w / 2, o.y + o.h / 2];
      let deg = (Math.atan2(p[1] - c[1], p[0] - c[0]) * 180) / Math.PI + 90;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      else {
        const near = Math.round(deg / 45) * 45;
        if (Math.abs(deg - near) < 4) deg = near;
      }
      deg = ((deg % 360) + 360) % 360;
      if (deg > 180) deg -= 360;
      next = { ...o, rotation: Math.round(deg * 10) / 10 };
    }
    onChange(constrainElement(next, allowedRect(next, doc, spec)));
  };

  const end = () => {
    if (drag) onCommit();
    setDrag(null);
    setSnapLines({});
  };

  return (
    <div className="relative w-full" style={{ aspectRatio: `${b.w} / ${b.h}` }}>
      <div className="absolute inset-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: art }} />
      <svg
        ref={svgRef}
        viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`}
        className="absolute inset-0 h-full w-full touch-none select-none"
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerDown={(e) => {
          if (e.target === svgRef.current) onSelect(null);
        }}
      >
        {/* bleed zone shading + guides */}
        {showGuides && (
          <g pointerEvents="none">
            <path
              d={`M${b.x} ${b.y}h${b.w}v${b.h}h${-b.w}Z ${cmdsToSvgPath(docShapeCmds(doc, 0))}`}
              fillRule="evenodd"
              fill="rgb(20 20 18 / 0.28)"
            />
            <path d={cmdsToSvgPath(docShapeCmds(doc, 0))} fill="none" stroke="#ff2bd6" strokeWidth={handleR * 0.25} vectorEffect="non-scaling-stroke" />
            <path
              d={cmdsToSvgPath(docShapeCmds(doc, -spec.safeMm))}
              fill="none"
              stroke="#00a3ff"
              strokeWidth={1}
              strokeDasharray="5 4"
              vectorEffect="non-scaling-stroke"
            />
            {resolveHoles(spec.holes, doc.widthMm, doc.heightMm).map((h, i) => (
              <g key={i}>
                <circle cx={h.cx} cy={h.cy} r={h.r} fill="#f7f8fc" stroke="#687089" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                <circle cx={h.cx} cy={h.cy} r={h.r * 1.6} fill="none" stroke="#d0342c" strokeWidth={1} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </g>
        )}
        {snapLines.x !== undefined && <line x1={snapLines.x} x2={snapLines.x} y1={b.y} y2={b.y + b.h} stroke="#4f46ff" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
        {snapLines.y !== undefined && <line y1={snapLines.y} y2={snapLines.y} x1={b.x} x2={b.x + b.w} stroke="#4f46ff" strokeWidth={1} vectorEffect="non-scaling-stroke" />}

        {/* hit areas */}
        {doc.elements.map((el) => {
          const m = elementMatrix(el);
          const issue = issuesFor(el.id);
          return (
            <g key={el.id} transform={`matrix(${m.join(" ")})`}>
              <rect
                x={0}
                y={0}
                width={el.w}
                height={el.h}
                fill="transparent"
                stroke={issue === "error" ? "#d0342c" : selectedId === el.id ? "transparent" : "rgb(20 20 18 / 0.0)"}
                strokeWidth={1.5}
                strokeDasharray={issue === "error" ? "4 3" : undefined}
                vectorEffect="non-scaling-stroke"
                className={el.locked ? "cursor-not-allowed" : "cursor-move hover:stroke-[#00a3ff]"}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelect(el.id);
                  if (el.locked) return;
                  (svgRef.current as SVGSVGElement).setPointerCapture(e.pointerId);
                  setDrag({ mode: "move", id: el.id, start: toDoc(e), orig: el });
                }}
              />
            </g>
          );
        })}

        {/* selection */}
        {selected && (
          <g transform={`matrix(${elementMatrix(selected).join(" ")})`}>
            <rect x={0} y={0} width={selected.w} height={selected.h} fill="none" stroke="#4f46ff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" />
            {!selected.locked && (
              <>
                <line x1={selected.w / 2} y1={0} x2={selected.w / 2} y2={-handleR * 3} stroke="#4f46ff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                <circle
                  cx={selected.w / 2}
                  cy={-handleR * 3}
                  r={handleR}
                  fill="#fff"
                  stroke="#4f46ff"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                  className="cursor-grab"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (svgRef.current as SVGSVGElement).setPointerCapture(e.pointerId);
                    setDrag({ mode: "rotate", id: selected.id, orig: selected });
                  }}
                />
                {(
                  [
                    [-1, -1],
                    [1, -1],
                    [1, 1],
                    [-1, 1],
                  ] as [number, number][]
                ).map(([sx, sy]) => (
                  <rect
                    key={`${sx}${sy}`}
                    x={((sx + 1) / 2) * selected.w - handleR}
                    y={((sy + 1) / 2) * selected.h - handleR}
                    width={handleR * 2}
                    height={handleR * 2}
                    fill="#fff"
                    stroke="#4f46ff"
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                    className={sx === sy ? "cursor-nwse-resize" : "cursor-nesw-resize"}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (svgRef.current as SVGSVGElement).setPointerCapture(e.pointerId);
                      setDrag({ mode: "resize", id: selected.id, corner: [sx, sy], orig: selected, keepAspect: selected.type === "image" });
                    }}
                  />
                ))}
              </>
            )}
          </g>
        )}
      </svg>
    </div>
  );
}
