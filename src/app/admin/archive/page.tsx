import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { loadJobs, type JobFilters } from "@/components/admin/jobs";
import { Empty, fmtDate, PageHeader } from "@/components/ui";
import { formatMoney } from "@/lib/pricing";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Archive" };

/** Completed work, retained with its approved artwork and files for fast repeat & event orders. */
export default async function ArchivePage({ searchParams }: { searchParams: Promise<JobFilters> }) {
  await requireAdmin(); // defence in depth: never rely on the layout alone
  const sp = await searchParams;
  const [jobs, { data: divisions }] = await Promise.all([loadJobs(sp, true), adminClient().from("divisions").select("slug, name").order("sort")]);
  return (
    <div>
      <PageHeader eyebrow="Production console" title="Archive" />
      <form className="card mb-6 grid gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <input name="q" defaultValue={sp.q} placeholder="Order no., customer, event, product…" className="field" />
        <select name="division" defaultValue={sp.division ?? ""} className="field">
          <option value="">All product types</option>
          {(divisions ?? []).map((d) => (
            <option key={d.slug} value={d.slug}>{d.name}</option>
          ))}
        </select>
        <input type="date" name="from" defaultValue={sp.from} className="field" aria-label="From" />
        <input type="date" name="to" defaultValue={sp.to} className="field" aria-label="To" />
        <button className="btn btn-dark">Search</button>
      </form>
      {jobs.length === 0 ? (
        <Empty title="No completed jobs found" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-surface-2 text-left font-mono text-[11px] uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Job</th>
                <th className="px-4 py-2.5 font-medium">Customer</th>
                <th className="px-4 py-2.5 font-medium">Product</th>
                <th className="px-4 py-2.5 font-medium">Completed</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id} className="border-t border-line">
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{j.order_number}</td>
                  <td className="px-4 py-3">{j.profiles?.company || j.profiles?.full_name || j.profiles?.email}</td>
                  <td className="px-4 py-3">
                    {j.order_items[0]?.product_snapshot.name}
                    <span className="ml-1 font-mono text-[11px] text-muted">×{j.order_items[0]?.quantity}</span>
                  </td>
                  <td className="px-4 py-3 text-muted">{fmtDate(j.updated_at)}</td>
                  <td className="num px-4 py-3 text-right">{formatMoney(Number(j.total_inc_vat))}</td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/admin/jobs/${j.id}`} className="btn btn-sm btn-ghost">Files & artwork</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
