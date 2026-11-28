"use client";
import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { ProductConfig, ProductFull } from "@/lib/catalog/types";
import { ConfigControls, initialConfig, PriceBox, TierTable } from "./config-controls";
import { DivisionIcon } from "./icons";

/** Live instant-price calculator across the whole catalogue. */
export function PriceCalculator({ products, initialSlug }: { products: ProductFull[]; initialSlug?: string }) {
  const [slug, setSlug] = useState(initialSlug ?? products[0]?.slug);
  const product = products.find((p) => p.slug === slug) ?? products[0];
  const [configs, setConfigs] = useState<Record<string, ProductConfig>>({});
  if (!product) return null;
  const config = configs[product.slug] ?? initialConfig(product);
  const setConfig = (c: ProductConfig) => setConfigs((m) => ({ ...m, [product.slug]: c }));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.2fr_1fr]">
      <div>
        <div className="eyebrow mb-3">1 · Product</div>
        <div className="grid gap-1.5">
          {products.map((p) => (
            <button
              key={p.slug}
              onClick={() => setSlug(p.slug)}
              className={clsx(
                "flex items-center gap-3 rounded-xl border-[1.5px] px-3 py-2.5 text-left text-sm transition",
                p.slug === product.slug ? "border-fg bg-surface-2 shadow-sm" : "border-transparent hover:bg-surface-2/60",
              )}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: p.division.accent ?? "#141412" }}>
                <DivisionIcon name={p.division.icon} className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold">{p.name}</span>
                <span className="block truncate text-xs text-muted">{p.division.name}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="eyebrow mb-3">2 · Options</div>
        <ConfigControls product={product} config={config} onChange={setConfig} compact />
      </div>
      <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <div className="eyebrow">3 · Instant price</div>
        <PriceBox product={product} config={config} dark />
        <Link
          href={`/design/${product.slug}?${new URLSearchParams({ w: String(config.widthMm), h: String(config.heightMm), shape: config.shape, material: config.materialId, qty: String(config.quantity) })}`}
          className="btn btn-primary w-full py-3.5"
        >
          Design this now <ArrowRight size={16} />
        </Link>
        <div className="card p-4">
          <div className="eyebrow mb-2">Volume breaks</div>
          <TierTable product={product} quantity={config.quantity} />
        </div>
      </div>
    </div>
  );
}
