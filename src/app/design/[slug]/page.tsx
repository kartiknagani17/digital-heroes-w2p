import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Designer } from "@/components/designer/designer";
import { getSession } from "@/lib/auth";
import { initialConfig } from "@/lib/catalog/config";
import { getProductBySlug, getTemplates } from "@/lib/catalog/queries";
import type { ProductConfig } from "@/lib/catalog/types";
import { validateConfig } from "@/lib/catalog/validate";
import { buildInitialDoc } from "@/lib/design/factory";
import type { DesignDoc, ShapeKind, VariableData } from "@/lib/design/types";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Designer" };

type SP = Promise<Record<string, string | undefined>>;

export default async function DesignPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const [product, session] = await Promise.all([getProductBySlug(slug), getSession()]);
  if (!product || !product.active) notFound();
  const templates = (await getTemplates(product.id)) as { id: string; name: string; document: DesignDoc; is_default: boolean }[];

  let initial;
  if (sp.design && session.user) {
    // RLS ensures customers can only open their own designs
    const supabase = await createClient();
    const { data: design } = await supabase.from("designs").select("*").eq("id", sp.design).maybeSingle();
    if (!design || design.product_id !== product.id || !design.document) notFound();
    let config = design.config as ProductConfig;
    if (sp.revision) {
      // Revising a paid order: what was paid for (size, material, quantity) lives on
      // the order line, which may differ from the design if the quote was re-priced.
      const { data: item } = await supabase.from("order_items").select("config").eq("order_id", sp.revision).eq("design_id", design.id).maybeSingle();
      if (item?.config) config = item.config as ProductConfig;
    }
    initial = {
      designId: design.id as string,
      name: design.name as string,
      config: initialConfig(product, config),
      document: design.document as DesignDoc,
      variableData: (design.variable_data as VariableData | null) ?? null,
      templateId: design.template_id as string | null,
    };
  } else {
    const fromUrl: Partial<ProductConfig> = {
      widthMm: sp.w ? Number(sp.w) : undefined,
      heightMm: sp.h ? Number(sp.h) : undefined,
      shape: sp.shape as ShapeKind | undefined,
      materialId: sp.material,
      quantity: sp.qty ? Number(sp.qty) : undefined,
    };
    let config = initialConfig(product, fromUrl);
    if (!validateConfig(product, config).ok) config = initialConfig(product);
    const tpl = sp.template === "blank" ? null : (templates.find((t) => t.id === sp.template) ?? templates.find((t) => t.is_default) ?? templates[0] ?? null);
    initial = {
      designId: null,
      name: `${product.name} design`,
      config,
      document: buildInitialDoc(product.print_spec, config, tpl?.document ?? null),
      variableData: null,
      templateId: tpl?.id ?? null,
    };
  }

  return (
    <Designer
      product={product}
      initial={initial}
      signedIn={Boolean(session.user)}
      userId={session.user?.id ?? null}
      isAdmin={session.profile?.role === "admin"}
      revisionOrderId={sp.revision ?? null}
      templates={templates.map((t) => ({ id: t.id, name: t.name, document: t.document }))}
    />
  );
}
