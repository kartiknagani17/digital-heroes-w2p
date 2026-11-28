import type { Metadata } from "next";
import Link from "next/link";
import { OrderTable, type OrderRow } from "@/components/order-table";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage() {
  const { user } = await requireUser("/account/orders");
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("id, order_number, status, payment_status, total_inc_vat, created_at, order_items(quantity, product_snapshot, config), proofs(id, version, status)")
    .eq("user_id", user.id) // own orders only, even for admins (RLS alone would return every order)
    .order("created_at", { ascending: false });
  const orders = (data ?? []) as OrderRow[];
  return (
    <div>
      <PageHeader eyebrow="Account" title="Order history" />
      {orders.length === 0 ? (
        <Empty title="No orders yet">
          <Link href="/products" className="btn btn-primary">Browse products</Link>
        </Empty>
      ) : (
        <OrderTable orders={orders} />
      )}
    </div>
  );
}
