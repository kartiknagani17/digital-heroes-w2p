import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GalleryGrid } from "@/components/gallery-grid";
import { DivisionIcon } from "@/components/icons";
import { Mockup } from "@/components/mockup";
import { fromPrice } from "@/components/product-hub";
import { getDivisions, getProducts, getTemplates } from "@/lib/catalog/queries";
import { reflowDoc } from "@/lib/design/factory";
import { renderDocSvg } from "@/lib/design/server-render";
import type { DesignDoc } from "@/lib/design/types";
import { formatUnit } from "@/lib/pricing";

const SAMPLE = { number: "128", name: "Alex Morgan", category: "ELITE", award: "MOST IMPROVED", batch: "A-1027", best_before: "06/2028", distance: "50K" };

export async function generateMetadata({ params }: { params: Promise<{ division: string }> }): Promise<Metadata> {
  const { division } = await params;
  const d = (await getDivisions()).find((x) => x.slug === division);
  return { title: d?.name ?? "Products", description: d?.description ?? undefined };
}

export default async function DivisionPage({ params }: { params: Promise<{ division: string }> }) {
  const { division: slug } = await params;
  const [divisions, all] = await Promise.all([getDivisions(), getProducts()]);
  const division = divisions.find((d) => d.slug === slug);
  if (!division) notFound();
  const products = all.filter((p) => p.division_id === division.id);
  const cards = await Promise.all(
    products.map(async (p) => {
      const t = ((await getTemplates(p.id)) as { document: DesignDoc }[])[0];
      const doc = t ? reflowDoc(t.document, p.default_width_mm, p.default_height_mm, t.document.shape, p.print_spec) : null;
      return { p, doc, svg: doc ? await renderDocSvg(doc, p.print_spec, { row: SAMPLE, id: `d${p.slug}` }) : null, from: fromPrice([p]) };
    }),
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <Link href="/products" className="eyebrow hover:text-fg">← All products</Link>
      <div className="mb-10 mt-4 flex flex-wrap items-end gap-5">
        <span className="grid h-16 w-16 place-items-center rounded-2xl text-white" style={{ background: division.accent ?? "#141412" }}>
          <DivisionIcon name={division.icon} className="h-8 w-8" />
        </span>
        <div>
          <h1 className="display text-4xl sm:text-6xl">{division.name}</h1>
          <p className="mt-2 max-w-2xl text-lg text-fg-2">{division.description}</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {cards.map(({ p, doc, svg, from }) => (
          <Link key={p.id} href={`/p/${p.slug}`} className="group card lift overflow-hidden">
            <div className="dotgrid grid aspect-[16/10] place-items-center bg-surface-2/50 p-10">
              {doc && svg && (
                <div className="w-full max-w-[70%] transition duration-500 group-hover:scale-[1.04]">
                  <Mockup svg={svg} spec={p.print_spec} shape={doc.shape} aspect={doc.widthMm / doc.heightMm} materialSwatch={p.materials[0]?.swatch} />
                </div>
              )}
            </div>
            <div className="flex items-end justify-between gap-4 p-5">
              <div>
                <h2 className="display text-2xl">{p.name}</h2>
                <p className="mt-1 text-sm text-muted">{p.summary}</p>
                <div className="mt-2 font-mono text-[11px] text-muted">
                  {p.size_mode === "preset" ? `${p.size_presets.length} sizes` : `${p.min_width_mm}–${p.max_width_mm} mm`} · {p.materials.length} materials · min {p.min_qty}
                  {p.supports_variable_data ? " · CSV merge" : ""}
                </div>
              </div>
              <div className="text-right">
                {from !== null && <div className="text-xs text-muted">from</div>}
                {from !== null && <div className="display num text-xl">{formatUnit(from)}</div>}
                <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-accent">
                  Configure <ArrowRight size={15} />
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>
      <h2 className="display mb-6 mt-16 text-3xl">Recent {division.name.toLowerCase()} work</h2>
      <GalleryGrid division={division.slug} />
    </div>
  );
}
