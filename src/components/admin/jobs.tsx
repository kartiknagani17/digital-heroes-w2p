import { CheckCircle2, CircleDashed, Lock } from "lucide-react";
import type { OrderStatus } from "@/lib/orders/pipeline";
import { adminClient } from "@/lib/supabase/admin";

export interface JobFilters {
  q?: string;
  status?: string;
  division?: string;
  from?: string;
  to?: string;
  view?: string;
  ready?: string;
}

export interface JobRow {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_status: string;
  total_inc_vat: number;
  files_ready: boolean;
  archived: boolean;
  created_at: string;
  updated_at: string;
  reorder_of: string | null;
  profiles: { email: string; full_name: string | null; company: string | null } | null;
  order_items: { quantity: number; artwork_source: string; product_snapshot: { name: string; division: string; division_slug: string }; config: { widthMm: number; heightMm: number } }[];
  proofs: { version: number; status: string }[];
}

/** Shared loader for the job database and the archive. */
export async function loadJobs(sp: JobFilters, archive = false): Promise<JobRow[]> {
  let query = adminClient()
    .from("orders")
    .select("id, order_number, status, payment_status, total_inc_vat, files_ready, archived, created_at, updated_at, reorder_of, profiles(email, full_name, company), order_items(quantity, artwork_source, product_snapshot, config), proofs(version, status)")
    .order("created_at", { ascending: false })
    .limit(500);
  if (archive) query = query.eq("status", "completed");
  else if (sp.status) query = query.eq("status", sp.status);
  else query = query.neq("status", "completed");
  if (sp.from) query = query.gte("created_at", `${sp.from}T00:00:00Z`);
  if (sp.to) query = query.lte("created_at", `${sp.to}T23:59:59Z`);
  if (sp.ready === "1") query = query.eq("files_ready", true);
  const { data } = await query;
  let rows = (data ?? []) as unknown as JobRow[];
  if (sp.division) rows = rows.filter((r) => r.order_items[0]?.product_snapshot.division_slug === sp.division);
  if (sp.q?.trim()) {
    const q = sp.q.trim().toLowerCase();
    rows = rows.filter((r) =>
      [r.order_number, r.profiles?.email, r.profiles?.full_name, r.profiles?.company, r.order_items[0]?.product_snapshot.name].some((v) => v?.toLowerCase().includes(q)),
    );
  }
  return rows;
}

export function ReadyIndicator({ job }: { job: Pick<JobRow, "files_ready" | "status" | "proofs"> }) {
  const latest = [...job.proofs].sort((a, b) => b.version - a.version)[0];
  if (job.files_ready)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-ok">
        <CheckCircle2 size={14} /> Files unlocked
      </span>
    );
  if (latest?.status === "approved")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-warn">
        <CircleDashed size={14} /> Approved · generating
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted">
      <Lock size={13} /> Locked{latest ? ` · v${latest.version} ${latest.status.replace("_", " ")}` : ""}
    </span>
  );
}

