import { syncStripePayment } from "@/lib/payments";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PayButton, QuantityEditor, SimulatedGateway } from "@/components/checkout-client";
import { OrderArtwork } from "@/components/order-artwork";
import { Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getProductById } from "@/lib/catalog/queries";
import { paymentsMode, stripeTestMode } from "@/lib/env";
import { getMyOrder, signedArtworkUrl } from "@/lib/orders/queries";
import { formatMoney, formatUnit } from "@/lib/pricing";

export const metadata: Metadata = { title: "Checkout" };
export const maxDuration = 300; // paying for a reorder auto-approves it and renders print files

export default async function CheckoutPage({ params, searchParams }: { params: Promise<{ orderId: string }>; searchParams: Promise<{ simulate?: string; cancelled?: string; payment?: string }> }) {
  const [{ orderId }, sp] = await Promise.all([params, searchParams]);
  await requireUser(`/checkout/${orderId}`);
  const order = await getMyOrder(orderId);
  if (!order) notFound();
  // a Stripe payment may have cleared since the customer left Stripe
  const sync = await syncStripePayment(order);
  if (sync === "paid") redirect(`/checkout/success?order=${orderId}`);
  if (order.payment_status === "paid" || order.status !== "quote") redirect(`/account/orders/${orderId}`);
  const item = order.items[0];
  const product = await getProductById(item.product_id);
  const p = item.pricing_breakdown;
  const mode = paymentsMode();
  const uploadUrl = order.design?.upload_path ? await signedArtworkUrl(order.design.upload_path) : null;
  const rows = order.design?.variable_data?.rows?.length ?? 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="eyebrow mb-2">Checkout · {order.order_number}</div>
      <h1 className="display mb-8 text-3xl sm:text-5xl">Review & pay</h1>
      {sp.cancelled && (
        <div className="mb-6">
          <Notice tone="warn">Payment was cancelled — your quote is saved. You can pay whenever you&apos;re ready.</Notice>
        </div>
      )}
      {sync === "pending" && (
        <div className="mb-6">
          <Notice tone="warn">
            Stripe has received your payment and is still clearing it. There&apos;s nothing more to pay — this page and your dashboard update automatically once Stripe confirms it.
          </Notice>
        </div>
      )}
      {sp.payment === "failed" && sync !== "pending" && (
        <div className="mb-6">
          <Notice tone="warn">The card payment didn&apos;t complete, so nothing was charged. Please try again — your quote is saved.</Notice>
        </div>
      )}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <div className="card dotgrid grid aspect-[4/3] place-items-center p-8 sm:p-12">
            <OrderArtwork
              doc={order.design?.document ?? null}
              spec={item.product_snapshot.print_spec}
              row={order.design?.variable_data?.rows?.[0] ?? null}
              upload={order.design?.upload_path ? { url: uploadUrl, name: order.design.upload_name ?? "Artwork", mime: order.design.upload_mime } : null}
              swatch={item.product_snapshot.material_swatch}
            />
          </div>
          <div className="card divide-y divide-line">
            {[
              ["Product", `${item.product_snapshot.name} · ${item.product_snapshot.division}`],
              ["Size", `${item.config.widthMm} × ${item.config.heightMm} mm · ${item.config.shape}`],
              ["Material", item.product_snapshot.material],
              ["Artwork", item.artwork_source === "designer" ? `Online designer${rows ? ` · CSV merge, ${rows} rows` : ""}` : `Uploaded file · ${order.design?.upload_name ?? ""}`],
              ["Turnaround", `${item.product_snapshot.turnaround_days} working days after proof approval`],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm">
                <span className="text-muted">{k}</span>
                <span className="font-medium">{v}</span>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
              <span className="text-muted">Quantity</span>
              <QuantityEditor orderId={order.id} quantity={item.quantity} min={product?.min_qty ?? 1} max={product?.max_qty ?? 100000} locked={rows > 0} />
            </div>
          </div>
          {order.reorder_of && <Notice tone="ok">Reorder of previously approved artwork — it skips proofing and goes straight to production after payment.</Notice>}
        </div>

        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl glow-border bg-surface-2 p-6 text-fg">
            <div className="eyebrow text-muted!">Order total</div>
            <div className="display num mt-1 text-5xl">{formatMoney(order.total_inc_vat)}</div>
            <dl className="mt-5 grid grid-cols-2 gap-y-2 text-sm text-fg/75">
              <dt>Unit price ex. VAT</dt>
              <dd className="num text-right">{formatUnit(p.unitNet)}</dd>
              {p.discountPct > 0 && (
                <>
                  <dt>Volume discount</dt>
                  <dd className="num text-right text-emerald-700">−{p.discountPct}% ({formatMoney(p.discountAmount)})</dd>
                </>
              )}
              {p.setupFee > 0 && (
                <>
                  <dt>Setup</dt>
                  <dd className="num text-right">{formatMoney(p.setupFee)}</dd>
                </>
              )}
              <dt>Subtotal ex. VAT</dt>
              <dd className="num text-right">{formatMoney(order.subtotal_ex_vat)}</dd>
              <dt>VAT {Math.round(order.vat_rate * 100)}%</dt>
              <dd className="num text-right">{formatMoney(order.vat_amount)}</dd>
            </dl>
            <div className="mt-5 border-t border-black/15 pt-4 text-xs text-fg/50">Price confirmed — no surprises at checkout. Pay per order, no subscription.</div>
          </div>
          {sync === "pending" ? (
            <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-fg-2">Payment pending with Stripe — no further payment needed.</p>
          ) : sp.simulate && mode === "simulated" ? (
            <SimulatedGateway orderId={order.id} total={formatMoney(order.total_inc_vat)} />
          ) : (
            <PayButton orderId={order.id} mode={mode} testMode={stripeTestMode()} total={formatMoney(order.total_inc_vat)} />
          )}
          <ol className="card space-y-2 p-5 text-sm">
            <li className="eyebrow mb-1">What happens next</li>
            <li>1 · Payment confirmed — you&apos;ll get an email receipt.</li>
            {order.reorder_of ? (
              <>
                <li>2 · Your previously approved artwork goes straight to production — no new proof needed.</li>
                <li>3 · We print, finish and dispatch.</li>
              </>
            ) : item.artwork_source === "designer" ? (
              <>
                <li>2 · Proof v1 lands in your dashboard for approval.</li>
                <li>3 · Approve (or request changes) — files unlock only on approval.</li>
                <li>4 · We print, finish and dispatch.</li>
              </>
            ) : (
              <>
                <li>2 · Our studio checks your uploaded file and sends proof v1 for approval.</li>
                <li>3 · Approve (or request changes) — files unlock only on approval.</li>
                <li>4 · We print, finish and dispatch.</li>
              </>
            )}
          </ol>
          <Link href="/account" className="block text-center text-sm text-muted hover:text-fg">
            Save for later — it&apos;s in your dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
