import { syncStripePayment } from "@/lib/payments";
import { requireAdmin } from "@/lib/auth";
import { Download, FileArchive, FileImage, FileText, Lock, Scissors } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JobActions } from "@/components/admin/job-actions";
import { OrderArtwork } from "@/components/order-artwork";
import { PipelineTrack } from "@/components/pipeline-track";
import { ProofViewer, type ProofLite } from "@/components/proof-viewer";
import { fmtDate, Notice, StatusBadge } from "@/components/ui";
import { STATUS_META } from "@/lib/orders/pipeline";
import { getOrderAsAdmin, signedArtworkUrl } from "@/lib/orders/queries";
import { formatMoney, formatUnit } from "@/lib/pricing";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Job" };
export const maxDuration = 300; // regeneration runs the print engine (bulk CSV jobs)

const KIND: Record<string, { label: string; icon: typeof FileText }> = {
  print_pdf: { label: "Print PDF (bleed + marks)", icon: FileText },
  print_png: { label: "Print PNG", icon: FileImage },
  merged_pdf: { label: "Merged PDF — all rows", icon: FileText },
  bundle_zip: { label: "ZIP — one file per row + manifest", icon: FileArchive },
  manifest_csv: { label: "Merge manifest (CSV)", icon: FileText },
  row_pdf: { label: "Row PDF", icon: FileText },
  row_png: { label: "Row PNG", icon: FileImage },
  cutline_svg: { label: "Cut contour / dieline (SVG)", icon: Scissors },
  source: { label: "Customer source file", icon: FileText },
};

