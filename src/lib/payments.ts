import "server-only";
/**
 * Payment gateway: PayPal Checkout (Orders API v2). PayPal is PCI DSS Level 1
 * compliant and hosts the payment page, so card / account details never touch
 * this server. Per-order only — there is deliberately no subscription billing.
 *
 *   1. createCheckout()   server creates a PayPal order for the EXACT current
 *                         total and sends the customer to PayPal to approve it
 *   2. capturePayPalReturn() on return, the server captures the payment and
 *                         verifies — with PayPal, not the browser — that the
 *                         capture is COMPLETED, belongs to this order and is for
 *                         the exact amount and currency, before marking it paid
 *
 * Nothing is charged until step 2, so an abandoned approval costs the customer
 * nothing. Without PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET the checkout runs in
 * a clearly-labelled simulated mode so the order flow can still be demonstrated.
 */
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

const apiBase = () => (serverEnv().paypalEnv === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com");

let token: { value: string; expires: number } | null = null;
async function accessToken() {
  if (token && token.expires > Date.now() + 60_000) return token.value;
  const { paypalClientId, paypalClientSecret } = serverEnv();
  const r = await fetch(`${apiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${paypalClientId}:${paypalClientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!r.ok || !j.access_token) throw new WorkflowError(`PayPal is unavailable right now (${j.error_description ?? r.status}). Please try again.`);
  token = { value: j.access_token, expires: Date.now() + (j.expires_in ?? 300) * 1000 };
  return token.value;
}

async function paypal<T>(path: string, init: { method: "GET" | "POST"; body?: unknown; requestId?: string }): Promise<{ ok: boolean; status: number; data: T }> {
  const r = await fetch(`${apiBase()}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.requestId ? { "PayPal-Request-Id": init.requestId } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  return { ok: r.ok, status: r.status, data: (await r.json().catch(() => ({}))) as T };
}

const money = (v: number | string) => Number(v).toFixed(2);

/**
 * While an order is unpaid, its PayPal order id (and the total it was created
 * for) is kept in orders.payment_ref as `PAYPAL-ORDER:<id>:<total>`; once paid,
 * markOrderPaid replaces it with the capture id.
 */
const PENDING_REF = /^PAYPAL-ORDER:([A-Z0-9]{5,40}):(\d+\.\d{2})$/;

export async function createCheckout(order: CheckoutOrder): Promise<{ url: string; mode: "paypal" | "simulated" }> {
  if (paymentsMode() === "simulated") return { url: `/checkout/${order.id}?simulate=1`, mode: "simulated" };
  const total = money(order.total_inc_vat);

  // Reuse the PayPal order from an earlier attempt when it is still for this
  // exact total — and settle it if the buyer already approved or paid it
  // (e.g. the return page never loaded) instead of opening a second payment.
  const prev = order.payment_ref?.match(PENDING_REF);
  if (prev && prev[2] === total) {
    const existing = await paypal<PayPalOrder>(`/v2/checkout/orders/${prev[1]}`, { method: "GET" });
    const status = existing.ok ? existing.data.status : "";
    if (status === "COMPLETED" || status === "APPROVED") {
      const r = await capturePayPalReturn(order.id, prev[1]);
      if (r.result === "paid" || r.result === "pending") return { url: `/checkout/success?order=${order.id}`, mode: "paypal" };
      if (r.result === "retry") return { url: r.url, mode: "paypal" };
    } else if (status === "CREATED" || status === "PAYER_ACTION_REQUIRED") {
      return { url: approvalUrl(prev[1]), mode: "paypal" };
    }
    // VOIDED / expired / unreadable → fall through and start a fresh PayPal order
  }

  const { ok, data } = await paypal<{ id?: string; links?: { rel: string; href: string }[]; message?: string; details?: { description?: string }[] }>("/v2/checkout/orders", {
    method: "POST",
    body: {
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: order.id,
          custom_id: order.id,
          description: `${order.order_number} · ${order.description}`.slice(0, 127),
          amount: { currency_code: order.currency.toUpperCase(), value: total },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: "Digital Heroes Print",
            shipping_preference: "NO_SHIPPING",
            user_action: "PAY_NOW",
            return_url: `${env.siteUrl}/api/paypal/return?order=${order.id}`,
            cancel_url: `${env.siteUrl}/checkout/${order.id}?cancelled=1`,
          },
        },
      },
    },
  });
  const approve = data.links?.find((l) => l.rel === "payer-action" || l.rel === "approve")?.href;
  if (!ok || !approve || !data.id) throw new WorkflowError(`Could not start PayPal checkout: ${data.details?.[0]?.description ?? data.message ?? "unknown error"}`);
  await adminClient()
    .from("orders")
    .update({ payment_provider: "paypal", payment_ref: `PAYPAL-ORDER:${data.id}:${total}` })
    .eq("id", order.id)
    .eq("payment_status", "unpaid");
  return { url: approve, mode: "paypal" };
}

