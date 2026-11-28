import type { Metadata } from "next";
import Link from "next/link";
import { ProductHub } from "@/components/product-hub";
import { getDivisions, getProducts } from "@/lib/catalog/queries";

export const metadata: Metadata = { title: "Products", description: "Six print divisions: labels & stickers, race numbers, MTB boards, stamps, trophies and laser-cut work." };

export default async function ProductsPage() {
  const [divisions, products] = await Promise.all([getDivisions(), getProducts()]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="eyebrow mb-2">Products</div>
      <h1 className="display mb-3 text-4xl sm:text-6xl">Six divisions. One workflow.</h1>
      <p className="mb-10 max-w-2xl text-lg text-fg-2">Every product is configured, not picked from a list: choose any size within the limits, a shape and material, and the price updates instantly.</p>
      <ProductHub divisions={divisions} products={products} />
      <h2 className="display mb-4 mt-16 text-2xl">Every product</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((p) => (
          <Link key={p.id} href={`/p/${p.slug}`} className="card lift flex items-start gap-3 p-4">
            <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: p.division.accent ?? "#141412" }} />
            <span>
              <span className="block font-semibold">{p.name}</span>
              <span className="block text-sm text-muted">{p.summary}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
