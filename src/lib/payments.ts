import "server-only";
/**
 * Payment gateway. Stripe Checkout (PCI-compliant, hosted card entry) when
 * STRIPE_SECRET_KEY is configured; otherwise a clearly-labelled simulated
 * gateway so the full order flow can be demonstrated without a merchant account.
 * Per-order only — there is deliberately no subscription / recurring billing.
 */
import Stripe from "stripe";
import { env, paymentsMode, serverEnv } from "./env";
import { markOrderPaid } from "./orders/service";

let stripe: Stripe | null = null;
export function stripeClient() {
  const key = serverEnv().stripeSecretKey;
  if (!key) return null;
  if (!stripe) stripe = new Stripe(key);
  return stripe;
}

interface CheckoutOrder {
  id: string;
  order_number: string;
  total_inc_vat: number | string;
  currency: string;
  description: string;
}

export async function createCheckout(order: CheckoutOrder, email: string): Promise<{ url: string; mode: "stripe" | "simulated" }> {
  if (paymentsMode() === "simulated") {
    return { url: `/checkout/${order.id}?simulate=1`, mode: "simulated" };
  }
  const s = stripeClient()!;
  const amount = Math.round(Number(order.total_inc_vat) * 100);
  const session = await s.checkout.sessions.create({
    mode: "payment",
    customer_email: email,
    client_reference_id: order.id,
    metadata: { order_id: order.id, order_number: order.order_number },
    payment_intent_data: { metadata: { order_id: order.id, order_number: order.order_number } },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: order.currency.toLowerCase(),
          unit_amount: amount,
          product_data: { name: `${order.order_number} · ${order.description}`, description: "Total including VAT" },
        },
      },
    ],
    success_url: `${env.siteUrl}/checkout/success?order=${order.id}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.siteUrl}/checkout/${order.id}?cancelled=1`,
  });
  return { url: session.url!, mode: "stripe" };
}

/** Verify a Checkout Session server-side (success redirect fallback for the webhook). */
export async function confirmStripeSession(sessionId: string, orderId: string) {
  const s = stripeClient();
  if (!s) return false;
  const session = await s.checkout.sessions.retrieve(sessionId);
  if (session.payment_status === "paid" && session.metadata?.order_id === orderId) {
    await markOrderPaid(orderId, "stripe", String(session.payment_intent ?? session.id), { amountMinor: session.amount_total, currency: session.currency });
    return true;
  }
  return false;
}
