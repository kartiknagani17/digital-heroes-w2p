import { NextResponse } from "next/server";
import { capturePayPalReturn } from "@/lib/payments";

// capturing can trigger proof v1 generation (fonts + preflight) — allow time for it
export const maxDuration = 60;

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

  let result: "paid" | "pending" | "failed" = "failed";
  try {
    result = await capturePayPalReturn(orderId, paypalOrderId);
  } catch (e) {
    console.error("paypal return", e);
  }
  if (result === "failed") return NextResponse.redirect(new URL(`/checkout/${orderId}?payment=failed`, url));
  return NextResponse.redirect(new URL(`/checkout/success?order=${orderId}`, url));
}
