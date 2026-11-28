import { NextResponse } from "next/server";
import { capturePayPalReturn, type CaptureResult } from "@/lib/payments";

// capturing can trigger proof v1 generation (fonts + preflight) — allow time for it
export const maxDuration = 300; // a paid reorder is auto-approved and renders its print files here

/**
 * PayPal sends the customer here after they approve the payment
 * (?order=<our order id>&token=<PayPal order id>). The capture and every check
 * on it happen server-side against PayPal's API, so the query string is never
 * trusted on its own.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const orderId = url.searchParams.get("order") ?? "";
  const paypalOrderId = url.searchParams.get("token") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return NextResponse.redirect(new URL("/account/orders", url));

  let out: CaptureResult = { result: "failed" };
  try {
    out = await capturePayPalReturn(orderId, paypalOrderId);
  } catch (e) {
    console.error("paypal return", e);
  }
  // declined card: back to PayPal to choose another way to pay (nothing charged)
  if (out.result === "retry") return NextResponse.redirect(out.url);
  if (out.result === "failed") return NextResponse.redirect(new URL(`/checkout/${orderId}?payment=failed`, url));
  return NextResponse.redirect(new URL(`/checkout/success?order=${orderId}`, url));
}
