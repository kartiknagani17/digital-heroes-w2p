import "server-only";
import type { ProductConfig } from "../catalog/types";
import type { PriceBreakdown } from "../pricing";
import type { DesignDoc, PrintSpec, VariableData } from "../design/types";
import { createClient } from "../supabase/server";
import { adminClient } from "../supabase/admin";
import type { OrderStatus } from "./pipeline";

export interface OrderItemView {
  id: string;
  product_id: string;
  design_id: string | null;
  quantity: number;
  config: ProductConfig;
  unit_price_ex_vat: number;
  line_subtotal_ex_vat: number;
  line_discount_ex_vat: number;
  pricing_breakdown: PriceBreakdown;
  artwork_source: "designer" | "upload";
  product_snapshot: { slug: string; name: string; division: string; division_slug: string; material: string; material_swatch: string | null; print_spec: PrintSpec; turnaround_days: number };
}

export interface ProofView {
  id: string;
  version: number;
  status: "pending" | "approved" | "changes_requested" | "superseded";
  document: DesignDoc | null;
  variable_data: VariableData | null;
  upload_path: string | null;
  note: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface OrderView {
  id: string;
  order_number: string;
  user_id: string;
  status: OrderStatus;
  payment_status: "unpaid" | "paid" | "refunded";
  currency: string;
  subtotal_ex_vat: number;
  discount_ex_vat: number;
  vat_rate: number;
  vat_amount: number;
  total_inc_vat: number;
  payment_provider: string | null;
  payment_ref: string | null;
  paid_at: string | null;
  reorder_of: string | null;
  /** Internal studio note — only populated for the admin view. */
  admin_note: string | null;
  files_ready: boolean;
  archived: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  items: OrderItemView[];
  proofs: ProofView[];
  events: { id: string; from_status: OrderStatus | null; to_status: OrderStatus; actor_label: string; note: string | null; created_at: string }[];
  proofEvents: { id: string; version: number; action: string; actor_role: string; actor_email: string | null; note: string | null; ip: string | null; created_at: string }[];
  design: { id: string; name: string; document: DesignDoc | null; variable_data: VariableData | null; upload_path: string | null; upload_name: string | null; upload_mime: string | null } | null;
  customer?: { id: string; email: string; full_name: string | null; company: string | null; phone: string | null };
}

const num = (v: unknown) => Number(v ?? 0);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadOrder(client: any, orderId: string, withCustomer: boolean, ownerId?: string): Promise<OrderView | null> {
  let query = client
    .from("orders")
    .select("*, order_items(*), proofs(*), order_events(*), proof_events(*)")
    .eq("id", orderId);
  if (ownerId) query = query.eq("user_id", ownerId);
  const { data: o } = await query.maybeSingle();
  if (!o) return null;
  const items = (o.order_items ?? []).map((i: Record<string, unknown>) => ({
    ...i,
    unit_price_ex_vat: num(i.unit_price_ex_vat),
    line_subtotal_ex_vat: num(i.line_subtotal_ex_vat),
    line_discount_ex_vat: num(i.line_discount_ex_vat),
  })) as OrderItemView[];
  const designId = items[0]?.design_id;
  const { data: design } = designId
    ? await client.from("designs").select("id, name, document, variable_data, upload_path, upload_name, upload_mime").eq("id", designId).maybeSingle()
    : { data: null };
  let customer;
  let admin_note: string | null = null;
  if (withCustomer) {
    // admin view only: customer contact details and the internal studio note (admin-only table)
    const [{ data }, { data: note, error: noteErr }] = await Promise.all([
      client.from("profiles").select("id, email, full_name, company, phone").eq("id", o.user_id).maybeSingle(),
      client.from("order_admin_notes").select("note").eq("order_id", o.id).maybeSingle(),
    ]);
    customer = data ?? undefined;
    // until migration 0002 has run, notes still live on orders.admin_note
    admin_note = noteErr ? (o.admin_note ?? null) : (note?.note ?? null);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sortBy = (k: string) => (a: any, b: any) => (a[k] < b[k] ? -1 : 1);
  return {
    ...o,
    subtotal_ex_vat: num(o.subtotal_ex_vat),
    discount_ex_vat: num(o.discount_ex_vat),
    vat_rate: num(o.vat_rate),
    vat_amount: num(o.vat_amount),
    total_inc_vat: num(o.total_inc_vat),
    items,
    proofs: [...(o.proofs ?? [])].sort((a: ProofView, b: ProofView) => b.version - a.version),
    events: [...(o.order_events ?? [])].sort(sortBy("created_at")),
    proofEvents: [...(o.proof_events ?? [])].sort(sortBy("created_at")),
    design: design ?? null,
    customer,
    admin_note,
  } as OrderView;
}

/** Customer view — goes through RLS, so it returns null for other people's orders. */
/**
 * Customer view — only the signed-in user's own order. Filtered by user_id as
 * well as RLS, because RLS lets admins read every order and the customer pages
 * must never show one customer's job to anyone else (PRD §10).
 */
export async function getMyOrder(orderId: string) {
  const client = await createClient();
  const { data } = await client.auth.getUser();
  if (!data.user) return null;
  return loadOrder(client, orderId, false, data.user.id);
}

/** Admin view — caller must already be verified as admin. */
export async function getOrderAsAdmin(orderId: string) {
  return loadOrder(adminClient(), orderId, true);
}

/** Signed URL for a `artwork/...` storage path. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function signedArtworkUrl(path: string | null, client?: any) {
  if (!path) return null;
  const c = client ?? (await createClient());
  const [bucket, ...rest] = path.split("/");
  // only customer/studio artwork is ever signed here — never production files
  if (bucket !== "artwork" || rest.some((s) => s === ".." || s === "")) return null;
  const { data } = await c.storage.from(bucket).createSignedUrl(rest.join("/"), 3600);
  return data?.signedUrl ?? null;
}
