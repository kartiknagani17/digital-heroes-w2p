import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMyOrder } from "@/lib/orders/queries";
import { syncPayPalPayment } from "@/lib/payments";
import { formatMoney } from "@/lib/pricing";

export const metadata: Metadata = { title: "Order confirmed" };
export const maxDuration = 300; // may settle a PayPal reorder, which renders print files

export default async function SuccessPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order: orderId } = await searchParams;
  if (!orderId) notFound();
  await requireUser(`/checkout/success?order=${orderId}`);
  let order = await getMyOrder(orderId);
  if (!order) notFound();
  // pick up a PayPal payment that has cleared since the customer returned
  if ((await syncPayPalPayment(order)) === "paid") order = await getMyOrder(orderId);
  const paid = order?.payment_status === "paid";
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
      <div className="card crop animate-rise p-10">
        <CheckCircle2 size={56} className={paid ? "mx-auto text-ok" : "mx-auto text-warn"} strokeWidth={1.5} />
        <h1 className="display mt-4 text-3xl sm:text-4xl">{paid ? "Order confirmed" : "Payment processing"}</h1>
        <p className="mt-3 text-muted">
          {paid
            ? `${order!.order_number} · ${formatMoney(order!.total_inc_vat)} paid. ${order!.status === "proof" ? "Your proof is ready to review." : order!.status === "production" ? "Your reorder went straight to production." : "We'll email your proof shortly."}`
            : "PayPal has your payment and is still clearing it — there's nothing more to pay. Your order updates automatically once PayPal confirms it; refresh this page or check your dashboard."}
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
