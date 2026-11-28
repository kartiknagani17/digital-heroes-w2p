"use client";
import clsx from "clsx";
import { useState } from "react";
import type { DesignDoc, PrintSpec, VariableData } from "@/lib/design/types";
import { OrderArtwork } from "./order-artwork";
import { ProofBadge, fmtDate } from "./ui";

export interface ProofLite {
  id: string;
  version: number;
  status: string;
  document: DesignDoc | null;
  variable_data: VariableData | null;
  upload_url: string | null;
  upload_name: string | null;
  upload_mime: string | null;
  note: string | null;
  created_at: string;
}

/** Version-aware proof viewer: switch between v1, v2 … and step through CSV rows. */
export function ProofViewer({ proofs, spec, swatch }: { proofs: ProofLite[]; spec: PrintSpec; swatch?: string | null }) {
  const [sel, setSel] = useState(proofs[0]?.id);
  const [row, setRow] = useState(0);
  const [view, setView] = useState<"mockup" | "print">("mockup");
  const p = proofs.find((x) => x.id === sel) ?? proofs[0];
  if (!p) return null;
  const rows = p.variable_data?.rows ?? [];

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-2/60 px-4 py-3">
        {proofs.map((x) => (
          <button key={x.id} onClick={() => { setSel(x.id); setRow(0); }} className={clsx("rounded-full transition", sel === x.id ? "ring-2 ring-fg ring-offset-2" : "opacity-70 hover:opacity-100")}>
            <ProofBadge status={x.status} version={x.version} />
          </button>
        ))}
        {p.document && (
          <div className="ml-auto flex rounded-full bg-surface-2 p-0.5 text-xs font-semibold">
            {(["mockup", "print"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} className={clsx("rounded-full px-3 py-1", view === v ? "bg-fg text-bg" : "text-muted")}>
                {v === "mockup" ? "In position" : "Print layout"}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="dotgrid grid min-h-80 place-items-center p-6 sm:p-12">
        <div className={clsx("w-full", view === "mockup" && p.document ? "aspect-square max-w-lg" : "max-w-2xl")}>
          <OrderArtwork
            doc={p.document}
            spec={spec}
            row={rows[row] ?? null}
            swatch={swatch}
            guides={view === "print"}
            upload={p.upload_url || p.upload_name ? { url: p.upload_url, name: p.upload_name ?? "Artwork file", mime: p.upload_mime } : null}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
        <span className="text-muted">
          Issued {fmtDate(p.created_at, true)}
          {p.note ? ` · ${p.note}` : ""}
        </span>
        {rows.length > 0 && (
          <span className="flex items-center gap-2">
            <button className="rounded-full border border-line px-2.5 py-0.5" onClick={() => setRow((r) => Math.max(0, r - 1))}>‹</button>
            <span className="num font-mono text-xs">Row {row + 1} / {rows.length}</span>
            <button className="rounded-full border border-line px-2.5 py-0.5" onClick={() => setRow((r) => Math.min(rows.length - 1, r + 1))}>›</button>
          </span>
        )}
      </div>
    </div>
  );
}
