import { renderDocSvg } from "@/lib/design/server-render";
import type { DesignDoc, PrintSpec } from "@/lib/design/types";
import { createClient } from "@/lib/supabase/server";
import { Mockup } from "./mockup";

interface Item {
  id: string;
  title: string;
  caption: string | null;
  client: string | null;
  image_url: string | null;
  document: (DesignDoc & { _row?: Record<string, string> }) | null;
  product_slug: string | null;
  divisions: { slug: string; name: string; accent: string | null } | null;
}

/**
 * Gallery of real work by product family. Pieces are either photos uploaded by
 * staff, or real job artwork rendered live by the same print engine.
 */
export async function GalleryGrid({ division, limit }: { division?: string; limit?: number }) {
  const supabase = await createClient();
  // Filter by product family in the database (inner join), *before* the limit —
  // filtering afterwards would drop a family's pieces once the gallery grows.
  let galleryQuery = supabase
    .from("gallery_items")
    .select(`id, title, caption, client, image_url, document, product_slug, divisions${division ? "!inner" : ""}(slug, name, accent)`)
    .eq("active", true);
  if (division) galleryQuery = galleryQuery.eq("divisions.slug", division);
  const [{ data }, { data: products }] = await Promise.all([
    galleryQuery.order("sort").limit(limit ?? 60),
    supabase.from("products").select("slug, print_spec, product_materials(swatch, sort)"),
  ]);
  const specs = new Map((products ?? []).map((p) => [p.slug, { spec: p.print_spec as PrintSpec, swatch: (p.product_materials as { swatch: string; sort: number }[])?.sort((a, b) => a.sort - b.sort)[0]?.swatch }]));
  const items = (data ?? []) as unknown as Item[];

  const rendered = await Promise.all(
    items.map(async (i) => {
      const meta = i.product_slug ? specs.get(i.product_slug) : undefined;
      if (i.image_url || !i.document || !meta) return { ...i, svg: null as string | null, spec: meta?.spec, swatch: meta?.swatch };
      const svg = await renderDocSvg(i.document, meta.spec, { row: i.document._row ?? null, id: `g${i.id.slice(0, 6)}` });
      return { ...i, svg, spec: meta.spec, swatch: meta.swatch };
    }),
  );

  if (!rendered.length) return <p className="text-sm text-muted">No pieces in this family yet.</p>;
  return (
    <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 [&>*]:mb-4">
      {rendered.map((i) => (
        <figure key={i.id} className="card group break-inside-avoid overflow-hidden">
          {i.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={i.image_url} alt={i.title} loading="lazy" className="w-full object-cover transition duration-500 group-hover:scale-[1.02]" />
          ) : i.svg && i.document && i.spec ? (
            <div className="dotgrid grid aspect-[4/3] place-items-center bg-surface-2/60 p-8">
              <div className="w-full max-w-[85%] transition duration-500 group-hover:scale-[1.03]">
                <Mockup svg={i.svg} spec={i.spec} shape={i.document.shape} aspect={i.document.widthMm / i.document.heightMm} materialSwatch={i.swatch} />
              </div>
            </div>
          ) : null}
          <figcaption className="flex items-start justify-between gap-3 p-4">
            <div>
              <div className="font-semibold">{i.title}</div>
              <div className="text-xs text-muted">{[i.client, i.caption].filter(Boolean).join(" · ")}</div>
            </div>
            {i.divisions && (
              <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ background: i.divisions.accent ?? "#141412" }}>
                {i.divisions.name}
              </span>
            )}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
