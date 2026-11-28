"use client";
import clsx from "clsx";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Copy, Lock, Trash2, Unlock } from "lucide-react";
import type { FitResult } from "@/lib/design/text";
import { FONT_KEYS, FONTS, type DesignElement, type FontKey, type ImageElement, type PrintSpec, type ShapeElement, type TextElement } from "@/lib/design/types";

export const CMYK_SWATCHES = ["#141412", "#ffffff", "#8b7bff", "#00a3ff", "#ff2bd6", "#ffd400", "#2bb673", "#7a5cff", "#d0342c", "#2b4a3a", "#c9a54b", "#77736b"];

export function Swatches({ value, onChange, spec, allowNone = false }: { value: string; onChange: (v: string) => void; spec: PrintSpec; allowNone?: boolean }) {
  const mono = spec.colourMode === "mono" && spec.inks?.length;
  const list = mono ? spec.inks!.map((i) => i.hex) : CMYK_SWATCHES;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {allowNone && (
        <button
          type="button"
          title="None"
          aria-label="No colour"
          onClick={() => onChange("none")}
          className={clsx("h-7 w-7 rounded-full border bg-[linear-gradient(45deg,transparent_45%,#d0342c_45%,#d0342c_55%,transparent_55%)]", value === "none" ? "ring-2 ring-fg ring-offset-2" : "border-line")}
        />
      )}
      {list.map((c) => (
        <button
          type="button"
          key={c}
          title={mono ? spec.inks!.find((i) => i.hex === c)?.name : c}
          aria-label={`Colour ${mono ? spec.inks!.find((i) => i.hex === c)?.name ?? c : c}`}
          aria-pressed={value.toLowerCase() === c.toLowerCase()}
          onClick={() => onChange(c)}
          className={clsx("h-7 w-7 rounded-full border border-black/15 transition", value.toLowerCase() === c.toLowerCase() && "ring-2 ring-fg ring-offset-2")}
          style={{ background: c }}
        />
      ))}
      {!mono && (
        <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-full border border-black/15 bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]" title="Custom colour">
          <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={value.startsWith("#") && value.length === 7 ? value : "#000000"} onChange={(e) => onChange(e.target.value)} />
        </label>
      )}
    </div>
  );
}

function Num({ label, value, onChange, step = 0.5, min, max, suffix }: { label: string; value: number; onChange: (n: number) => void; step?: number; min?: number; max?: number; suffix?: string }) {
  return (
    <label className="block">
      <span className="mb-0.5 block font-mono text-[10px] uppercase tracking-wider text-muted">{label}</span>
      <div className="flex items-center rounded-lg border border-line bg-surface-2 pr-2 focus-within:border-fg">
        <input
          type="number"
          className="num w-full min-w-0 rounded-lg bg-transparent px-2 py-1.5 text-sm outline-none"
          value={Math.round(value * 100) / 100}
          step={step}
          min={min}
          max={max}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) onChange(v);
          }}
        />
        {suffix && <span className="text-xs text-muted">{suffix}</span>}
      </div>
    </label>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="border-b border-line px-4 py-4 last:border-0">
    <h3 className="eyebrow mb-3">{title}</h3>
    {children}
  </section>
);

export function ElementPanel({
  el,
  spec,
  fit,
  placeholders,
  update,
  remove,
  duplicate,
  reorder,
}: {
  el: DesignElement;
  spec: PrintSpec;
  fit?: FitResult;
  placeholders: string[];
  update: (patch: Partial<DesignElement>) => void;
  remove: () => void;
  duplicate: () => void;
  reorder: (dir: 1 | -1) => void;
}) {
  return (
    <div>
      {el.type === "text" && <TextProps el={el} spec={spec} fit={fit} placeholders={placeholders} update={update as (p: Partial<TextElement>) => void} />}
      {el.type === "shape" && <ShapeProps el={el} spec={spec} update={update as (p: Partial<ShapeElement>) => void} />}
      {el.type === "image" && <ImageProps el={el} update={update as (p: Partial<ImageElement>) => void} />}
      <Section title="Position · mm">
        <div className="grid grid-cols-3 gap-2">
          <Num label="X" value={el.x} onChange={(x) => update({ x })} />
          <Num label="Y" value={el.y} onChange={(y) => update({ y })} />
          <Num label="Rotate" value={el.rotation} step={1} onChange={(rotation) => update({ rotation })} suffix="°" />
          <Num label="Width" value={el.w} min={2} onChange={(w) => update({ w: Math.max(2, w) })} />
          <Num label="Height" value={el.h} min={2} onChange={(h) => update({ h: Math.max(2, h) })} />
        </div>
        <p className="mt-2 text-[11px] text-muted">Positions are locked to the printable area — values outside it snap back automatically.</p>
      </Section>
      <Section title="Layer">
        <div className="flex flex-wrap gap-1.5">
          <IconBtn label="Bring forward" onClick={() => reorder(1)}><ArrowUp size={15} /></IconBtn>
          <IconBtn label="Send backward" onClick={() => reorder(-1)}><ArrowDown size={15} /></IconBtn>
          <IconBtn label="Duplicate" onClick={duplicate}><Copy size={15} /></IconBtn>
          <IconBtn label={el.locked ? "Unlock" : "Lock"} onClick={() => update({ locked: !el.locked })}>{el.locked ? <Unlock size={15} /> : <Lock size={15} />}</IconBtn>
          <IconBtn label="Delete" onClick={remove} danger><Trash2 size={15} /></IconBtn>
        </div>
      </Section>
    </div>
  );
}

