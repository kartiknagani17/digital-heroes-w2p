import type { Metadata } from "next";
import Link from "next/link";
import { DesignCard } from "@/components/design-card";
import { Empty, PageHeader } from "@/components/ui";
import type { PrintSpec } from "@/lib/design/types";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Saved designs" };

export default async function DesignsPage() {
  const { user } = await requireUser("/account/designs");
  const supabase = await createClient();
  const { data } = await supabase
    .from("designs")
    .select("id, name, config, document, variable_data, source, upload_name, approved_at, updated_at, products(name, slug, print_spec, product_materials(id, name, swatch))")
    .eq("user_id", user.id) // own designs only, even for admins
    .eq("is_saved", true)
    .order("updated_at", { ascending: false });
  const designs = data ?? [];
  return (
    <div>
      <PageHeader eyebrow="Account" title="Saved designs">
        <Link href="/products" className="btn btn-primary">New design</Link>
      </PageHeader>
      {designs.length === 0 ? (
        <Empty title="Nothing saved yet">
          <p className="max-w-sm text-sm text-muted">Every design you save — and every approved proof — is stored here for fast repeat orders.</p>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {designs.map((d) => {
            const prod = d.products as unknown as { name: string; slug: string; print_spec: PrintSpec; product_materials: { id: string; name: string; swatch: string }[] };
            const c = d.config as { widthMm: number; heightMm: number; quantity: number; shape: string; materialId: string };
            const mat = prod.product_materials.find((m) => m.id === c.materialId);
            return (
              <DesignCard
                key={d.id}
                design={{
                  id: d.id,
                  name: d.name,
                  document: d.document,
                  source: d.source,
                  upload_name: d.upload_name,
                  approved: Boolean(d.approved_at),
                  updated_at: d.updated_at,
                  rows: d.variable_data?.rows?.length ?? 0,
                  firstRow: d.variable_data?.rows?.[0] ?? null,
                }}
                product={{ name: prod.name, slug: prod.slug, spec: prod.print_spec }}
                summary={`${c.widthMm}×${c.heightMm} mm · ${c.shape} · ${mat?.name ?? ""} · qty ${c.quantity.toLocaleString()}`}
                swatch={mat?.swatch ?? null}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
