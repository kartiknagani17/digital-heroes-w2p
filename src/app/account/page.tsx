import { ArrowRight, Bell, PenTool } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { OrderTable, type OrderRow } from "@/components/order-table";
import { Empty, fmtDate, Notice, ProofBadge } from "@/components/ui";
import { markNotificationsReadAction } from "@/app/actions/orders";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

export default async function AccountDashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { user, profile } = await requireUser();
  const { denied } = await searchParams;
  const supabase = await createClient();
  const [{ data: orders }, { data: designs }, { data: notes }] = await Promise.all([
    supabase
      .from("orders")
      .select("id, order_number, status, payment_status, total_inc_vat, created_at, order_items(quantity, product_snapshot, config), proofs(id, version, status)")
      .eq("user_id", user.id) // RLS lets admins read every row; this page is strictly "mine"
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("designs").select("id, name, config, source, approved_at, updated_at, products(name, slug)").eq("user_id", user.id).eq("is_saved", true).order("updated_at", { ascending: false }).limit(6),
    supabase.from("notifications").select("id, subject, created_at, read_at, order_id, type").eq("user_id", user.id).order("created_at", { ascending: false }).limit(6),
  ]);
  const list = (orders ?? []) as OrderRow[];
  const latestProof = (o: OrderRow) => [...o.proofs].sort((a, b) => b.version - a.version)[0];
  const awaiting = list.filter((o) => o.status === "proof" && latestProof(o)?.status === "pending");
  const active = list.filter((o) => !["completed", "cancelled", "quote"].includes(o.status));
  const quotes = list.filter((o) => o.status === "quote");
  const spent = list.filter((o) => o.payment_status === "paid").reduce((s, o) => s + Number(o.total_inc_vat), 0);

  const addr = profile.billing_address ?? {};
  const checks = [Boolean(profile.full_name), Boolean(profile.company), Boolean(profile.phone), Boolean(addr.line1 && addr.postcode)];
  const completeness = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  const unread = (notes ?? []).filter((n) => !n.read_at).length;

  return (
    <div className="space-y-10">
      {denied && <Notice tone="warn">That area is for the production team only.</Notice>}
      {/* account & profile status */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="card relative overflow-hidden p-6 sm:p-8">
          <div className="eyebrow">Account</div>
          <h1 className="display mt-2 text-3xl sm:text-4xl">Hi {profile.full_name?.split(" ")[0] || "there"}.</h1>
          <p className="mt-2 text-sm text-muted">
            {profile.email} · customer since {fmtDate(profile.created_at)}
            {profile.company ? ` · ${profile.company}` : ""}
          </p>
          <div className="mt-6 grid grid-cols-3 gap-3">
            {[
              ["Active jobs", active.length],
              ["Awaiting you", awaiting.length],
              ["Lifetime spend", formatMoney(spent)],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-xl bg-surface-2 p-3">
                <div className="font-mono text-[10px] uppercase tracking-wider text-muted">{k}</div>
                <div className="display num mt-1 text-xl sm:text-2xl">{v}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="card p-6">
          <div className="flex items-center justify-between">
            <div className="eyebrow">Profile status</div>
            <span className="num font-mono text-sm font-semibold">{completeness}%</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${completeness}%` }} />
          </div>
          <ul className="mt-4 space-y-1.5 text-sm">
            {[
              ["Name", checks[0]],
              ["Company", checks[1]],
              ["Phone for delivery", checks[2]],
              ["Billing address", checks[3]],
            ].map(([k, ok]) => (
              <li key={k as string} className="flex items-center justify-between">
                <span className={ok ? "" : "text-muted"}>{k}</span>
                <span className={ok ? "text-ok" : "text-muted"}>{ok ? "✓" : "missing"}</span>
              </li>
            ))}
          </ul>
          <Link href="/account/profile" className="btn btn-sm btn-ghost mt-4 w-full">
            Manage profile & settings
          </Link>
        </div>
      </section>

      {/* active proofs */}
      <section>
        <h2 className="display mb-4 text-2xl">Active proofs</h2>
        {awaiting.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-5 text-sm text-muted">No proofs waiting for you. New proofs appear here and in your inbox.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {awaiting.map((o) => {
              const p = latestProof(o)!;
              return (
                <Link key={o.id} href={`/account/orders/${o.id}`} className="card lift flex items-center gap-4 border-amber-500/35 bg-amber-500/10 p-5">
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-xs text-muted">{o.order_number}</div>
                    <div className="truncate font-semibold">{o.order_items[0]?.product_snapshot.name}</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[...o.proofs].sort((a, b) => a.version - b.version).map((pp) => (
                        <ProofBadge key={pp.id} status={pp.status} version={pp.version} />
                      ))}
                    </div>
                  </div>
                  <span className="btn btn-sm btn-primary">
                    Review v{p.version} <ArrowRight size={14} />
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* order history */}
      <section>
        <div className="mb-4 flex items-end justify-between">
          <h2 className="display text-2xl">Order history</h2>
          <Link href="/account/orders" className="text-sm font-semibold underline decoration-accent underline-offset-4">
            All orders
          </Link>
        </div>
        {list.length === 0 ? (
          <Empty title="No orders yet">
            <Link href="/products" className="btn btn-primary">Start your first order</Link>
          </Empty>
        ) : (
          <OrderTable orders={list.slice(0, 8)} />
        )}
        {quotes.length > 0 && <p className="mt-3 text-xs text-muted">{quotes.length} unpaid quote{quotes.length > 1 ? "s" : ""} saved — open one to pay.</p>}
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.4fr_1fr]">
        {/* saved designs */}
        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="display text-2xl">Saved designs</h2>
            <Link href="/account/designs" className="text-sm font-semibold underline decoration-accent underline-offset-4">All designs</Link>
          </div>
          {(designs ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-5 text-sm text-muted">Designs you save in the online designer live here.</p>
          ) : (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {(designs ?? []).map((d) => {
                const prod = d.products as unknown as { name: string; slug: string } | null;
                const c = d.config as { widthMm: number; heightMm: number; quantity: number };
                return (
                  <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                    <PenTool size={16} className="shrink-0 text-muted" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{d.name}</div>
                      <div className="font-mono text-[11px] text-muted">
                        {prod?.name} · {c.widthMm}×{c.heightMm} mm · qty {c.quantity}
                        {d.approved_at ? " · approved artwork" : ""}
                      </div>
                    </div>
                    {d.source === "designer" && prod && (
                      <Link href={`/design/${prod.slug}?design=${d.id}`} className="btn btn-sm btn-ghost">Open</Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* notifications */}
        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="display flex items-center gap-2 text-2xl">
              Inbox {unread > 0 && <span className="rounded-full bg-accent px-2 py-0.5 font-mono text-xs text-white">{unread}</span>}
            </h2>
            {unread > 0 && (
              <form action={markNotificationsReadAction}>
                <button className="text-xs font-semibold text-muted hover:text-fg">Mark all read</button>
              </form>
            )}
          </div>
          <ul className="space-y-2">
            {(notes ?? []).length === 0 && <li className="text-sm text-muted">Order updates, proofs and completion alerts will appear here (and by email).</li>}
            {(notes ?? []).map((n) => (
              <li key={n.id}>
                <Link href={n.order_id ? `/account/orders/${n.order_id}` : "/account"} className="flex gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 hover:border-black/40">
                  <Bell size={15} className={n.read_at ? "mt-0.5 text-muted" : "mt-0.5 text-accent"} />
                  <span className="min-w-0">
                    <span className={`block truncate text-sm ${n.read_at ? "" : "font-semibold"}`}>{n.subject}</span>
                    <span className="font-mono text-[11px] text-muted">{fmtDate(n.created_at, true)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