export function IconBtn({ label, onClick, children, danger, active }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={clsx(
        "grid h-9 w-9 place-items-center rounded-lg border transition",
        active ? "border-fg bg-fg text-bg" : "border-line bg-surface-2 hover:border-fg",
        danger && "hover:border-bad hover:text-bad",
      )}
    >
      {children}
    </button>
  );
}

function TextProps({ el, spec, fit, placeholders, update }: { el: TextElement; spec: PrintSpec; fit?: FitResult; placeholders: string[]; update: (p: Partial<TextElement>) => void }) {
  const auto = el.fit.mode === "shrink";
  return (
    <>
      <Section title="Text">
        <textarea
          id="dh-text-input"
          className="field min-h-20 font-medium"
          value={el.text}
          onChange={(e) => update({ text: e.target.value })}
          placeholder="Type here… use {{name}} for CSV fields"
        />
        {placeholders.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            <span className="mr-1 self-center text-[11px] text-muted">Insert field:</span>
            {placeholders.map((p) => (
              <button key={p} type="button" className="rounded bg-cyan/10 px-1.5 py-0.5 font-mono text-[11px] text-sky-700 hover:bg-cyan/20" onClick={() => update({ text: `${el.text}{{${p}}}` })}>
                {`{{${p}}}`}
              </button>
            ))}
          </div>
        )}
        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
          <select className="field py-1.5 text-sm" value={el.font} onChange={(e) => update({ font: e.target.value as FontKey })} style={{ fontFamily: FONTS[el.font].css }}>
            {FONT_KEYS.map((k) => (
              <option key={k} value={k} style={{ fontFamily: FONTS[k].css }}>
                {FONTS[k].label}
              </option>
            ))}
          </select>
          <div className="flex gap-1">
            {(["left", "center", "right"] as const).map((a) => (
              <IconBtn key={a} label={`Align ${a}`} active={el.align === a} onClick={() => update({ align: a })}>
                {a === "left" ? <AlignLeft size={15} /> : a === "center" ? <AlignCenter size={15} /> : <AlignRight size={15} />}
              </IconBtn>
            ))}
          </div>
        </div>
        <div className="mt-3">
          <span className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-muted">Colour</span>
          <Swatches value={el.color} onChange={(color) => update({ color })} spec={spec} />
        </div>
      </Section>
      <Section title="Fitting rules">
        <label className="mb-3 flex items-center justify-between gap-3 text-sm">
          <span>
            <span className="font-semibold">Shrink to fit</span>
            <span className="block text-xs text-muted">Keeps variable content inside the box</span>
          </span>
          <input
            type="checkbox"
            className="h-5 w-5 accent-[#4f46ff]"
            checked={auto}
            onChange={(e) => update({ fit: { ...el.fit, mode: e.target.checked ? "shrink" : "none", maxSize: Math.max(el.fit.maxSize, el.fontSize) } })}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          {auto ? (
            <>
              <Num label="Max size" value={el.fit.maxSize} step={1} min={2} suffix="pt" onChange={(v) => update({ fit: { ...el.fit, maxSize: Math.max(v, el.fit.minSize) }, fontSize: v })} />
              <Num label="Min size" value={el.fit.minSize} step={1} min={2} suffix="pt" onChange={(v) => update({ fit: { ...el.fit, minSize: Math.min(v, el.fit.maxSize) } })} />
              <Num label="Tracking" value={el.tracking} step={5} suffix="‰" onChange={(v) => update({ tracking: v })} />
              <Num label="Min tracking" value={el.fit.minTracking} step={5} suffix="‰" onChange={(v) => update({ fit: { ...el.fit, minTracking: v } })} />
            </>
          ) : (
            <>
              <Num label="Font size" value={el.fontSize} step={1} min={2} suffix="pt" onChange={(v) => update({ fontSize: v })} />
              <Num label="Tracking" value={el.tracking} step={5} suffix="‰" onChange={(v) => update({ tracking: v })} />
            </>
          )}
          <Num label="Line height" value={el.lineHeight} step={0.05} min={0.6} onChange={(v) => update({ lineHeight: v })} />
          <label className="block">
            <span className="mb-0.5 block font-mono text-[10px] uppercase tracking-wider text-muted">Vertical</span>
            <select className="field py-1.5 text-sm" value={el.vAlign} onChange={(e) => update({ vAlign: e.target.value as TextElement["vAlign"] })}>
              <option value="top">Top</option>
              <option value="middle">Middle</option>
              <option value="bottom">Bottom</option>
            </select>
          </label>
        </div>
        {fit && (
          <p className={clsx("mt-3 rounded-lg px-2.5 py-2 font-mono text-[11px]", fit.overflow ? "bg-red-500/15 text-red-700" : fit.adjusted ? "bg-amber-500/15 text-amber-700" : "bg-surface-2 text-fg-2")}>
            {fit.overflow ? "OVERFLOW · " : fit.adjusted ? "AUTO-FITTED · " : "FITS · "}
            {fit.fontSizePt}pt · tracking {fit.tracking}‰{fit.scaleX < 1 ? ` · condensed ${Math.round(fit.scaleX * 100)}%` : ""}
          </p>
        )}
      </Section>
    </>
  );
}

