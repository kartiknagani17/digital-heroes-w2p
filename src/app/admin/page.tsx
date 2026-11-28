import { requireAdmin } from "@/lib/auth";
import { ArrowRight, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarList, DailyBars } from "@/components/admin/charts";
import { fmtDate, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { PIPELINE, STATUS_META, type OrderStatus } from "@/lib/orders/pipeline";
import { formatMoney } from "@/lib/pricing";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Production console" };

interface ReportRow {
  order_id: string;
  order_number: string;
  status: OrderStatus;
  payment_status: string;
  created_at: string;
  paid_at: string | null;
  total_inc_vat: number;
  subtotal_ex_vat: number;
  quantity: number;
  product_name: string;
  division_name: string;
  division_slug: string;
}

export default async function AdminOverview() {
  await requireAdmin(); // defence in depth: never rely on the layout alone
  const db = adminClient();
  // PostgREST caps a response at 1000 rows — page through so totals cover every order
  const loadReport = async () => {
    const out: ReportRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("v_order_report").select("*").order("created_at", { ascending: true }).range(from, from + 999);
      if (error) throw new Error(error.message);
      out.push(...((data ?? []) as ReportRow[]));
      if (!data || data.length < 1000) return { data: out };
    }
  };
  const [{ data: rows }, { data: attention }] = await Promise.all([
    loadReport(),
    db
      .from("orders")
      .select("id, order_number, status, created_at, updated_at, files_ready, order_items(product_snapshot, quantity)")
      .in("status", ["artwork", "proof", "production"])
      .order("updated_at", { ascending: true })
      .limit(8),
  ]);
  const all = ((rows ?? []) as ReportRow[]).map((r) => ({ ...r, total_inc_vat: Number(r.total_inc_vat), subtotal_ex_vat: Number(r.subtotal_ex_vat) }));
  const paid = all.filter((r) => r.payment_status === "paid");
  const revenueEx = paid.reduce((s, r) => s + r.subtotal_ex_vat, 0);
  const revenueInc = paid.reduce((s, r) => s + r.total_inc_vat, 0);
  const units = paid.reduce((s, r) => s + r.quantity, 0);
  const conversion = all.length ? Math.round((paid.length / all.length) * 100) : 0;

  const byStatus = Object.fromEntries([...PIPELINE, "cancelled"].map((s) => [s, all.filter((r) => r.status === s).length])) as Record<OrderStatus, number>;

  const divisions = new Map<string, { label: string; revenue: number; orders: number; units: number }>();
  for (const r of paid) {
    const d = divisions.get(r.division_slug) ?? { label: r.division_name, revenue: 0, orders: 0, units: 0 };
    d.revenue += r.subtotal_ex_vat;
    d.orders += 1;
    d.units += r.quantity;
    divisions.set(r.division_slug, d);
  }
  const divRows = [...divisions.values()].sort((a, b) => b.revenue - a.revenue);

  const days: { date: string; value: number }[] = [];
  const today = new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push({ date: key, value: paid.filter((r) => (r.paid_at ?? r.created_at).slice(0, 10) === key).reduce((s, r) => s + r.subtotal_ex_vat, 0) });
  }
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10);

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Production console" title="Overview & reports">
        <Link href="/admin/jobs" className="btn btn-primary">
          Open job pipeline <ArrowRight size={16} />
        </Link>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Revenue ex. VAT" value={formatMoney(revenueEx)} sub={`${formatMoney(revenueInc)} inc. VAT`} />
        <Stat label="Paid orders" value={paid.length} sub={`${all.length} incl. quotes · ${conversion}% converted`} />
        <Stat label="Average order" value={formatMoney(paid.length ? revenueInc / paid.length : 0)} sub="inc. VAT" />
        <Stat label="Units produced" value={units.toLocaleString()} sub="across all divisions" />
      </div>

      {/* pipeline counts */}
      <section className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">Pipeline right now</h2>
          <span className="font-mono text-xs text-muted">{byStatus.cancelled} cancelled</span>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {PIPELINE.map((s) => (
            <Link key={s} href={`/admin/jobs?status=${s}`} className="rounded-xl border border-line bg-surface-2 p-3 transition hover:border-fg">
              <div className="font-mono text-[10px] uppercase tracking-wider text-muted">{STATUS_META[s].label}</div>
              <div className="display num mt-1 text-2xl">{byStatus[s]}</div>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-semibold">Revenue, last 30 days</h2>
          <p className="mb-4 text-xs text-muted">Paid orders, ex. VAT, by payment date</p>
          <DailyBars data={days} />
        </section>
        <section className="card p-5">
          <h2 className="font-semibold">Product-family throughput</h2>
          <p className="mb-4 text-xs text-muted">Paid revenue ex. VAT · orders · units per division</p>
          {divRows.length ? (
            <BarList rows={divRows.map((d) => ({ label: d.label, value: d.revenue, display: formatMoney(d.revenue), meta: `${d.orders} orders · ${d.units.toLocaleString()} units` }))} />
          ) : (
            <p className="text-sm text-muted">No paid orders yet.</p>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4">
            <h2 className="font-semibold">Needs attention</h2>
            <span className="text-xs text-muted">oldest first</span>
          </div>
          <ul className="divide-y divide-line border-t border-line">
            {(attention ?? []).length === 0 && <li className="px-5 py-4 text-sm text-muted">Nothing waiting. 🎉</li>}
            {(attention ?? []).map((o) => (
              <li key={o.id}>
                <Link href={`/admin/jobs/${o.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2/60">
                  <span className="font-mono text-xs font-semibold">{o.order_number}</span>
                  <span className="min-w-0 flex-1 truncate">{(o.order_items as { product_snapshot: { name: string } }[])[0]?.product_snapshot.name}</span>
                  <StatusBadge status={o.status as OrderStatus} />
                  <span className="font-mono text-[11px] text-muted">
                    {o.status === "artwork" ? "studio to proof" : o.status === "proof" ? "waiting on customer" : o.files_ready ? "files ready" : "files pending"} · {fmtDate(o.updated_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="card p-5">
          <h2 className="font-semibold">Accounting export</h2>
          <p className="mt-1 text-sm text-muted">Paid orders as Xero sales invoices (CSV import format): contact, invoice number, ex-VAT unit amounts, revenue account per division, tax type OUTPUT2.</p>
          <form action="/api/admin/export/xero" method="get" className="mt-4 grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label">From</span>
              <input type="date" name="from" defaultValue={monthStart} className="field" />
            </label>
            <label className="block">
              <span className="label">To</span>
              <input type="date" name="to" defaultValue={today.toISOString().slice(0, 10)} className="field" />
            </label>
            <button className="btn btn-dark col-span-2">
              <Download size={16} /> Download Xero CSV
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
