import type { Metadata } from "next";
import { PriceCalculator } from "@/components/price-calculator";
import { getProducts } from "@/lib/catalog/queries";

export const metadata: Metadata = { title: "Instant price calculator" };

export default async function CalculatorPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const [products, { p }] = await Promise.all([getProducts(), searchParams]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="eyebrow mb-2">Instant price calculator</div>
      <h1 className="display mb-3 text-4xl sm:text-6xl">Price it in seconds.</h1>
      <p className="mb-10 max-w-2xl text-lg text-fg-2">
        Pick a product, set the size, material and quantity. Per-unit pricing, automatic volume discounts and VAT-inclusive totals — no quote forms.
      </p>
      <PriceCalculator products={products} initialSlug={p} />
    </div>
  );
}
