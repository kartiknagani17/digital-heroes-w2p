"use client";
import { FileText, Loader2, ShoppingCart, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteDesignAction, quoteDesignAction } from "@/app/actions/designs";
import type { DesignDoc, PrintSpec } from "@/lib/design/types";
import { OrderArtwork } from "./order-artwork";
import { fmtDate } from "./ui";

export function DesignCard({
  design,
  product,
  summary,
  swatch,
}: {
  design: { id: string; name: string; document: DesignDoc | null; source: string; upload_name: string | null; approved: boolean; updated_at: string; rows: number; firstRow: Record<string, string> | null };
  product: { name: string; slug: string; spec: PrintSpec };
  summary: string;
  swatch: string | null;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="card lift flex flex-col overflow-hidden">
      <div className="dotgrid grid aspect-[4/3] place-items-center bg-surface-2/50 p-6">
        {design.document ? (
          <div className="aspect-square w-full max-w-56">
            <OrderArtwork doc={design.document} spec={product.spec} row={design.firstRow} swatch={swatch} />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-sm text-muted">
            <FileText size={40} strokeWidth={1.2} /> {design.upload_name}
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="font-semibold">{design.name}</div>
          {design.approved && <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-700">approved</span>}
        </div>
        <div className="text-xs text-muted">{product.name}</div>
        <div className="font-mono text-[11px] text-muted">{summary}{design.rows ? ` · CSV ${design.rows} rows` : ""}</div>
        <div className="font-mono text-[11px] text-muted">Updated {fmtDate(design.updated_at)}</div>
        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          <button
            className="btn btn-sm btn-primary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await quoteDesignAction(design.id);
                if (!r.ok) setError(r.error);
                else router.push(`/checkout/${r.orderId}`);
              })
            }
          >
            {pending ? <Loader2 size={14} className="animate-spin" /> : <ShoppingCart size={14} />} Order
          </button>
          {design.source === "designer" && (
            <Link href={`/design/${product.slug}?design=${design.id}`} className="btn btn-sm btn-ghost">
              Edit
            </Link>
          )}
          <button
            className="btn btn-sm ml-auto text-muted hover:text-bad"
            aria-label="Remove design"
            onClick={() =>
              confirm("Remove this design from your saved designs?") &&
              start(async () => {
                await deleteDesignAction(design.id);
                router.refresh();
              })
            }
          >
            <Trash2 size={14} />
          </button>
        </div>
        {error && <p className="mt-2 text-xs text-bad">{error}</p>}
      </div>
    </div>
  );
}
