"use client";
import clsx from "clsx";
import { Minus, Plus, Sparkles } from "lucide-react";
import type { ProductConfig, ProductFull } from "@/lib/catalog/types";
import { validateConfig } from "@/lib/catalog/validate";
import type { ShapeKind } from "@/lib/design/types";
import { calculatePrice, formatMoney, formatUnit } from "@/lib/pricing";
import { matchesPreset, orientationOf, withOrientation } from "@/lib/catalog/config";
export { initialConfig } from "@/lib/catalog/config";

export function priceOf(p: ProductFull, c: ProductConfig) {
  const material = p.materials.find((m) => m.id === c.materialId);
  return calculatePrice({ pricing: p.pricing, tiers: p.tiers, materialMultiplier: material?.price_multiplier ?? 1, config: c });
}

const SHAPE_LABEL: Record<ShapeKind, string> = { rect: "Square-cut", rounded: "Rounded", circle: "Circle", oval: "Oval" };

export function ShapeGlyph({ shape, className }: { shape: ShapeKind; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      {shape === "circle" && <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" />}
      {shape === "oval" && <ellipse cx="12" cy="12" rx="9" ry="6" fill="none" stroke="currentColor" strokeWidth="2" />}
      {shape === "rounded" && <rect x="4" y="6" width="16" height="12" rx="3.5" fill="none" stroke="currentColor" strokeWidth="2" />}
      {shape === "rect" && <rect x="4" y="6" width="16" height="12" fill="none" stroke="currentColor" strokeWidth="2" />}
    </svg>
  );
}

export function ConfigControls({
  product,
  config,
  onChange,
  lockQuantity,
  compact = false,
}: {
  product: ProductFull;
  config: ProductConfig;
  onChange: (c: ProductConfig) => void;
  lockQuantity?: string | null;
  compact?: boolean;
}) {
  const p = product;
  const set = (patch: Partial<ProductConfig>) => onChange({ ...config, ...patch });
  const isCustomSize = !p.size_presets.some((s) => matchesPreset(s, config.widthMm, config.heightMm));
  const orientation = orientationOf(config);
  const errors = validateConfig(p, config).errors;
  const quick = [...new Set([p.min_qty, ...p.tiers.map((t) => t.min_qty)])].filter((q) => q <= p.max_qty).slice(0, 6);

  return (
    <div className={clsx("space-y-6", compact && "space-y-5")}>
      {/* SIZE */}
      <fieldset>
        <legend className="label">Size</legend>
        <div className="flex flex-wrap gap-2">
          {p.size_presets.map((s) => {
            const active = matchesPreset(s, config.widthMm, config.heightMm) && (!s.shape || s.shape === config.shape || !p.shapes.includes(s.shape));
            return (
              <button
                type="button"
                key={s.label}
                onClick={() => set({ widthMm: s.widthMm, heightMm: s.heightMm, shape: s.shape && p.shapes.includes(s.shape) ? s.shape : config.shape, presetLabel: s.label })}
                className={clsx(
                  "rounded-full border-[1.5px] px-3 py-1.5 text-sm transition",
                  active ? "border-fg bg-fg text-bg" : "border-line bg-surface-2 hover:border-fg",
                )}
              >
                {s.label}
              </button>
            );
          })}
        </div>
        {p.size_mode === "custom" && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            {(["widthMm", "heightMm"] as const).map((k) => (
              <label key={k} className="block">
                <span className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-muted">
                  {k === "widthMm" ? "Width" : "Height"} · {k === "widthMm" ? p.min_width_mm : p.min_height_mm}–{k === "widthMm" ? p.max_width_mm : p.max_height_mm} mm
                </span>
                <div className={clsx("flex items-center rounded-xl border-[1.5px] bg-surface-2 pr-3", isCustomSize ? "border-fg" : "border-line")}>
                  <input
                    type="number"
                    inputMode="decimal"
                    className="num w-full rounded-xl bg-transparent px-3 py-2 outline-none"
                    value={config[k]}
                    min={k === "widthMm" ? p.min_width_mm : p.min_height_mm}
                    max={k === "widthMm" ? p.max_width_mm : p.max_height_mm}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      const patch: Partial<ProductConfig> = { [k]: v, presetLabel: undefined };
                      if (config.shape === "circle") Object.assign(patch, { widthMm: v, heightMm: v });
                      set(patch);
                    }}
                  />
                  <span className="text-sm text-muted">mm</span>
                </div>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      {/* ORIENTATION — same size either way round; price is area-based so it doesn't change */}
      {orientation !== "square" && config.shape !== "circle" && (
        <fieldset>
          <legend className="label">Orientation</legend>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Orientation">
            {(["portrait", "landscape"] as const).map((o) => (
              <button
                type="button"
                key={o}
                role="radio"
                aria-checked={orientation === o}
                onClick={() => set(withOrientation(config, o))}
                className={clsx(
                  "flex items-center justify-center gap-2 rounded-xl border-[1.5px] px-3 py-2 text-sm capitalize transition",
                  orientation === o ? "border-fg bg-surface-2 font-semibold shadow-sm" : "border-line hover:border-black/50",
                )}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
                  {o === "portrait" ? (
                    <rect x="7" y="4" width="10" height="16" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
                  ) : (
                    <rect x="4" y="7" width="16" height="10" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
                  )}
                </svg>
                {o}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {/* SHAPE */}
      {p.shapes.length > 1 && (
        <fieldset>
          <legend className="label">Shape</legend>
          <div className="grid grid-cols-4 gap-2">
            {p.shapes.map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => set(s === "circle" ? { shape: s, heightMm: config.widthMm } : { shape: s })}
                className={clsx(
                  "flex flex-col items-center gap-1 rounded-xl border-[1.5px] px-2 py-2 text-xs transition",
                  config.shape === s ? "border-fg bg-surface-2 shadow-sm" : "border-line hover:border-black/50",
                )}
              >
                <ShapeGlyph shape={s} className="h-6 w-6" />
                {SHAPE_LABEL[s]}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {/* MATERIAL */}
      <fieldset>
        <legend className="label">Material</legend>
        <div className={clsx("grid gap-2", compact ? "grid-cols-1" : "sm:grid-cols-2")}>
          {p.materials.map((m) => (
            <button
              type="button"
              key={m.id}
              onClick={() => set({ materialId: m.id })}
              className={clsx(
                "flex items-center gap-3 rounded-xl border-[1.5px] px-3 py-2 text-left transition",
                config.materialId === m.id ? "border-fg bg-surface-2 shadow-sm" : "border-line hover:border-black/50",
              )}
            >
              <span className="h-7 w-7 shrink-0 rounded-full border border-black/10" style={{ background: m.swatch ?? "#fff" }} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{m.name}</span>
                <span className="block truncate text-xs text-muted">{m.description}</span>
              </span>
              {m.price_multiplier !== 1 && (
                <span className="ml-auto font-mono text-[11px] text-muted">
                  {m.price_multiplier > 1 ? "+" : "−"}
                  {Math.round(Math.abs(m.price_multiplier - 1) * 100)}%
                </span>
              )}
            </button>
          ))}
        </div>
      </fieldset>

      {/* QUANTITY */}
      <fieldset>
        <legend className="label">Quantity</legend>
        {lockQuantity ? (
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">{lockQuantity}</p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Decrease" className="grid h-10 w-10 place-items-center rounded-full border-[1.5px] border-line bg-surface-2 hover:border-fg" onClick={() => set({ quantity: Math.max(p.min_qty, config.quantity - stepFor(config.quantity)) })}>
                <Minus size={16} />
              </button>
              <input
                type="number"
                inputMode="numeric"
                className="field num w-32 text-center text-lg font-semibold"
                value={config.quantity}
                min={p.min_qty}
                max={p.max_qty}
                onChange={(e) => set({ quantity: Math.floor(Number(e.target.value)) })}
              />
              <button type="button" aria-label="Increase" className="grid h-10 w-10 place-items-center rounded-full border-[1.5px] border-line bg-surface-2 hover:border-fg" onClick={() => set({ quantity: Math.min(p.max_qty, config.quantity + stepFor(config.quantity)) })}>
                <Plus size={16} />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {quick.map((q) => (
                <button type="button" key={q} onClick={() => set({ quantity: q })} className={clsx("rounded-md px-2 py-1 font-mono text-xs", config.quantity === q ? "bg-fg text-bg" : "bg-surface-2 hover:bg-line")}>
                  {q.toLocaleString()}
                </button>
              ))}
            </div>
          </>
        )}
      </fieldset>

      {errors.length > 0 && (
        <ul className="space-y-1 rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-700" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const stepFor = (q: number) => (q < 10 ? 1 : q < 100 ? 10 : q < 1000 ? 50 : 250);

export function PriceBox({ product, config, dark = false }: { product: ProductFull; config: ProductConfig; dark?: boolean }) {
  const valid = validateConfig(product, config).ok;
  const price = priceOf(product, { ...config, quantity: Math.max(1, config.quantity || 1) });
  return (
    <div className={clsx("rounded-2xl p-5", dark ? "bg-fg text-bg" : "border border-line bg-surface-2")} aria-live="polite">
      <div className="flex items-baseline justify-between gap-3">
        <span className={clsx("eyebrow", dark && "text-bg/60!")}>Total inc. VAT</span>
        {price.discountPct > 0 && <span className="rounded-full bg-accent px-2 py-0.5 font-mono text-[11px] font-semibold text-white">−{price.discountPct}% volume</span>}
      </div>
      <div className={clsx("display num mt-1 text-4xl transition-opacity sm:text-5xl", !valid && "opacity-40")} key={price.totalIncVat}>
        <span className="animate-fade inline-block">{formatMoney(price.totalIncVat)}</span>
      </div>
      <dl className={clsx("mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm", dark ? "text-bg/75" : "text-fg-2")}>
        <dt>Per unit (inc. VAT)</dt>
        <dd className="num text-right font-semibold">{formatUnit(price.unitIncVat)}</dd>
        <dt>Unit price ex. VAT</dt>
        <dd className="num text-right">
          {price.discountPct > 0 && <s className="mr-1.5 opacity-50">{formatUnit(price.unitList)}</s>}
          {formatUnit(price.unitNet)}
        </dd>
        {price.setupFee > 0 && (
          <>
            <dt>Setup (one-off)</dt>
            <dd className="num text-right">{formatMoney(price.setupFee)}</dd>
          </>
        )}
        {price.discountAmount > 0 && (
          <>
            <dt>You save</dt>
            <dd className={clsx("num text-right font-semibold", dark ? "text-emerald-400" : "text-ok")}>{formatMoney(price.discountAmount)}</dd>
          </>
        )}
        <dt>Subtotal ex. VAT</dt>
        <dd className="num text-right">{formatMoney(price.subtotalExVat)}</dd>
        <dt>VAT {Math.round(price.vatRate * 100)}%</dt>
        <dd className="num text-right">{formatMoney(price.vat)}</dd>
      </dl>
      {price.nextTier && valid && (
        <p className={clsx("mt-4 flex items-center gap-2 rounded-xl px-3 py-2 text-xs", dark ? "bg-bg/10 text-bg/80" : "bg-accent/15 text-fg")}>
          <Sparkles size={14} className="shrink-0 text-accent" />
          Add {price.nextTier.unitsAway.toLocaleString()} more to unlock {price.nextTier.discountPct}% off every unit.
        </p>
      )}
    </div>
  );
}

export function TierTable({ product, quantity }: { product: ProductFull; quantity: number }) {
  if (!product.tiers.length) return null;
  const rows = [{ min_qty: product.min_qty, discount_pct: 0 }, ...product.tiers.filter((t) => t.min_qty > product.min_qty)];
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left font-mono text-[11px] uppercase tracking-wider text-muted">
          <th className="py-1.5 font-medium">Quantity</th>
          <th className="py-1.5 text-right font-medium">Discount</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t, i) => {
          const next = rows[i + 1]?.min_qty;
          const active = quantity >= t.min_qty && (!next || quantity < next);
          return (
            <tr key={t.min_qty} className={clsx("border-t border-line", active && "bg-accent/15 font-semibold")}>
              <td className="num py-1.5 pl-1">
                {t.min_qty.toLocaleString()}
                {next ? `–${(next - 1).toLocaleString()}` : "+"}
              </td>
              <td className="num py-1.5 pr-1 text-right">{t.discount_pct ? `−${t.discount_pct}%` : "—"}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
