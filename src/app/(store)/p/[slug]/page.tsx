import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Configurator, type TemplateLite } from "@/components/configurator";
import { DivisionIcon } from "@/components/icons";
import { getSession } from "@/lib/auth";
import { getProductBySlug, getTemplates } from "@/lib/catalog/queries";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await getProductBySlug((await params).slug);
  return { title: p?.name ?? "Product", description: p?.summary ?? undefined };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [product, session] = await Promise.all([getProductBySlug(slug), getSession()]);
  if (!product || !product.active) notFound();
  const templates = (await getTemplates(product.id)) as TemplateLite[];
  const s = product.print_spec;

  const specs: [string, string][] = [
    ["Sizes", product.size_mode === "preset" ? `${product.size_presets.length} standard sizes` : `${product.min_width_mm}–${product.max_width_mm} × ${product.min_height_mm}–${product.max_height_mm} mm`],
    ["Colour", s.colourMode === "mono" ? (s.inks?.length ? s.inks.map((i) => i.name).join(" / ") : "Single colour") : "Full colour CMYK"],
    ["Bleed / safe zone", `${s.bleedMm} mm / ${s.safeMm} mm`],
    ["Output resolution", `${s.dpi} dpi`],
    ["Minimum order", product.min_qty.toLocaleString()],
    ["Turnaround", `${product.turnaround_days} working days after proof approval`],
  ];
  if (product.supports_variable_data) specs.push(["Variable data", "CSV merge — one artwork per row"]);
  if (s.mirror) specs.push(["Production", "Plate mirrored automatically"]);
  if (s.holes?.length) specs.push(["Fixing holes", `${s.holes.length} × Ø${s.holes[0].r * 2} mm (no-print zones)`]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <nav className="eyebrow mb-6 flex flex-wrap items-center gap-2">
        <Link href="/products" className="hover:text-fg">Products</Link>/
        <Link href={`/products/${product.division.slug}`} className="hover:text-fg">{product.division.name}</Link>/
        <span className="text-fg">{product.name}</span>
      </nav>
      <div className="mb-10 grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ background: product.division.accent ?? "#141412" }}>
            <DivisionIcon name={product.division.icon} className="h-3.5 w-3.5" /> {product.division.name}
          </div>
          <h1 className="display text-4xl sm:text-6xl">{product.name}</h1>
          <p className="mt-4 max-w-xl text-lg text-fg-2">{product.description}</p>
        </div>
        <dl className="grid grid-cols-2 gap-px self-end overflow-hidden rounded-2xl border border-line bg-line text-sm">
          {specs.map(([k, v]) => (
            <div key={k} className="bg-surface p-3">
              <dt className="font-mono text-[10px] uppercase tracking-widest text-muted">{k}</dt>
              <dd className="mt-0.5 font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <Configurator product={product} templates={templates} signedIn={Boolean(session.user)} userId={session.user?.id ?? null} />
    </div>
  );
}
