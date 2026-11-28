import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { GalleryGrid } from "@/components/gallery-grid";
import { Bento, type BentoTile } from "@/components/home/bento";
import { Hero } from "@/components/home/hero";
import { Marquee } from "@/components/home/marquee";
import { Process } from "@/components/home/process";
import { CountUp, Magnetic, Reveal } from "@/components/motion/primitives";
import { PriceCalculator } from "@/components/price-calculator";
import { fromPrice } from "@/components/product-hub";
import { getDivisions, getProducts, getTemplates } from "@/lib/catalog/queries";
import { reflowDoc } from "@/lib/design/factory";
import { renderDocSvg } from "@/lib/design/server-render";
import type { DesignDoc } from "@/lib/design/types";
import { formatUnit } from "@/lib/pricing";

const SAMPLE = { number: "128", name: "Alex Morgan", category: "ELITE", award: "MOST IMPROVED", batch: "A-1027", best_before: "06/2028", distance: "50K" };

function SectionHead({ eyebrow, title, children, center }: { eyebrow: string; title: React.ReactNode; children?: React.ReactNode; center?: boolean }) {
  return (
    <Reveal className={center ? "mx-auto mb-12 max-w-3xl text-center" : "mb-12 max-w-3xl"}>
      <div className={`eyebrow mb-4 flex items-center gap-2 ${center ? "justify-center" : ""}`}>
        <span className="h-px w-6 bg-accent" />
        {eyebrow}
      </div>
      <h2 className="display text-4xl sm:text-6xl">{title}</h2>
      {children && <p className="mt-5 text-lg leading-relaxed text-muted">{children}</p>}
    </Reveal>
  );
}

export default async function Home() {
  const [divisions, products] = await Promise.all([getDivisions(), getProducts()]);
  const bibs = products.find((p) => p.slug === "race-bibs");
  const bibTemplate = bibs ? ((await getTemplates(bibs.id)) as { document: DesignDoc }[])[0] : null;

  const tiles: BentoTile[] = await Promise.all(
    divisions.map(async (d) => {
      const items = products.filter((p) => p.division_id === d.id);
      const lead = items[0];
      let svg: string | null = null;
      let aspect = 1;
      if (lead) {
        const t = ((await getTemplates(lead.id)) as { document: DesignDoc }[])[0];
        if (t) {
          const doc = reflowDoc(t.document, lead.default_width_mm, lead.default_height_mm, t.document.shape, lead.print_spec);
          svg = await renderDocSvg(doc, lead.print_spec, { row: SAMPLE, id: `b${d.slug}` });
          aspect = doc.widthMm / doc.heightMm;
        }
      }
      const from = fromPrice(items);
      return { slug: d.slug, name: d.name, tagline: d.tagline, accent: d.accent ?? "#4f46ff", icon: d.icon, count: items.length, from: from !== null ? `${formatUnit(from)}/unit` : null, svg, aspect };
    }),
  );

  return (
    <div>
      <Hero doc={bibTemplate?.document ?? null} spec={bibs?.print_spec ?? null} />

      <Marquee />

      {/* STATS */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-line bg-line md:grid-cols-4">
          {[
            { v: divisions.length, l: "print divisions", s: "" },
            { v: products.length, l: "parameter-driven products", s: "" },
            { v: 2000, l: "rows per CSV merge", s: "" },
            { v: 600, l: "dpi production output", s: "" },
          ].map((x, i) => (
            <Reveal key={x.l} delay={i * 0.08} className="bg-bg p-6 sm:p-8">
              <div className="display text-5xl sm:text-6xl">
                <CountUp value={x.v} />
                <span className="text-gradient">{x.s || "+"}</span>
              </div>
              <div className="mt-2 text-sm text-muted">{x.l}</div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* PRODUCT HUB */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHead eyebrow="The product hub" title={<>What are we <span className="text-gradient">making</span> today?</>}>
            Six divisions under one roof. Every product is configured, not picked from a list — any size, shape, material and quantity.
          </SectionHead>
          <Reveal className="mb-12">
            <Link href="/products" className="btn btn-ghost">
              All {products.length} products <ArrowRight size={16} />
            </Link>
          </Reveal>
        </div>
        <Bento tiles={tiles} />
      </section>

      {/* PROCESS */}
      <section className="relative mx-auto max-w-7xl px-4 py-28 sm:px-6">
        <SectionHead eyebrow="How it works" title={<>Quote to done, <br className="hidden sm:block" />on one screen.</>}>
          The same engine renders your proof and the printer&apos;s file — so what you approve is exactly what we print.
        </SectionHead>
        <Process />
      </section>

      {/* CALCULATOR */}
      <section id="price" className="relative overflow-hidden py-28">
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHead eyebrow="Instant price calculator" title={<>Real prices. <span className="text-gradient">Right now.</span></>}>
            Every option re-prices instantly. Volume discounts apply automatically and totals include VAT — no quote forms, no waiting.
          </SectionHead>
          <Reveal>
            <div className="card p-4 sm:p-8">
              <PriceCalculator products={products} />
            </div>
          </Reveal>
        </div>
      </section>

      {/* GALLERY */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHead eyebrow="Recent work" title="Fresh off the press.">
            Real jobs rendered by the same engine that produces our print files.
          </SectionHead>
          <Reveal className="mb-12">
            <Link href="/gallery" className="btn btn-ghost">
              Full gallery <ArrowRight size={16} />
            </Link>
          </Reveal>
        </div>
        <GalleryGrid limit={6} />
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6">
        <Reveal>
          <div className="relative overflow-hidden rounded-3xl border border-line bg-surface px-6 py-16 text-center sm:px-12">
            <div className="relative">
              <h2 className="display mx-auto max-w-3xl text-4xl sm:text-7xl">
                Your next run is <span className="text-gradient">one click</span> away.
              </h2>
              <p className="mx-auto mt-6 max-w-xl text-lg text-fg-2">
                Approved artwork is saved to your account. Reorder last season&apos;s bibs, labels or plates without redesigning a thing.
              </p>
              <div className="mt-10 flex flex-wrap justify-center gap-3">
                <Magnetic>
                  <Link href="/signup" className="btn btn-primary px-8 py-4 text-base">
                    Create a free account <ArrowRight size={18} />
                  </Link>
                </Magnetic>
                <Magnetic strength={0.25}>
                  <Link href="/products" className="btn btn-ghost px-8 py-4 text-base">
                    Browse products
                  </Link>
                </Magnetic>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
