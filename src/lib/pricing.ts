/**
 * Pricing engine — a pure function shared by the live calculator (client) and
 * order creation (server). The server ALWAYS recomputes from catalogue data;
 * client-side numbers are display only.
 *
 *   area            = W × H (cm²)
 *   unit list price = max(minUnit, baseUnit + area × ratePerCm2) × material × shape
 *   volume discount = highest tier with min_qty ≤ quantity (automatic)
 *   line ex VAT     = round2(unit net × qty) + setupFee
 *   VAT             = round2(line ex VAT × vatRate)        (prices shown VAT-inclusive)
 */
import type { PriceTier, PricingParams, ProductConfig } from "./catalog/types";

export const DEFAULT_VAT_RATE = 0.2;
export const CURRENCY = "GBP";

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

export interface PriceInput {
  pricing: PricingParams;
  tiers: PriceTier[];
  materialMultiplier: number;
  config: Pick<ProductConfig, "widthMm" | "heightMm" | "shape" | "quantity">;
  vatRate?: number;
}

export interface PriceBreakdown {
  quantity: number;
  areaCm2: number;
  unitList: number; // ex VAT, before discount
  discountPct: number;
  unitNet: number; // ex VAT, after discount
  setupFee: number;
  listSubtotal: number; // ex VAT before discount (incl. setup)
  discountAmount: number;
  subtotalExVat: number;
  vatRate: number;
  vat: number;
  totalIncVat: number;
  unitIncVat: number; // effective per unit incl. VAT & setup share
  nextTier: { minQty: number; discountPct: number; unitsAway: number } | null;
}

export function tierFor(tiers: PriceTier[], qty: number): PriceTier | null {
  return [...tiers].sort((a, b) => b.min_qty - a.min_qty).find((t) => qty >= t.min_qty) ?? null;
}

export function calculatePrice(input: PriceInput): PriceBreakdown {
  const { pricing, tiers, materialMultiplier, config } = input;
  const vatRate = input.vatRate ?? DEFAULT_VAT_RATE;
  const qty = Math.max(1, Math.floor(config.quantity));
  const areaCm2 = (config.widthMm * config.heightMm) / 100;
  const shapeMult = config.shape === "circle" || config.shape === "oval" ? (pricing.shapeSurcharge ?? 1) : 1;

  const unitList = round4(Math.max(pricing.minUnit, pricing.baseUnit + areaCm2 * pricing.ratePerCm2) * materialMultiplier * shapeMult);
  const tier = tierFor(tiers, qty);
  const discountPct = tier ? Number(tier.discount_pct) : 0;
  const unitNet = round4(unitList * (1 - discountPct / 100));

  const setupFee = round2(pricing.setupFee || 0);
  const listSubtotal = round2(unitList * qty) + setupFee;
  const subtotalExVat = round2(round2(unitNet * qty) + setupFee);
  const discountAmount = round2(listSubtotal - subtotalExVat);
  const vat = round2(subtotalExVat * vatRate);
  const totalIncVat = round2(subtotalExVat + vat);

  const upcoming = [...tiers].sort((a, b) => a.min_qty - b.min_qty).find((t) => t.min_qty > qty && Number(t.discount_pct) > discountPct);

  return {
    quantity: qty,
    areaCm2: round2(areaCm2),
    unitList,
    discountPct,
    unitNet,
    setupFee,
    listSubtotal: round2(listSubtotal),
    discountAmount,
    subtotalExVat,
    vatRate,
    vat,
    totalIncVat,
    unitIncVat: round4(totalIncVat / qty),
    nextTier: upcoming ? { minQty: upcoming.min_qty, discountPct: Number(upcoming.discount_pct), unitsAway: upcoming.min_qty - qty } : null,
  };
}

export function formatMoney(n: number, currency = CURRENCY) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency, minimumFractionDigits: 2 }).format(n);
}

/** Unit prices can be fractions of a penny — show 3 dp when below £1. */
export function formatUnit(n: number, currency = CURRENCY) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: n < 1 ? 3 : 2,
    maximumFractionDigits: n < 1 ? 3 : 2,
  }).format(n);
}