function ShapeProps({ el, spec, update }: { el: ShapeElement; spec: PrintSpec; update: (p: Partial<ShapeElement>) => void }) {
  return (
    <Section title="Shape">
      <div className="mb-3 grid grid-cols-3 gap-1.5">
        {(["rect", "ellipse", "line"] as const).map((s) => (
          <button key={s} type="button" onClick={() => update({ shape: s })} className={clsx("rounded-lg border px-2 py-1.5 text-xs font-semibold capitalize", el.shape === s ? "border-fg bg-fg text-bg" : "border-line bg-surface-2")}>
            {s}
          </button>
        ))}
      </div>
      {el.shape !== "line" && (
        <>
          <span className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-muted">Fill</span>
          <Swatches value={el.fill} onChange={(fill) => update({ fill })} spec={spec} allowNone />
        </>
      )}
      <span className="mb-1 mt-3 block font-mono text-[10px] uppercase tracking-wider text-muted">{el.shape === "line" ? "Colour" : "Outline"}</span>
      <Swatches value={el.stroke} onChange={(stroke) => update({ stroke })} spec={spec} allowNone={el.shape !== "line"} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Num label={el.shape === "line" ? "Thickness" : "Outline"} value={el.strokeWidth} step={0.1} min={0} suffix="mm" onChange={(v) => update({ strokeWidth: Math.max(0, v) })} />
        {el.shape === "rect" && <Num label="Corner radius" value={el.radius} step={0.5} min={0} suffix="mm" onChange={(v) => update({ radius: Math.max(0, v) })} />}
      </div>
      {el.shape !== "line" && (
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-[#4f46ff]" checked={Boolean(el.bleed)} onChange={(e) => update({ bleed: e.target.checked })} />
          Background element (may extend into bleed)
        </label>
      )}
    </Section>
  );
}

function ImageProps({ el, update }: { el: ImageElement; update: (p: Partial<ImageElement>) => void }) {
  const dpi = el.naturalWidth ? Math.round(el.naturalWidth / (el.w / 25.4)) : 0;
  return (
    <Section title="Image">
      <div className="grid grid-cols-2 gap-1.5">
        {(["contain", "cover"] as const).map((f) => (
          <button key={f} type="button" onClick={() => update({ fit: f })} className={clsx("rounded-lg border px-2 py-1.5 text-xs font-semibold capitalize", el.fit === f ? "border-fg bg-fg text-bg" : "border-line bg-surface-2")}>
            {f === "contain" ? "Fit inside" : "Fill & crop"}
          </button>
        ))}
      </div>
      <p className={clsx("mt-3 font-mono text-[11px]", dpi && dpi < 150 ? "text-bad" : "text-muted")}>
        {el.naturalWidth}×{el.naturalHeight}px · prints at ~{dpi} dpi
      </p>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4 accent-[#4f46ff]" checked={Boolean(el.bleed)} onChange={(e) => update({ bleed: e.target.checked })} />
        Background image (may extend into bleed)
      </label>
    </Section>
  );
}
