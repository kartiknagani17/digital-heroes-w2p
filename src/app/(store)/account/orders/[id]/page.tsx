import { syncPayPalPayment } from "@/lib/payments";
import { FileDown, PenTool } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReorderButton } from "@/components/order-buttons";
import { PipelineTrack } from "@/components/pipeline-track";
import { ProofDecision } from "@/components/proof-review";
import { ProofViewer, type ProofLite } from "@/components/proof-viewer";
import { fmtDate, Notice, StatusBadge } from "@/components/ui";
import { getMyOrder, signedArtworkUrl } from "@/lib/orders/queries";
import { formatMoney, formatUnit } from "@/lib/pricing";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Order" };
export const maxDuration = 300; // approval triggers server-side print-file generation (bulk CSV jobs)

const ACTION_LABEL: Record<string, string> = { issued: "Proof issued", approved: "Approved", changes_requested: "Changes requested", superseded: "Superseded" };

export default async function OrderDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ revised?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  let order = await getMyOrder(id); // RLS: only the owner gets a row
  if (!order) notFound();
  if ((await syncPayPalPayment(order)) === "paid") order = (await getMyOrder(id))!;
  const item = order.items[0];
  const spec = item.product_snapshot.print_spec;
  const latest = order.proofs[0];

  // ownership is proven above, so studio-supplied proof files may be signed with the service client
  const proofs: ProofLite[] = await Promise.all(
    order.proofs.map(async (p) => ({
      id: p.id,
      version: p.version,
      status: p.status,
      document: p.document,
      variable_data: p.variable_data,
      upload_url: p.upload_path ? await signedArtworkUrl(p.upload_path, adminClient()) : null,
      upload_name: p.upload_path ? p.upload_path.split("/").pop()!.replace(/^[0-9a-f-]{36}-|^\d+-/, "") : null,
      upload_mime: p.upload_path ? (/\.(png|jpe?g)$/i.test(p.upload_path) ? "image/png" : /\.svg$/i.test(p.upload_path) ? "image/svg+xml" : "application/pdf") : null,
      note: p.note,
      created_at: p.created_at,
    })),
  );
  const pb = item.pricing_breakdown;
  const canRevise = order.status === "artwork" && latest?.status === "changes_requested" && item.artwork_source === "designer" && order.design?.document;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/account/orders" className="eyebrow hover:text-fg">← Orders</Link>
          <h1 className="display mt-2 text-3xl sm:text-4xl">{order.order_number}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            <StatusBadge status={order.status} customer /> placed {fmtDate(order.created_at)}
            {order.reorder_of && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs">Reorder</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/orders/${order.id}/invoice`} className="btn btn-ghost">
            <FileDown size={16} /> {order.payment_status === "paid" ? "Invoice / receipt" : "Quote PDF"}
          </a>
          {order.status === "quote" && <Link href={`/checkout/${order.id}`} className="btn btn-primary">Pay now</Link>}
          {["production", "completed"].includes(order.status) && <ReorderButton orderId={order.id} />}
        </div>
      </div>

      {sp.revised && latest?.status === "pending" && <Notice tone="ok">Revision submitted — a new proof version is ready below.</Notice>}

      <div className="card p-5 sm:p-6">
        <PipelineTrack status={order.status} events={order.events} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <h2 className="display text-2xl">Proofs</h2>
          {proofs.length ? (
            <ProofViewer proofs={proofs} spec={spec} swatch={item.product_snapshot.material_swatch} />
          ) : (
            <Notice>
              {order.status === "quote"
                ? "Your proof is created as soon as payment is confirmed."
                : "Our studio is checking your artwork and will issue proof v1 shortly — you'll get an email."}
            </Notice>
          )}
        </div>
        <div className="space-y-4">
          {latest?.status === "pending" && order.status === "proof" && <ProofDecision proofId={latest.id} orderId={order.id} version={latest.version} />}
          {latest?.status === "approved" && (
            <Notice tone="ok">
              Proof v{latest.version} approved {fmtDate(latest.decided_at, true)}. Production files have been generated from exactly this version.
            </Notice>
          )}
          {latest?.status === "changes_requested" && (
            <div className="card space-y-3 p-5">
              <div className="font-semibold">Changes requested on v{latest.version}</div>
              {canRevise ? (
                <>
                  <p className="text-sm text-muted">Edit the artwork yourself and submit it as v{latest.version + 1}, or wait for our studio to send a corrected proof.</p>
                  <Link href={`/design/${item.product_snapshot.slug}?design=${order.design!.id}&revision=${order.id}`} className="btn btn-primary w-full">
                    <PenTool size={16} /> Edit & resubmit
                  </Link>
                </>
              ) : (
                <p className="text-sm text-muted">Our studio is preparing v{latest.version + 1}. We&apos;ll email you when it&apos;s ready.</p>
              )}
            </div>
          )}

          <div className="card divide-y divide-line text-sm">
            <div className="px-5 py-3 font-semibold">Job details</div>
            {[
              ["Product", item.product_snapshot.name],
              ["Size", `${item.config.widthMm} × ${item.config.heightMm} mm · ${item.config.shape}`],
              ["Material", item.product_snapshot.material],
              ["Quantity", item.quantity.toLocaleString()],
              ["Unit price ex. VAT", formatUnit(item.unit_price_ex_vat)],
              ...(pb.discountPct ? [["Volume discount", `−${pb.discountPct}%`]] : []),
              ["Subtotal ex. VAT", formatMoney(order.subtotal_ex_vat)],
              [`VAT ${Math.round(order.vat_rate * 100)}%`, formatMoney(order.vat_amount)],
              ["Total", formatMoney(order.total_inc_vat)],
              ["Payment", order.payment_status === "paid" ? `Paid ${fmtDate(order.paid_at)}` : "Unpaid"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 px-5 py-2.5">
                <span className="text-muted">{k}</span>
                <span className="num text-right font-medium">{v}</span>
              </div>
            ))}
          </div>

          <div className="card p-5">
            <div className="mb-3 font-semibold">Approval log</div>
            {order.proofEvents.length === 0 ? (
              <p className="text-sm text-muted">No proof activity yet.</p>
            ) : (
              <ol className="space-y-3 text-sm">
                {order.proofEvents.map((e) => (
                  <li key={e.id} className="border-l-2 border-line pl-3">
                    <div className="font-semibold">
                      v{e.version} · {ACTION_LABEL[e.action] ?? e.action}
                    </div>
                    <div className="font-mono text-[11px] text-muted">
                      {fmtDate(e.created_at, true)} · {e.actor_email ?? e.actor_role}
                    </div>
                    {e.note && <div className="mt-0.5 text-xs text-fg-2">“{e.note}”</div>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
