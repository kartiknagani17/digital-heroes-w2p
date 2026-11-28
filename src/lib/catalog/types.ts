import type { PrintSpec, ShapeKind } from "../design/types";

export interface Division {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  accent: string | null;
  icon: string | null;
  sort: number;
  active: boolean;
}

export interface PricingParams {
  /** One-off origination / setup charge per line (ex VAT). */
  setupFee: number;
  /** Fixed per-unit handling cost (ex VAT). */
  baseUnit: number;
  /** Variable cost per square centimetre of trim area (ex VAT). */
  ratePerCm2: number;
  /** Floor for the per-unit price before discounts (ex VAT). */
  minUnit: number;
  /** Multiplier for non-rectangular cutting (e.g. 1.05 for circle/oval). */
  shapeSurcharge?: number;
}

export interface SizePreset {
  label: string;
  widthMm: number;
  heightMm: number;
  shape?: ShapeKind;
}

export interface Material {
  id: string;
  product_id: string;
  name: string;
  description: string | null;
  price_multiplier: number;
  swatch: string | null;
  sort: number;
  active: boolean;
}

export interface PriceTier {
  id?: string;
  product_id?: string;
  min_qty: number;
  discount_pct: number;
}

export interface Product {
  id: string;
  division_id: string;
  slug: string;
  name: string;
  summary: string | null;
  description: string | null;
  active: boolean;
  sort: number;
  size_mode: "custom" | "preset";
  min_width_mm: number;
  max_width_mm: number;
  min_height_mm: number;
  max_height_mm: number;
  default_width_mm: number;
  default_height_mm: number;
  size_presets: SizePreset[];
  shapes: ShapeKind[];
  min_qty: number;
  max_qty: number;
  pricing: PricingParams;
  print_spec: PrintSpec;
  supports_variable_data: boolean;
  turnaround_days: number;
}

/** Product joined with everything the configurator needs. */
export interface ProductFull extends Product {
  division: Division;
  materials: Material[];
  tiers: PriceTier[];
}

/** Customer configuration of a parameter-driven product. */
export interface ProductConfig {
  widthMm: number;
  heightMm: number;
  shape: ShapeKind;
  materialId: string;
  quantity: number;
  /** Variable-data jobs: copies printed per CSV row. */
  copiesPerRow?: number;
  presetLabel?: string;
}
