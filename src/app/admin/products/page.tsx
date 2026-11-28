import type { Metadata } from "next";
import Link from "next/link";
import { DivisionIcon } from "@/components/icons";
import { PageHeader } from "@/components/ui";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Products" };

export default async function AdminProducts() {
  const db = adminClient();
  const { data: divisions } = await db
    .from("divisions")
    .select("id, name, icon, accent, sort, products(id, slug, name, active, size_mode, min_qty, supports_variable_data, product_materials(id), price_tiers(id), templates(id))")
    .order("sort");
  return (
    <div>
      <PageHeader eyebrow="Production console" title="Products & templates" />
      <p className="mb-6 max-w-2xl text-sm text-muted">
        Each product is <b>parameter-driven</b>: one record covers every size, shape, material and quantity — no SKU per dimension. Add a new division or
        product by inserting rows; the storefront, configurator, designer and print engine pick it up with no code changes.
      </p>
      <div className="space-y-6">
        {(divisions ?? []).map((d) => (
          <section key={d.id}>
            <h2 className="mb-2 flex items-center gap-2 font-semibold">
              <span className="grid h-7 w-7 place-items-center rounded-lg text-white" style={{ background: d.accent ?? "#141412" }}>
                <DivisionIcon name={d.icon} className="h-4 w-4" />
              </span>
              {d.name}
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              {(d.products as { id: string; slug: string; name: string; active: boolean; size_mode: string; min_qty: number; supports_variable_data: boolean; product_materials: unknown[]; price_tiers: unknown[]; templates: unknown[] }[]).map((p) => (
                <Link key={p.id} href={`/admin/products/${p.id}`} className="card lift flex items-center justify-between gap-3 p-4">
                  <div>
                    <div className="font-semibold">{p.name}</div>
                    <div className="font-mono text-[11px] text-muted">
                      {p.size_mode} sizing · {p.product_materials.length} materials · {p.price_tiers.length} tiers · {p.templates.length} templates
                      {p.supports_variable_data ? " · CSV merge" : ""}
                    </div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${p.active ? "bg-emerald-500/15 text-emerald-700" : "bg-surface-2 text-muted"}`}>{p.active ? "live" : "hidden"}</span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
