import { requireAdmin } from "@/lib/auth";
import clsx from "clsx";
import { LayoutGrid, List } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { loadJobs, ReadyIndicator, type JobFilters } from "@/components/admin/jobs";
import { Empty, fmtDate, PageHeader, StatusBadge } from "@/components/ui";
import { PIPELINE, STATUS_META } from "@/lib/orders/pipeline";
import { formatMoney } from "@/lib/pricing";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Job pipeline" };

type SP = Promise<JobFilters>;

export default async function JobsPage({ searchParams }: { searchParams: SP }) {
  await requireAdmin(); // defence in depth: never rely on the layout alone
  const sp = await searchParams;
  const db = adminClient();
  const [jobs, { data: divisions }] = await Promise.all([loadJobs(sp), db.from("divisions").select("slug, name").order("sort")]);
  const view = sp.view === "board" ? "board" : "list";
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `?${p}`;
  };

  return (
    <div>
      <PageHeader eyebrow="Production console" title="Job pipeline">
        <div className="flex rounded-full border border-line bg-surface-2 p-0.5">
          <Link href={qs({ view: "list" })} className={clsx("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm", view === "list" ? "bg-fg text-bg" : "text-muted")}>
            <List size={15} /> List
          </Link>
          <Link href={qs({ view: "board" })} className={clsx("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm", view === "board" ? "bg-fg text-bg" : "text-muted")}>
            <LayoutGrid size={15} /> Board
          </Link>
        </div>
      </PageHeader>

      {/* filters: one row above the data */}
      <form className="card mb-6 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
        <input type="hidden" name="view" value={view} />
        <input name="q" defaultValue={sp.q} placeholder="Search order no., customer, email, product…" className="field" />
        <select name="status" defaultValue={sp.status ?? ""} className="field">
          <option value="">All active stages</option>
          {[...PIPELINE, "cancelled" as const].map((s) => (
            <option key={s} value={s}>{STATUS_META[s].label}</option>
          ))}
        </select>
        <select name="division" defaultValue={sp.division ?? ""} className="field">
          <option value="">All product types</option>
          {(divisions ?? []).map((d) => (
            <option key={d.slug} value={d.slug}>{d.name}</option>
          ))}
        </select>
        <input type="date" name="from" defaultValue={sp.from} className="field" aria-label="From date" />
        <input type="date" name="to" defaultValue={sp.to} className="field" aria-label="To date" />
        <div className="flex gap-2">
          <button className="btn btn-dark">Filter</button>
          <Link href="/admin/jobs" className="btn btn-ghost">Reset</Link>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="ready" value="1" defaultChecked={sp.ready === "1"} className="h-4 w-4 accent-[#4f46ff]" /> Ready for production only
        </label>
      </form>

      <p className="mb-3 font-mono text-xs text-muted">{jobs.length} job{jobs.length === 1 ? "" : "s"}</p>

      {jobs.length === 0 ? (
        <Empty title="No jobs match these filters" />
      ) : view === "list" ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="bg-surface-2 text-left font-mono text-[11px] uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Job</th>
                <th className="px-4 py-2.5 font-medium">Customer</th>
                <th className="px-4 py-2.5 font-medium">Product</th>
                <th className="px-4 py-2.5 font-medium">Stage</th>
                <th className="px-4 py-2.5 font-medium">Production files</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => {
                const it = j.order_items[0];
                return (
                  <tr key={j.id} className="border-t border-line hover:bg-surface-2/50">
                    <td className="px-4 py-3">
                      <Link href={`/admin/jobs/${j.id}`} className="font-mono text-xs font-semibold hover:text-accent">{j.order_number}</Link>
                      <div className="text-xs text-muted">{fmtDate(j.created_at)}{j.reorder_of ? " · reorder" : ""}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{j.profiles?.full_name || j.profiles?.email}</div>
                      <div className="text-xs text-muted">{j.profiles?.company || j.profiles?.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{it?.product_snapshot.name}</div>
                      <div className="font-mono text-[11px] text-muted">
                        {it?.config.widthMm}×{it?.config.heightMm} mm · ×{it?.quantity.toLocaleString()} · {it?.artwork_source}
                      </div>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={j.status} /></td>
                    <td className="px-4 py-3"><ReadyIndicator job={j} /></td>
                    <td className="num px-4 py-3 text-right font-semibold">{formatMoney(Number(j.total_inc_vat))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-4">
          {PIPELINE.map((stage) => {
            const col = jobs.filter((j) => j.status === stage);
            return (
              <div key={stage} className="w-64 shrink-0 rounded-2xl bg-surface-2 p-2">
                <div className="flex items-center justify-between px-2 py-1.5">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider">{STATUS_META[stage].label}</span>
                  <span className="num rounded-full bg-surface-2 px-2 text-xs">{col.length}</span>
                </div>
                <div className="space-y-2">
                  {col.map((j) => (
                    <Link key={j.id} href={`/admin/jobs/${j.id}`} className="lift block rounded-xl border border-line bg-surface-2 p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold">{j.order_number}</span>
                        <span className="num text-xs">{formatMoney(Number(j.total_inc_vat))}</span>
                      </div>
                      <div className="mt-1 truncate font-medium">{j.order_items[0]?.product_snapshot.name}</div>
                      <div className="truncate text-xs text-muted">{j.profiles?.company || j.profiles?.full_name || j.profiles?.email}</div>
                      <div className="mt-2"><ReadyIndicator job={j} /></div>
                    </Link>
                  ))}
                  {col.length === 0 && (
                    <div className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-muted">
                      {stage === "completed" ? <Link href="/admin/archive" className="underline">Completed jobs are in the Archive →</Link> : "empty"}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
