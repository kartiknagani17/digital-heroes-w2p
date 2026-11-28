import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMyOrder } from "@/lib/orders/queries";
import { confirmStripeSession } from "@/lib/payments";
import { formatMoney } from "@/lib/pricing";

export const metadata: Metadata = { title: "Order confirmed" };
export const maxDuration = 60;

export default async function SuccessPage({ searchParams }: { searchParams: Promise<{ order?: string; session_id?: string }> }) {
  const { order: orderId, session_id } = await searchParams;
  if (!orderId) notFound();
  await requireUser(`/checkout/success?order=${orderId}`);
  let order = await getMyOrder(orderId);
  if (!order) notFound();
  // Webhook may not have arrived yet — verify the session directly with Stripe.
  if (order.payment_status !== "paid" && session_id) {
    await confirmStripeSession(session_id, orderId).catch((e) => console.error(e));
    order = await getMyOrder(orderId);
  }
  const paid = order?.payment_status === "paid";
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
      <div className="card crop animate-rise p-10">
        <CheckCircle2 size={56} className={paid ? "mx-auto text-ok" : "mx-auto text-warn"} strokeWidth={1.5} />
        <h1 className="display mt-4 text-3xl sm:text-4xl">{paid ? "Order confirmed" : "Payment processing"}</h1>
        <p className="mt-3 text-muted">
          {paid
            ? `${order!.order_number} · ${formatMoney(order!.total_inc_vat)} paid. ${order!.status === "proof" ? "Your proof is ready to review." : order!.status === "production" ? "Your reorder went straight to production." : "We'll email your proof shortly."}`
            : "We're waiting for confirmation from the payment provider. This page will update — check your dashboard in a moment."}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href={`/account/orders/${orderId}`} className="btn btn-primary">
            {order?.status === "proof" ? "Review proof" : "Track order"}
          </Link>
          <Link href="/products" className="btn btn-ghost">
            Keep shopping
          </Link>
        </div>
      </div>
    </div>
  );
}
