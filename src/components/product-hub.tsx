import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { Division, ProductFull } from "@/lib/catalog/types";
import { initialConfig } from "@/lib/catalog/config";
import { calculatePrice, formatUnit } from "@/lib/pricing";
import { DivisionIcon } from "./icons";

/** Cheapest effective per-unit price (inc. VAT) at each product's top volume tier. */
export function fromPrice(products: ProductFull[]) {
  let best = Infinity;
  for (const p of products) {
    const c = initialConfig(p);
    const qty = Math.max(p.min_qty, p.tiers.at(-1)?.min_qty ?? p.min_qty);
    const m = p.materials.reduce((a, b) => (b.price_multiplier < a.price_multiplier ? b : a), p.materials[0]);
    const price = calculatePrice({ pricing: p.pricing, tiers: p.tiers, materialMultiplier: m?.price_multiplier ?? 1, config: { ...c, quantity: qty } });
    best = Math.min(best, price.unitIncVat);
  }
  return Number.isFinite(best) ? best : null;
}

/** Product hub — six equal-weight tiles used as primary navigation. */
export function ProductHub({ divisions, products }: { divisions: Division[]; products: ProductFull[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {divisions.map((d, i) => {
        const items = products.filter((p) => p.division_id === d.id);
        const from = fromPrice(items);
        return (
          <Link
            key={d.id}
            href={`/products/${d.slug}`}
            className="group card lift relative flex aspect-[4/5] flex-col justify-between overflow-hidden p-4 sm:aspect-[5/4] sm:p-6 lg:aspect-[16/9]"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div
              className="absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-15 transition-transform duration-500 group-hover:scale-125"
              style={{ background: d.accent ?? "#141412" }}
            />
            <div className="flex items-start justify-between">
              <span className="grid h-11 w-11 place-items-center rounded-xl text-white shadow-sm" style={{ background: d.accent ?? "#141412" }}>
                <DivisionIcon name={d.icon} className="h-5 w-5" />
              </span>
              <ArrowUpRight className="text-muted transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-fg" size={20} />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-muted">0{i + 1} · {items.length} product{items.length === 1 ? "" : "s"}</div>
              <h3 className="display mt-1 text-lg sm:text-2xl">{d.name}</h3>
              <p className="mt-1 hidden text-sm text-muted sm:block">{d.tagline}</p>
              {from !== null && <div className="mt-2 text-xs font-semibold">from {formatUnit(from)} / unit</div>}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
