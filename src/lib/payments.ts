import "server-only";
/**
 * Payment gateway: Stripe Checkout (hosted). Stripe is PCI DSS Level 1 and
 * hosts the payment page, so card details never touch this server. Per-order
 * only — there is deliberately no subscription billing.
 *
 *   1. createCheckout()   server creates a Checkout Session for the EXACT
 *                         current total and sends the customer to Stripe
 *   2. settleStripeSession() verifies — with Stripe's API, never the browser —
 *                         that the session is complete and paid, belongs to
 *                         this order and is for the exact amount and currency,
 *                         before marking the order paid
 *
 * Step 2 runs from three places, whichever comes first: the success redirect
 * (/api/stripe/return), the signed webhook (/api/stripe/webhook) and whenever
 * the order is viewed (syncStripePayment). markOrderPaid is idempotent, so the
 * races between them are harmless.
 *
 * Without STRIPE_SECRET_KEY the checkout runs in a clearly-labelled simulated
 * mode so the order flow can still be demonstrated.
 */
import Stripe from "stripe";
import { env, paymentsMode, serverEnv } from "./env";
import { markOrderPaid, WorkflowError } from "./orders/service";
import { adminClient } from "./supabase/admin";

interface CheckoutOrder {
  id: string;
  order_number: string;
  total_inc_vat: number | string;
  currency: string;
  description: string;
  payment_ref?: string | null;
}

let client: Stripe | null = null;
export const stripe = () => (client ??= new Stripe(serverEnv().stripeSecretKey));

const toMinor = (v: number | string) => Math.round(Number(v) * 100);

/**
 * While an order is unpaid, its open Checkout Session id (and the total in
 * minor units it was created for) is kept in orders.payment_ref as
 * `STRIPE-SESSION:<id>:<amount>`; once paid, markOrderPaid replaces it with
 * the PaymentIntent id.
 */
const PENDING_REF = /^STRIPE-SESSION:(cs_[A-Za-z0-9_]{10,200}):(\d+)$/;
const SESSION_ID = /^cs_[A-Za-z0-9_]{10,200}$/;

export async function createCheckout(order: CheckoutOrder): Promise<{ url: string; mode: "stripe" | "simulated" }> {
  if (paymentsMode() === "simulated") return { url: `/checkout/${order.id}?simulate=1`, mode: "simulated" };
  const amount = toMinor(order.total_inc_vat);

  // Reuse the session from an earlier attempt when it is still for this exact
  // total — and settle it if the customer already paid (e.g. the success page
  // never loaded) instead of opening a second payment.
  const prev = order.payment_ref?.match(PENDING_REF);
  if (prev && Number(prev[2]) === amount) {
    const existing = await stripe().checkout.sessions.retrieve(prev[1]).catch(() => null);
    if (existing?.status === "open" && existing.url) return { url: existing.url, mode: "stripe" };
    if (existing?.status === "complete") {
      const r = await settleStripeSession(order.id, existing.id);
      if (r === "paid" || r === "pending") return { url: `/checkout/success?order=${order.id}`, mode: "stripe" };
    }
    // expired / unreadable → fall through and open a fresh session
  }

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe().checkout.sessions.create({
      mode: "payment",
      client_reference_id: order.id,
      metadata: { order_id: order.id, order_number: order.order_number },
      payment_intent_data: {
        description: `${order.order_number} · ${order.description}`.slice(0, 1000),
        metadata: { order_id: order.id, order_number: order.order_number },
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: order.currency.toLowerCase(),
            unit_amount: amount,
            product_data: { name: `${order.order_number} · ${order.description}`.slice(0, 250) },
          },
        },
      ],
      success_url: `${env.siteUrl}/api/stripe/return?order=${order.id}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.siteUrl}/checkout/${order.id}?cancelled=1`,
    });
  } catch (e) {
    console.error("stripe checkout create", e);
    throw new WorkflowError(`Could not start card checkout: ${e instanceof Stripe.errors.StripeError ? e.message : "Stripe is unavailable right now"}. Please try again.`);
  }
  if (!session.url) throw new WorkflowError("Could not start card checkout. Please try again.");
  await adminClient()
    .from("orders")
    .update({ payment_provider: "stripe", payment_ref: `STRIPE-SESSION:${session.id}:${amount}` })
    .eq("id", order.id)
    .eq("payment_status", "unpaid");
  return { url: session.url, mode: "stripe" };
}

/**
 * Bring an unpaid order up to date with Stripe: marks it paid as soon as its
 * Checkout Session is, even if the redirect and the webhook were both missed.
 * Called whenever the order is viewed. Never throws.
 */
export async function syncStripePayment(order: { id: string; payment_status: string; payment_ref?: string | null }): Promise<"paid" | "pending" | "none"> {
  try {
    if (order.payment_status === "paid") return "paid";
    const m = paymentsMode() === "stripe" ? order.payment_ref?.match(PENDING_REF) : null;
    if (!m) return "none";
    const r = await settleStripeSession(order.id, m[1]);
    return r === "failed" ? "none" : r;
  } catch (e) {
    console.error("stripe sync", e);
    return "none";
  }
}

/**
 * Read the Checkout Session from Stripe and mark our order paid only if Stripe
 * says it is complete and paid, it belongs to this order, and it is for the
 * exact amount and currency. "pending" means the customer finished checkout
 * with a delayed payment method that has not cleared yet. Safe to call twice.
 */
export async function settleStripeSession(orderId: string, sessionId: string): Promise<"paid" | "pending" | "failed"> {
  if (paymentsMode() !== "stripe" || !SESSION_ID.test(sessionId)) return "failed";
  const session = await stripe().checkout.sessions.retrieve(sessionId);
  if (session.client_reference_id !== orderId) {
    console.error("stripe session does not belong to this order", sessionId, orderId);
    return "failed";
  }
  if (session.status !== "complete") return "failed";
  if (session.payment_status === "unpaid") return "pending";
  if (session.payment_status !== "paid") return "failed";
  const intent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  try {
    await markOrderPaid(orderId, "stripe", intent ?? session.id, { amountMinor: session.amount_total, currency: session.currency });
    return "paid";
  } catch (e) {
    // amount mismatch: markOrderPaid has already logged it and alerted staff
    if (e instanceof WorkflowError) return "failed";
    throw e;
  }
}
