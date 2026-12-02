import { NextResponse } from "next/server";
import { settleStripeSession } from "@/lib/payments";

// settling can trigger proof v1 generation (fonts + preflight) — allow time for it
export const maxDuration = 300; // a paid reorder is auto-approved and renders its print files here

/**
 * Stripe sends the customer here after a successful checkout
 * (?order=<our order id>&session_id=<Checkout Session id>). The session is
 * re-read from Stripe's API and every check happens server-side, so the query
 * string is never trusted on its own.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const orderId = url.searchParams.get("order") ?? "";
  const sessionId = url.searchParams.get("session_id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return NextResponse.redirect(new URL("/account/orders", url));

  let result: "paid" | "pending" | "failed" = "failed";
  try {
    result = await settleStripeSession(orderId, sessionId);
  } catch (e) {
    console.error("stripe return", e);
  }
  if (result === "failed") return NextResponse.redirect(new URL(`/checkout/${orderId}?payment=failed`, url));
  return NextResponse.redirect(new URL(`/checkout/success?order=${orderId}`, url));
}