/**
 * Bring an unpaid order up to date with PayPal. A capture can be PENDING (e.g.
 * the merchant account must accept a currency, or PayPal is reviewing it) and
 * complete later; this is called whenever the order is viewed, so it is marked
 * paid as soon as PayPal settles — no webhook to configure. Also settles an
 * approval whose return page never loaded. Never throws.
 */
export async function syncPayPalPayment(order: { id: string; payment_status: string; payment_ref?: string | null }): Promise<"paid" | "pending" | "none"> {
  try {
    if (order.payment_status === "paid") return "paid";
    const m = paymentsMode() === "paypal" ? order.payment_ref?.match(PENDING_REF) : null;
    if (!m) return "none";
    const existing = await paypal<PayPalOrder>(`/v2/checkout/orders/${m[1]}`, { method: "GET" });
    if (!existing.ok || !["COMPLETED", "APPROVED"].includes(existing.data.status)) return "none";
    const r = await capturePayPalReturn(order.id, m[1]);
    return r.result === "paid" ? "paid" : r.result === "pending" ? "pending" : "none";
  } catch (e) {
    console.error("paypal sync", e);
    return "none";
  }
}

/** PayPal's hosted page for an existing order (used to choose another way to pay). */
const approvalUrl = (paypalOrderId: string) =>
  `${serverEnv().paypalEnv === "live" ? "https://www.paypal.com" : "https://www.sandbox.paypal.com"}/checkoutnow?token=${encodeURIComponent(paypalOrderId)}`;

interface Capture {
  id: string;
  status: string;
  amount: { currency_code: string; value: string };
  custom_id?: string;
}
interface PayPalOrder {
  id: string;
  status: string;
  purchase_units?: { custom_id?: string; reference_id?: string; payments?: { captures?: Capture[] } }[];
  details?: { issue?: string; description?: string }[];
  message?: string;
}

/**
 * Called when PayPal sends the customer back. Captures the approved PayPal
 * order and marks our order paid only if PayPal confirms a COMPLETED capture
 * for this order at the exact amount. Safe to call twice (capture is idempotent).
 */
export type CaptureResult = { result: "paid" | "pending" | "failed" } | { result: "retry"; url: string };

export async function capturePayPalReturn(orderId: string, paypalOrderId: string): Promise<CaptureResult> {
  const out = await captureInner(orderId, paypalOrderId);
  return typeof out === "string" ? { result: out } : out;
}

async function captureInner(orderId: string, paypalOrderId: string): Promise<"paid" | "pending" | "failed" | { result: "retry"; url: string }> {
  if (paymentsMode() !== "paypal" || !/^[A-Z0-9]{5,40}$/.test(paypalOrderId)) return "failed";
  // no idempotency key: after a declined card the buyer picks another funding
  // source on PayPal and returns, and that capture must be attempted afresh
  let res = await paypal<PayPalOrder>(`/v2/checkout/orders/${paypalOrderId}/capture`, { method: "POST" });
  // card / funding source declined: PayPal's guidance is to send the buyer back
  // to PayPal to choose another way to pay (nothing has been charged)
  if (!res.ok && res.data.details?.some((d) => d.issue === "INSTRUMENT_DECLINED" || d.issue === "PAYER_ACTION_REQUIRED")) {
    return { result: "retry", url: approvalUrl(paypalOrderId) };
  }
  // already captured (e.g. page refreshed) → read the order instead
  if (!res.ok && res.data.details?.some((d) => d.issue === "ORDER_ALREADY_CAPTURED")) {
    res = await paypal<PayPalOrder>(`/v2/checkout/orders/${paypalOrderId}`, { method: "GET" });
  }
  if (!res.ok) {
    console.error("paypal capture failed", res.status, res.data.details ?? res.data.message);
    return "failed";
  }
  const unit = res.data.purchase_units?.[0];
  if ((unit?.custom_id ?? unit?.reference_id) !== orderId) {
    console.error("paypal order does not belong to this order", paypalOrderId, orderId);
    return "failed";
  }
  const capture = unit?.payments?.captures?.find((c) => c.status === "COMPLETED") ?? unit?.payments?.captures?.[0];
  if (!capture) return "failed";
  if (capture.status === "PENDING") return "pending"; // e.g. eCheque / review — PayPal settles later
  if (capture.status !== "COMPLETED") return "failed";
  try {
    await markOrderPaid(orderId, "paypal", capture.id, {
      amountMinor: Math.round(Number(capture.amount.value) * 100),
      currency: capture.amount.currency_code,
    });
    return "paid";
  } catch (e) {
    // amount mismatch: markOrderPaid has already logged it and alerted staff
    if (e instanceof WorkflowError) return "failed";
    throw e;
  }
}
