import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MaterialsEditor, ProductForm, TemplateList, TiersEditor } from "@/components/admin/product-editors";
import { PageHeader } from "@/components/ui";
import { getProductByIdWith } from "@/lib/catalog/queries";
import type { DesignDoc } from "@/lib/design/types";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Edit product" };

export default async function AdminProduct({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin(); // defence in depth: never rely on the layout alone
  const { id } = await params;
  const db = adminClient();
  const product = await getProductByIdWith(db, id);
  if (!product) notFound();
  const [{ data: materials }, { data: templates }] = await Promise.all([
    db.from("product_materials").select("*").eq("product_id", id).order("sort"),
    db.from("templates").select("id, name, active, is_default, document").eq("product_id", id).order("sort"),
  ]);
  return (
    <div className="space-y-8">
      <PageHeader eyebrow={`Products · ${product.division.name}`} title={product.name}>
        <Link href={`/p/${product.slug}`} className="btn btn-ghost" target="_blank">View in store</Link>
      </PageHeader>
      <ProductForm product={product} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <MaterialsEditor productId={id} materials={(materials ?? []).map((m) => ({ ...m, price_multiplier: Number(m.price_multiplier) }))} />
        <TiersEditor productId={id} tiers={product.tiers.map((t) => ({ min_qty: t.min_qty, discount_pct: t.discount_pct }))} />
      </div>
      <TemplateList
        productId={id}
        productSlug={product.slug}
        spec={product.print_spec}
        templates={(templates ?? []) as { id: string; name: string; active: boolean; is_default: boolean; document: DesignDoc }[]}
      />
    </div>
  );
}
