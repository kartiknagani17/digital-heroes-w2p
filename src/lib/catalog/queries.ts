import "server-only";
import { createClient } from "../supabase/server";
import type { Division, Material, PriceTier, Product, ProductFull } from "./types";

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

/** Postgres numerics arrive as strings — normalise once at the edge. */
export function normaliseProduct(p: Record<string, unknown>): Product {
  return {
    ...(p as unknown as Product),
    min_width_mm: num(p.min_width_mm),
    max_width_mm: num(p.max_width_mm),
    min_height_mm: num(p.min_height_mm),
    max_height_mm: num(p.max_height_mm),
    default_width_mm: num(p.default_width_mm),
    default_height_mm: num(p.default_height_mm),
  };
}

export function normaliseMaterial(m: Record<string, unknown>): Material {
  return { ...(m as unknown as Material), price_multiplier: num(m.price_multiplier) };
}

export function normaliseTier(t: Record<string, unknown>): PriceTier {
  return { ...(t as unknown as PriceTier), min_qty: num(t.min_qty), discount_pct: num(t.discount_pct) };
}

export async function getDivisions(): Promise<Division[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("divisions").select("*").eq("active", true).order("sort");
  return (data ?? []) as Division[];
}

const FULL_SELECT = "*, division:divisions(*), materials:product_materials(*), tiers:price_tiers(*)";

function toFull(row: Record<string, unknown>): ProductFull {
  const p = normaliseProduct(row);
  return {
    ...p,
    division: row.division as Division,
    materials: ((row.materials as Record<string, unknown>[]) ?? [])
      .map(normaliseMaterial)
      .filter((m) => m.active)
      .sort((a, b) => a.sort - b.sort),
    tiers: ((row.tiers as Record<string, unknown>[]) ?? []).map(normaliseTier).sort((a, b) => a.min_qty - b.min_qty),
  };
}

export async function getProducts(): Promise<ProductFull[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("products").select(FULL_SELECT).eq("active", true).order("sort");
  return ((data ?? []) as Record<string, unknown>[]).map(toFull).sort((a, b) => a.division.sort - b.division.sort || a.sort - b.sort);
}

export async function getProductBySlug(slug: string): Promise<ProductFull | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("products").select(FULL_SELECT).eq("slug", slug).maybeSingle();
  return data ? toFull(data as Record<string, unknown>) : null;
}

export async function getProductById(id: string): Promise<ProductFull | null> {
  return getProductByIdWith(await createClient(), id);
}

/** Variant that takes an explicit client (e.g. the service-role client in server workflows). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getProductByIdWith(client: any, id: string): Promise<ProductFull | null> {
  const { data } = await client.from("products").select(FULL_SELECT).eq("id", id).maybeSingle();
  return data ? toFull(data as Record<string, unknown>) : null;
}

export async function getTemplates(productId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("templates")
    .select("id, name, description, document, is_default, sort")
    .eq("product_id", productId)
    .eq("active", true)
    .order("is_default", { ascending: false })
    .order("sort");
  return data ?? [];
}