export default async function AdminJob({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin(); // defence in depth: never rely on the layout alone
  const { id } = await params;
  let order = await getOrderAsAdmin(id);
  if (!order) notFound();
  if ((await syncStripePayment(order)) === "paid") order = (await getOrderAsAdmin(id))!;
  const db = adminClient();
  const { data: files } = await db.from("print_files").select("*").eq("order_id", id).order("kind").order("row_index", { nullsFirst: true });
  const item = order.items[0];
  const latest = order.proofs[0];
  const designUpload = order.design?.upload_path ? await signedArtworkUrl(order.design.upload_path, db) : null;
  const proofs: ProofLite[] = await Promise.all(
    order.proofs.map(async (p) => ({
      id: p.id,
      version: p.version,
      status: p.status,
      document: p.document,
      variable_data: p.variable_data,
      upload_url: p.upload_path ? await signedArtworkUrl(p.upload_path, db) : null,
      upload_name: p.upload_path ? p.upload_path.split("/").pop()!.replace(/^[0-9a-f-]{36}-|^\d+-/, "") : null, // strip the storage id prefix
      upload_mime: p.upload_path ? (/\.(png|jpe?g)$/i.test(p.upload_path) ? "image/png" : /\.svg$/i.test(p.upload_path) ? "image/svg+xml" : "application/pdf") : null,
      note: p.note,
      created_at: p.created_at,
    })),
  );
  const primary = (files ?? []).filter((f) => !["row_pdf", "row_png"].includes(f.kind));
  const rowFiles = (files ?? []).filter((f) => ["row_pdf", "row_png"].includes(f.kind));
  const hasApproved = order.proofs.some((p) => p.status === "approved");
  const canIssueProof = order.payment_status === "paid" && ["order", "artwork", "proof"].includes(order.status);
  const spec = item.product_snapshot.print_spec;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/admin/jobs" className="eyebrow hover:text-fg">← Job pipeline</Link>
          <h1 className="display mt-2 text-3xl sm:text-4xl">{order.order_number}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            <StatusBadge status={order.status} /> created {fmtDate(order.created_at, true)}
            {order.reorder_of && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs">Reorder</span>}
          </div>
        </div>
        <a href={`/api/orders/${order.id}/invoice`} className="btn btn-ghost">
          <Download size={16} /> Invoice PDF
        </a>
      </div>

      <div className="card p-5"><PipelineTrack status={order.status} events={order.events} /></div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          {/* production files */}
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
              <h2 className="font-semibold">Production files</h2>
              {order.files_ready ? (
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700">Ready for production</span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted"><Lock size={12} /> Locked until proof approval</span>
              )}
            </div>
            {primary.length > 0 ? (
              <ul className="divide-y divide-line border-t border-line">
                {primary.map((f) => {
                  const k = KIND[f.kind] ?? { label: f.kind, icon: FileText };
                  const Icon = k.icon;
                  return (
                    <li key={f.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                      <Icon size={18} className="text-muted" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-xs font-semibold">{f.file_name}</div>
                        <div className="text-xs text-muted">
                          {k.label} · {(f.bytes / 1024).toFixed(0)} KB{f.meta?.dpi ? ` · ${f.meta.dpi} dpi` : ""}{f.meta?.pages ? ` · ${f.meta.pages} pages` : ""}
                        </div>
                      </div>
                      <a href={`/api/admin/files/${f.id}`} className="btn btn-sm btn-dark"><Download size={14} /> Download</a>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="border-t border-line px-5 py-4 text-sm text-muted">Files are generated automatically on the server the moment the customer approves a proof.</p>
            )}
            {rowFiles.length > 0 && (
              <details className="border-t border-line px-5 py-3 text-sm">
                <summary className="cursor-pointer font-semibold">Per-row artwork ({rowFiles.length} files)</summary>
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  {rowFiles.map((f) => (
                    <li key={f.id}>
                      <a href={`/api/admin/files/${f.id}`} className="font-mono text-xs hover:text-accent">
                        {f.file_name}
                      </a>
                      {f.meta?.row && <span className="ml-2 text-xs text-muted">{Object.values(f.meta.row as Record<string, string>).join(" · ")}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className="border-t border-line bg-surface-2/50 px-5 py-2 font-mono text-[11px] text-muted">
              {spec.bleedMm} mm bleed · {spec.safeMm} mm safe · {spec.dpi} dpi · {spec.colourMode === "mono" ? "single ink" : "CMYK"}
              {spec.mirror ? " · mirrored" : ""}{spec.cutLine ? " · cut contour" : ""}{spec.holes?.length ? ` · ${spec.holes.length} holes` : ""}
            </div>
          </section>

          {/* proofs */}
          <section className="space-y-3">
            <h2 className="display text-2xl">Artwork & proofs</h2>
            {proofs.length ? (
              <ProofViewer proofs={proofs} spec={spec} swatch={item.product_snapshot.material_swatch} />
            ) : order.design?.upload_path ? (
              <>
                <Notice>
                  Customer uploaded <b>{order.design.upload_name}</b>.{" "}
                  {designUpload && <a href={designUpload} target="_blank" rel="noreferrer" className="font-semibold underline">Open file</a>} — check it, then issue proof v1.
                </Notice>
                {/* prepress check needs to see the file, not just a link */}
                <div className="card grid min-h-64 place-items-center p-6">
                  <OrderArtwork doc={null} spec={spec} upload={{ url: designUpload, name: order.design.upload_name ?? "Artwork", mime: order.design.upload_mime }} />
                </div>
              </>
            ) : (
              <Notice>No proof yet{order.payment_status !== "paid" ? " — awaiting payment" : ""}.</Notice>
            )}
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="mb-3 font-semibold">Approval log</h2>
              {order.proofEvents.length === 0 ? (
                <p className="text-sm text-muted">No proof activity.</p>
              ) : (
                <ol className="space-y-3 text-sm">
                  {order.proofEvents.map((e) => (
                    <li key={e.id} className="border-l-2 border-line pl-3">
                      <div className="font-semibold">v{e.version} · {e.action.replace("_", " ")}</div>
                      <div className="font-mono text-[11px] text-muted">
                        {fmtDate(e.created_at, true)} · {e.actor_email ?? e.actor_role}{e.ip ? ` · ${e.ip}` : ""}
                      </div>
                      {e.note && <div className="mt-0.5 text-xs">“{e.note}”</div>}
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <section className="card p-5">
              <h2 className="mb-3 font-semibold">Status history</h2>
              <ol className="space-y-3 text-sm">
                {order.events.map((e) => (
                  <li key={e.id} className="border-l-2 border-line pl-3">
                    <div className="font-semibold">
                      {e.from_status ? `${STATUS_META[e.from_status].label} → ` : ""}{STATUS_META[e.to_status].label}
                    </div>
                    <div className="font-mono text-[11px] text-muted">{fmtDate(e.created_at, true)} · {e.actor_label}</div>
                    {e.note && <div className="mt-0.5 text-xs text-fg-2">{e.note}</div>}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>

        <aside className="space-y-4">
          <div className="card divide-y divide-line text-sm">
            <div className="px-4 py-3">
              <div className="eyebrow">Customer</div>
              <div className="mt-1 font-semibold">{order.customer?.full_name || "—"}</div>
              <div className="text-xs text-muted">{order.customer?.company}</div>
              <a href={`mailto:${order.customer?.email}`} className="text-xs underline">{order.customer?.email}</a>
              {order.customer?.phone && <div className="text-xs">{order.customer.phone}</div>}
            </div>
            {[
              ["Product", `${item.product_snapshot.name}`],
              ["Size", `${item.config.widthMm} × ${item.config.heightMm} mm · ${item.config.shape}`],
              ["Material", item.product_snapshot.material],
              ["Quantity", `${item.quantity.toLocaleString()}${order.design?.variable_data?.rows?.length ? ` (${order.design.variable_data.rows.length} CSV rows × ${item.config.copiesPerRow ?? 1})` : ""}`],
              ["Artwork", item.artwork_source],
              ["Unit ex. VAT", formatUnit(item.unit_price_ex_vat)],
              ["Total inc. VAT", formatMoney(order.total_inc_vat)],
              ["Payment", order.payment_status === "paid" ? `${order.payment_provider} · ${fmtDate(order.paid_at, true)}` : "unpaid"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 px-4 py-2">
                <span className="text-muted">{k}</span>
                <span className="text-right font-medium">{v}</span>
              </div>
            ))}
          </div>
          <JobActions
            orderId={order.id}
            status={order.status}
            pendingProofVersion={latest?.status === "pending" ? latest.version : null}
            canIssueProof={canIssueProof}
            hasApproved={hasApproved}
            adminNote={order.admin_note}
          />
        </aside>
      </div>
    </div>
  );
}
