import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { serverEnv } from "@/lib/env";
import { markOrderPaid, WorkflowError } from "@/lib/orders/service";
import { stripeClient } from "@/lib/payments";

export const maxDuration = 60;

/** Stripe webhook: the authoritative "payment captured" signal (signature-verified). */
export async function POST(req: Request) {
  const stripe = stripeClient();
  const secret = serverEnv().stripeWebhookSecret;
  if (!stripe || !secret) return NextResponse.json({ error: "Stripe not configured" }, { status: 501 });
  const sig = req.headers.get("stripe-signature");
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig ?? "", secret);
  } catch (e) {
    return NextResponse.json({ error: `Invalid signature: ${(e as Error).message}` }, { status: 400 });
  }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object as Stripe.Checkout.Session;
    const orderId = session.metadata?.order_id;
    if (orderId && session.payment_status === "paid") {
      try {
        await markOrderPaid(orderId, "stripe", String(session.payment_intent ?? session.id), { amountMinor: session.amount_total, currency: session.currency });
      } catch (e) {
        // amount mismatch is logged + escalated to staff inside markOrderPaid; don't make Stripe retry it
        if (!(e instanceof WorkflowError)) throw e;
      }
    }
  }
  return NextResponse.json({ received: true });
}
