/**
 * Configuration validation — shared by the configurator UI (inline errors) and
 * the server (authoritative). Returns a sanitised config plus any errors.
 */
import { matchesPreset } from "./config";
import type { ProductConfig, ProductFull } from "./types";

export interface ConfigCheck {
  ok: boolean;
  errors: string[];
  config: ProductConfig;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function validateConfig(product: ProductFull, input: Partial<ProductConfig>): ConfigCheck {
  const errors: string[] = [];
  const w = Number(input.widthMm);
  const h = Number(input.heightMm);
  const qty = Math.floor(Number(input.quantity));
  const shape = input.shape && product.shapes.includes(input.shape) ? input.shape : product.shapes[0];
  if (input.shape && !product.shapes.includes(input.shape)) errors.push(`Shape “${input.shape}” is not available for ${product.name}.`);

  if (!Number.isFinite(w) || !Number.isFinite(h)) errors.push("Enter a width and height.");
  const inW = (v: number) => v >= product.min_width_mm && v <= product.max_width_mm;
  const inH = (v: number) => v >= product.min_height_mm && v <= product.max_height_mm;
  // orientation is configurable: a size is valid as listed or rotated 90°
  const rotated = !(inW(w) && inH(h)) && inW(h) && inH(w);
  if (product.size_mode === "preset") {
    const preset = product.size_presets.find((p) => matchesPreset(p, w, h));
    if (!preset) errors.push("Choose one of the standard sizes for this product.");
  } else if (!rotated) {
    if (!inW(w)) errors.push(`Width must be ${product.min_width_mm}–${product.max_width_mm} mm.`);
    if (!inH(h)) errors.push(`Height must be ${product.min_height_mm}–${product.max_height_mm} mm.`);
  }
  const keepSize = rotated || (product.size_mode === "preset" && product.size_presets.some((p) => matchesPreset(p, w, h)));
  if ((shape === "circle") && Math.abs(w - h) > 0.01) errors.push("Circles need equal width and height.");

  const material = product.materials.find((m) => m.id === input.materialId);
  if (!material) errors.push("Choose a material.");

  if (!Number.isFinite(qty) || qty < product.min_qty) errors.push(`Minimum order is ${product.min_qty}.`);
  if (qty > product.max_qty) errors.push(`Maximum order is ${product.max_qty.toLocaleString()} — contact us for larger runs.`);

  const copies = Math.max(1, Math.floor(Number(input.copiesPerRow ?? 1)) || 1);

  return {
    ok: errors.length === 0,
    errors,
    config: {
      widthMm: !Number.isFinite(w) ? product.default_width_mm : keepSize ? w : clamp(w, product.min_width_mm, product.max_width_mm),
      heightMm: !Number.isFinite(h) ? product.default_height_mm : keepSize ? h : clamp(h, product.min_height_mm, product.max_height_mm),
      shape,
      materialId: material?.id ?? product.materials[0]?.id ?? "",
      quantity: Number.isFinite(qty) ? clamp(qty, product.min_qty, product.max_qty) : product.min_qty,
      copiesPerRow: copies,
      presetLabel: input.presetLabel,
    },
  };
}
