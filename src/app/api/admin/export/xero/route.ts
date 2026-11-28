import { NextResponse } from "next/server";
import { toXeroCsv } from "@/lib/accounting/xero";
import { getSession } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";

/** Xero "Sales Invoice" CSV import of paid orders in a date range. */
export async function GET(req: Request) {
  const { profile } = await getSession();
  if (profile?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  // Only accept real YYYY-MM-DD dates: they go into the query and the filename header.
  const day = (v: string | null, fallback: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : fallback);
  const from = day(url.searchParams.get("from"), "2000-01-01");
  const to = day(url.searchParams.get("to"), "2100-01-01");
  const db = adminClient();
  const { data: orders } = await db
    .from("orders")
    .select("order_number, created_at, paid_at, currency, subtotal_ex_vat, vat_amount, total_inc_vat, payment_ref, user_id, order_items(quantity, unit_price_ex_vat, line_subtotal_ex_vat, product_snapshot, config)")
    .eq("payment_status", "paid")
    .gte("paid_at", `${from}T00:00:00Z`)
    .lte("paid_at", `${to}T23:59:59Z`)
    .order("paid_at");
  const userIds = [...new Set((orders ?? []).map((o) => o.user_id))];
  const { data: profiles } = userIds.length ? await db.from("profiles").select("id, email, full_name, company").in("id", userIds) : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  const rows = (orders ?? []).map((o) => {
    const p = byId.get(o.user_id);
    const item = o.order_items[0];
    return {
      order_number: o.order_number,
      created_at: o.created_at,
      paid_at: o.paid_at,
      currency: o.currency,
      subtotal_ex_vat: Number(o.subtotal_ex_vat),
      vat_amount: Number(o.vat_amount),
      total_inc_vat: Number(o.total_inc_vat),
      payment_ref: o.payment_ref,
      divisionSlug: item?.product_snapshot?.division_slug ?? "",
      customer: { name: p?.full_name ?? "", email: p?.email ?? "", company: p?.company ?? null },
      lines: (o.order_items ?? []).map((i: { quantity: number; unit_price_ex_vat: number; line_subtotal_ex_vat: number; product_snapshot: { name: string; material: string; division: string }; config: { widthMm: number; heightMm: number } }) => ({
        description: `${i.product_snapshot.name} ${i.config.widthMm}x${i.config.heightMm}mm ${i.product_snapshot.material}`,
        quantity: i.quantity,
        unit_ex_vat: Number(i.unit_price_ex_vat),
        line_ex_vat: Number(i.line_subtotal_ex_vat),
        division: i.product_snapshot.division,
      })),
    };
  });
  return new NextResponse(toXeroCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="xero-sales-invoices_${from}_${to}.csv"` },
  });
}
