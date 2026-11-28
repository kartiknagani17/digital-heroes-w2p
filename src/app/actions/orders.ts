"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { getSession } from "@/lib/auth";
import { paymentsMode } from "@/lib/env";
import { approveProof, markOrderPaid, reorder, requestChanges, updateQuoteQuantity, WorkflowError } from "@/lib/orders/service";
import { createCheckout } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => {
  // expected business-rule errors go to the user; anything else is also logged for ops
  if (!(e instanceof WorkflowError)) console.error("[action]", e);
  return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
};

async function customer() {
  const { user, profile } = await getSession();
  if (!user || !profile) throw new WorkflowError("Please sign in again.");
  return { user, profile };
}

/** Load the caller's own order (user_id filter + RLS — admins included, so the
 *  customer-side actions only ever act on the signed-in user's jobs). */
async function ownOrder(orderId: string) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new WorkflowError("Please sign in again.");
  const { data } = await supabase
    .from("orders")
    .select("*, order_items(product_snapshot, quantity)")
    .eq("id", orderId)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (!data) throw new WorkflowError("Order not found.");
  return data;
}

export async function startCheckoutAction(orderId: string): Promise<Result<{ url: string }>> {
  try {
    await customer();
    const order = await ownOrder(orderId);
    if (order.payment_status === "paid") return { ok: true, url: `/account/orders/${orderId}` };
    if (order.status !== "quote") throw new WorkflowError("This order can no longer be paid.");
    const item = order.order_items[0];
    const { url } = await createCheckout(
      { id: order.id, order_number: order.order_number, total_inc_vat: order.total_inc_vat, currency: order.currency, description: `${item.product_snapshot.name} × ${item.quantity}`, payment_ref: order.payment_ref });
    return { ok: true, url };
  } catch (e) {
    return fail(e);
  }
}

/** Simulated gateway — only available when no PayPal credentials are configured. */
export async function simulatePaymentAction(orderId: string): Promise<Result> {
  try {
    await customer();
    if (paymentsMode() !== "simulated") throw new WorkflowError("Simulated payments are disabled.");
    const order = await ownOrder(orderId);
    if (order.status !== "quote") throw new WorkflowError("This order is not awaiting payment.");
    await markOrderPaid(orderId, "simulated", `SIM-${Date.now().toString(36).toUpperCase()}`);
    revalidatePath("/account");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function updateQuantityAction(orderId: string, quantity: number): Promise<Result> {
  try {
    const { user } = await customer();
    await updateQuoteQuantity(user.id, orderId, quantity);
    revalidatePath(`/checkout/${orderId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

async function requestMeta() {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null, ua: h.get("user-agent")?.slice(0, 300) ?? null };
}

export async function approveProofAction(proofId: string, orderId: string, confirm: boolean): Promise<Result<{ warning?: string }>> {
  try {
    if (!confirm) throw new WorkflowError("Tick the box to confirm you have checked the proof.");
    const { user, profile } = await customer();
    await ownOrder(orderId);
    // Files render after the response is sent (after()), so approval feels instant.
    await approveProof(proofId, { id: user.id, label: "customer", email: profile.email }, { ...(await requestMeta()) }, { deferFiles: (job) => after(job) });
    revalidatePath(`/account/orders/${orderId}`);
    revalidatePath("/account");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function requestChangesAction(proofId: string, orderId: string, note: string): Promise<Result> {
  try {
    const { user, profile } = await customer();
    await ownOrder(orderId);
    await requestChanges(proofId, { id: user.id, label: "customer", email: profile.email }, { note: note.slice(0, 1000), ...(await requestMeta()) });
    revalidatePath(`/account/orders/${orderId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function reorderAction(orderId: string): Promise<Result<{ orderId: string }>> {
  try {
    const { user } = await customer();
    const order = await reorder(user.id, orderId);
    return { ok: true, orderId: order.id };
  } catch (e) {
    return fail(e);
  }
}

export async function updateProfileAction(_: unknown, form: FormData): Promise<{ ok?: string; error?: string }> {
  try {
    const { user } = await customer();
    const supabase = await createClient();
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: String(form.get("full_name") ?? "").slice(0, 80),
        company: String(form.get("company") ?? "").slice(0, 120) || null,
        phone: String(form.get("phone") ?? "").slice(0, 40) || null,
        notify_email: form.get("notify_email") === "on",
        billing_address: {
          line1: String(form.get("line1") ?? "").slice(0, 120),
          line2: String(form.get("line2") ?? "").slice(0, 120),
          city: String(form.get("city") ?? "").slice(0, 80),
          postcode: String(form.get("postcode") ?? "").slice(0, 20),
          country: String(form.get("country") ?? "United Kingdom").slice(0, 60),
        },
      })
      .eq("id", user.id);
    if (error) return { error: error.message };
    revalidatePath("/account");
    return { ok: "Profile saved." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save." };
  }
}

export async function markNotificationsReadAction(): Promise<void> {
  const { user } = await customer();
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  revalidatePath("/account");
}
