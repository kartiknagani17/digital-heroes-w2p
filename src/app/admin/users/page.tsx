import type { Metadata } from "next";
import Link from "next/link";
import { RoleToggle } from "@/components/admin/role-toggle";
import { fmtDate, PageHeader } from "@/components/ui";
import { getSession, isBanned, requireAdmin } from "@/lib/auth";
import { formatMoney } from "@/lib/pricing";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string }> }) {
  await requireAdmin(); // defence in depth: never rely on the layout alone
  const sp = await searchParams;
  const { user } = await getSession();
  const db = adminClient();
  let q = db.from("profiles").select("id, email, full_name, company, phone, role, created_at").order("created_at", { ascending: false }).limit(500);
  if (sp.role === "admin" || sp.role === "customer") q = q.eq("role", sp.role);
  if (sp.q?.trim()) {
    const term = sp.q.trim().replace(/[%,()]/g, "");
    q = q.or(`email.ilike.%${term}%,full_name.ilike.%${term}%,company.ilike.%${term}%`);
  }
  const [{ data: users }, { data: orders }, { data: authList }] = await Promise.all([
    q,
    db.from("orders").select("user_id, total_inc_vat, payment_status, created_at"),
    db.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const banned = new Set((authList?.users ?? []).filter((a) => isBanned(a.banned_until)).map((a) => a.id));
  const stats = new Map<string, { orders: number; spend: number; last: string | null }>();
  for (const o of orders ?? []) {
    const s = stats.get(o.user_id) ?? { orders: 0, spend: 0, last: null };
    if (o.payment_status === "paid") {
      s.orders++;
      s.spend += Number(o.total_inc_vat);
    }
    if (!s.last || o.created_at > s.last) s.last = o.created_at;
    stats.set(o.user_id, s);
  }

  return (
    <div>
      <PageHeader eyebrow="Production console" title="Users" />
      <form className="card mb-6 flex flex-wrap gap-3 p-4">
        <input name="q" defaultValue={sp.q} placeholder="Search name, email, company" className="field max-w-md flex-1" />
        <select name="role" defaultValue={sp.role ?? ""} className="field w-auto">
          <option value="">All roles</option>
          <option value="customer">Customers</option>
          <option value="admin">Admins</option>
        </select>
        <button className="btn btn-dark">Filter</button>
      </form>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[920px] text-sm">
          <thead className="bg-surface-2 text-left font-mono text-[11px] uppercase tracking-wider text-muted">
            <tr>
              <th className="px-4 py-2.5 font-medium">User</th>
              <th className="px-4 py-2.5 font-medium">Company</th>
              <th className="px-4 py-2.5 font-medium">Joined</th>
              <th className="px-4 py-2.5 text-right font-medium">Paid orders</th>
              <th className="px-4 py-2.5 text-right font-medium">Spend</th>
              <th className="px-4 py-2.5 font-medium">Role</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {(users ?? []).map((u) => {
              const s = stats.get(u.id);
              return (
                <tr key={u.id} className="border-t border-line">
                  <td className="px-4 py-3">
                    <Link href={`/admin/users/${u.id}`} className="font-medium hover:underline">{u.full_name || "—"}</Link>
                    <div className="text-xs text-muted">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">{u.company || "—"}</td>
                  <td className="px-4 py-3 text-muted">{fmtDate(u.created_at)}</td>
                  <td className="num px-4 py-3 text-right">{s?.orders ?? 0}</td>
                  <td className="num px-4 py-3 text-right">{formatMoney(s?.spend ?? 0)}</td>
                  <td className="px-4 py-3">
                    <RoleToggle userId={u.id} role={u.role} self={u.id === user?.id} />
                  </td>
                  <td className="px-4 py-3">
                    {banned.has(u.id) ? (
                      <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-xs text-red-700 ring-1 ring-red-500/25">Deactivated</span>
                    ) : (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-700 ring-1 ring-emerald-500/25">Active</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/admin/users/${u.id}`} className="btn btn-sm btn-ghost">Manage</Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
