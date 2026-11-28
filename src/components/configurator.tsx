"use client";
import clsx from "clsx";
import { ArrowRight, Check, Layers, PenTool, Upload } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { ProductConfig, ProductFull } from "@/lib/catalog/types";
import { validateConfig } from "@/lib/catalog/validate";
import { reflowDoc } from "@/lib/design/factory";
import type { DesignDoc } from "@/lib/design/types";
import { ConfigControls, initialConfig, PriceBox, TierTable } from "./config-controls";
import { DocPreview } from "./doc-preview";
import { Mockup } from "./mockup";
import { UploadPanel } from "./upload-panel";

export interface TemplateLite {
  id: string;
  name: string;
  description: string | null;
  document: DesignDoc;
}

const SAMPLE: Record<string, string> = { number: "128", name: "Alex Morgan", category: "ELITE", award: "MOST IMPROVED", batch: "A-1027", best_before: "06/2028", distance: "50K" };

export function Configurator({ product, templates, signedIn, userId }: { product: ProductFull; templates: TemplateLite[]; signedIn: boolean; userId: string | null }) {
  const [config, setConfig] = useState<ProductConfig>(() => initialConfig(product));
  const [templateId, setTemplateId] = useState<string | null>(templates[0]?.id ?? null);
  const [showUpload, setShowUpload] = useState(false);
  const valid = validateConfig(product, config).ok;
  const template = templates.find((t) => t.id === templateId) ?? null;
  const material = product.materials.find((m) => m.id === config.materialId);

  const previewDoc = useMemo(() => {
    if (!template || !valid) return null;
    return reflowDoc(template.document, config.widthMm, config.heightMm, config.shape, product.print_spec);
  }, [template, valid, config.widthMm, config.heightMm, config.shape, product.print_spec]);

  const designHref = `/design/${product.slug}?${new URLSearchParams({
    w: String(config.widthMm),
    h: String(config.heightMm),
    shape: config.shape,
    material: config.materialId,
    qty: String(config.quantity),
    ...(templateId ? { template: templateId } : {}),
  })}`;

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
      {/* PREVIEW */}
      <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        {/* minmax(0,1fr) column: the SVG preview must never widen the card past a phone screen */}
        <div className="card dotgrid crop relative grid aspect-square grid-cols-1 place-items-center overflow-hidden p-8 sm:p-14">
          {previewDoc ? (
            <Mockup spec={product.print_spec} shape={config.shape} aspect={config.widthMm / config.heightMm} materialSwatch={material?.swatch}>
              <DocPreview doc={previewDoc} spec={product.print_spec} row={product.supports_variable_data ? SAMPLE : null} />
            </Mockup>
          ) : (
            <div className="text-center text-sm text-muted">Adjust the options to see a live preview.</div>
          )}
          <div className="absolute bottom-3 left-3 rounded-full bg-surface-2/90 px-3 py-1 font-mono text-[11px] shadow-sm">
            {config.widthMm} × {config.heightMm} mm · {material?.name}
          </div>
          {product.print_spec.mirror && <div className="absolute bottom-3 right-3 rounded-full bg-fg px-3 py-1 font-mono text-[11px] text-bg">Auto-mirrored for production</div>}
        </div>
        {templates.length > 0 && (
          <div className="mt-4">
            <div className="eyebrow mb-2 flex items-center gap-2">
              <Layers size={13} /> Start from a template
            </div>
            <div className="flex gap-2 overflow-x-auto pb-2">
              {templates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTemplateId(t.id)}
                  className={clsx(
                    "relative w-36 shrink-0 rounded-xl border-[1.5px] bg-surface-2 p-2 text-left transition",
                    templateId === t.id ? "border-fg" : "border-line hover:border-black/40",
                  )}
                >
                  <div className="grid h-20 place-items-center">
                    <DocPreview doc={t.document} spec={product.print_spec} row={SAMPLE} className="max-h-20 w-full" />
                  </div>
                  <div className="mt-1.5 truncate text-xs font-semibold">{t.name}</div>
                  {templateId === t.id && (
                    <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-fg text-bg">
                      <Check size={12} />
                    </span>
                  )}
                </button>
              ))}
              <button
                onClick={() => setTemplateId(null)}
                className={clsx("w-36 shrink-0 rounded-xl border-[1.5px] border-dashed p-2 text-xs font-semibold", templateId === null ? "border-fg" : "border-line")}
              >
                <div className="grid h-20 place-items-center text-muted">Blank canvas</div>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* OPTIONS */}
      <div className="space-y-6">
        <ConfigControls product={product} config={config} onChange={setConfig} />
        <PriceBox product={product} config={config} dark />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Link href={designHref} aria-disabled={!valid} className={clsx("btn btn-primary py-3.5", !valid && "pointer-events-none opacity-50")}>
            <PenTool size={17} /> Design online <ArrowRight size={16} />
          </Link>
          <button className="btn btn-ghost py-3.5" onClick={() => setShowUpload((s) => !s)} disabled={!valid}>
            <Upload size={17} /> Upload artwork
          </button>
        </div>
        {showUpload && (
          <UploadPanel productId={product.id} config={config} signedIn={signedIn} userId={userId} configValid={valid} onClose={() => setShowUpload(false)} />
        )}
        <details className="card group p-5" open>
          <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
            Volume pricing <span className="font-mono text-xs text-muted group-open:hidden">show</span>
          </summary>
          <div className="mt-3">
            <TierTable product={product} quantity={config.quantity} />
          </div>
        </details>
      </div>
    </div>
  );
}
