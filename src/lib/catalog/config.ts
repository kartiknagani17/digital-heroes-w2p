import type { ShapeKind } from "../design/types";
import type { ProductConfig, ProductFull } from "./types";

/** Default configuration for a product, optionally overridden (URL params, saved designs). */
export function initialConfig(p: ProductFull, partial: Partial<ProductConfig> = {}): ProductConfig {
  const preset = p.size_mode === "preset" ? p.size_presets.find((s) => s.widthMm === p.default_width_mm && s.heightMm === p.default_height_mm) ?? p.size_presets[0] : null;
  const base: ProductConfig = {
    widthMm: preset?.widthMm ?? p.default_width_mm,
    heightMm: preset?.heightMm ?? p.default_height_mm,
    shape: (preset?.shape as ShapeKind) ?? p.shapes[0],
    materialId: p.materials[0]?.id ?? "",
    quantity: Math.max(p.min_qty, p.tiers[0]?.min_qty ?? p.min_qty),
    copiesPerRow: 1,
    presetLabel: preset?.label,
  };
  const merged = { ...base, ...Object.fromEntries(Object.entries(partial).filter(([, v]) => v !== undefined && v !== null && v !== "")) } as ProductConfig;
  if (!p.materials.some((m) => m.id === merged.materialId)) merged.materialId = base.materialId;
  if (!p.shapes.includes(merged.shape)) merged.shape = base.shape;
  return merged;
}
