import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { serverEnv } from "@/lib/env";
import { settleStripeSession, stripe } from "@/lib/payments";

// settling can trigger proof v1 generation (fonts + preflight) — allow time for it
export const maxDuration = 300;

/**
 * Stripe webhook. Catches payments whose success redirect never loaded and
 * delayed payment methods that clear later. The signature is verified against
 * STRIPE_WEBHOOK_SECRET, and the session is still re-read from Stripe's API
 * before anything is marked paid.
 *
 * Subscribe the endpoint to: checkout.session.completed,
 * checkout.session.async_payment_succeeded, checkout.session.async_payment_failed.
 */
export async function POST(req: Request) {
  const secret = serverEnv().stripeWebhookSecret;
  const signature = req.headers.get("stripe-signature");
  if (!secret || !signature) return NextResponse.json({ error: "Webhook not configured" }, { status: 400 });

  let event: Stripe.Event;
  try {
    // the raw body is required for signature verification
    event = await stripe().webhooks.constructEventAsync(await req.text(), signature, secret);
  } catch (e) {
    console.error("stripe webhook signature", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object;
      const orderId = session.client_reference_id ?? session.metadata?.order_id;
      if (!orderId) break;
      try {
        await settleStripeSession(orderId, session.id);
      } catch (e) {
        // non-2xx makes Stripe retry later
        console.error("stripe webhook settle", e);
        return NextResponse.json({ error: "Could not settle" }, { status: 500 });
      }
      break;
    }
    case "checkout.session.async_payment_failed":
      console.warn("stripe async payment failed", event.data.object.id, event.data.object.client_reference_id);
      break;
  }
  return NextResponse.json({ received: true });
}
