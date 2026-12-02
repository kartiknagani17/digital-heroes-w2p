import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RoleToggle } from "@/components/admin/role-toggle";
import { UserStatusToggle } from "@/components/admin/user-status-toggle";
import { Empty, fmtDate, Notice, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { isBanned, requireAdmin } from "@/lib/auth";
import type { OrderStatus } from "@/lib/orders/pipeline";
import { formatMoney } from "@/lib/pricing";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "User" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One user: profile, account status, role, and every order they have placed. */
export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { user: me } = await requireAdmin(); // defence in depth: never rely on the layout alone
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = adminClient();
  const [{ data: profile }, { data: authUser }, { data: orders }, { count: designCount }] = await Promise.all([
    db.from("profiles").select("id, email, full_name, company, phone, role, created_at, billing_address, notify_email").eq("id", id).maybeSingle(),
    db.auth.admin.getUserById(id),
    db
      .from("orders")
      .select("id, order_number, status, payment_status, total_inc_vat, created_at, reorder_of, order_items(quantity, product_snapshot)")
      .eq("user_id", id)
      .order("created_at", { ascending: false }),
    db.from("designs").select("id", { count: "exact", head: true }).eq("user_id", id).eq("is_saved", true),
  ]);
  if (!profile) notFound();

  const self = id === me.id;
  const banned = isBanned(authUser?.user?.banned_until);
  const list = orders ?? [];
  const paid = list.filter((o) => o.payment_status === "paid");
  const spend = paid.reduce((s, o) => s + Number(o.total_inc_vat), 0);
  const lastSignIn = authUser?.user?.last_sign_in_at ?? null;
  const addr = Object.values((profile.billing_address ?? {}) as Record<string, string>).filter(Boolean).join(", ");

  return (
    <div>
      <Link href="/admin/users" className="mb-3 inline-block text-sm text-muted hover:text-fg">
        ← All users
      </Link>
      <PageHeader eyebrow={profile.role === "admin" ? "Administrator" : "Customer"} title={profile.full_name || profile.email}>
        <div className="flex flex-wrap items-center gap-3">
          <RoleToggle userId={profile.id} role={profile.role} self={self} />
          <UserStatusToggle userId={profile.id} active={!banned} disabled={self} />
        </div>
      </PageHeader>

      {banned && (
        <div className="mb-6">
          <Notice tone="bad">This account is deactivated: the user can’t sign in. Their orders and files are kept.</Notice>
        </div>
      )}

      <section className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Paid orders" value={paid.length} sub={`${list.length} total`} />
        <Stat label="Spend" value={formatMoney(spend)} sub="inc. VAT" />
        <Stat label="Saved designs" value={designCount ?? 0} />
        <Stat label="Last sign-in" value={lastSignIn ? fmtDate(lastSignIn) : "—"} sub={`Joined ${fmtDate(profile.created_at)}`} />
      </section>

      <section className="card mb-8 grid gap-4 p-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Email" value={profile.email} />
        <Field label="Company" value={profile.company} />
        <Field label="Phone" value={profile.phone} />
        <Field label="Billing address" value={addr} />
        <Field label="Email updates" value={profile.notify_email ? "On" : "Off"} />
        <Field label="Status" value={banned ? "Deactivated" : "Active"} />
      </section>

      <h2 className="display mb-4 text-2xl">Orders</h2>
      {list.length === 0 ? (
        <Empty title="No orders yet" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-surface-2 text-left font-mono text-[11px] uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Order</th>
                <th className="px-4 py-2.5 font-medium">Product</th>
                <th className="px-4 py-2.5 font-medium">Placed</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => {
                const it = o.order_items?.[0] as { quantity: number; product_snapshot: { name: string } } | undefined;
                return (
                  <tr key={o.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <Link href={`/admin/jobs/${o.id}`} className="font-mono font-medium hover:underline">
                        {o.order_number}
                      </Link>
                      {o.reorder_of && <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-xs">Reorder</span>}
                    </td>
                    <td className="px-4 py-3">
                      {it?.product_snapshot.name ?? "—"}
                      {it && <span className="text-muted"> × {it.quantity.toLocaleString()}</span>}
                    </td>
                    <td className="px-4 py-3 text-muted">{fmtDate(o.created_at)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={o.status as OrderStatus} />
                    </td>
                    <td className="num px-4 py-3 text-right">
                      {formatMoney(Number(o.total_inc_vat))}
                      <div className="text-xs text-muted">{o.payment_status}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <div className="font-mono text-[11px] uppercase tracking-wider text-muted">{label}</div>
      <div className="mt-1">{value || "—"}</div>
    </div>
  );
}
