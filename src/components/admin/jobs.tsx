import { CheckCircle2, CircleDashed, Lock } from "lucide-react";
import { PIPELINE, type OrderStatus } from "@/lib/orders/pipeline";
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

const STATUS_FILTERS = [...PIPELINE, "cancelled"] as const;

/** Shared loader for the job database and the archive. */
export async function loadJobs(sp: JobFilters, archive = false): Promise<JobRow[]> {
  const db = adminClient();
  // every filter runs in the database, so jobs older than the newest 500 are still found
  let query = db
    .from("orders")
    .select(
      `id, order_number, status, payment_status, total_inc_vat, files_ready, archived, created_at, updated_at, reorder_of, profiles(email, full_name, company), order_items${sp.division ? "!inner" : ""}(quantity, artwork_source, product_snapshot, config), proofs(version, status)`,
    )
    .order("created_at", { ascending: false })
    .limit(500);
  // URL params are user-editable: ignore values the database would reject
  // (an unknown enum value or a malformed date) instead of crashing the page.
  const status = (STATUS_FILTERS as readonly string[]).includes(sp.status ?? "") ? sp.status : undefined;
  const isDate = (d?: string) => Boolean(d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)));
  if (archive) query = query.eq("status", "completed");
  else if (status) query = query.eq("status", status);
  else query = query.neq("status", "completed");
  if (isDate(sp.from)) query = query.gte("created_at", `${sp.from}T00:00:00Z`);
  if (isDate(sp.to)) query = query.lte("created_at", `${sp.to}T23:59:59Z`);
  if (sp.ready === "1") query = query.eq("files_ready", true);
  if (sp.division) query = query.eq("order_items.product_snapshot->>division_slug", sp.division);

  // free-text search: order number, customer (email / name / company) or product name
  const q = (sp.q ?? "").trim().replace(/[%*,()"\\]/g, " ").trim().slice(0, 60);
  if (q) {
    const like = `%${q}%`;
    const [{ data: users }, { data: items }] = await Promise.all([
      db.from("profiles").select("id").or(`email.ilike.${like},full_name.ilike.${like},company.ilike.${like}`).limit(200),
      db.from("order_items").select("order_id").ilike("product_snapshot->>name", like).limit(500),
    ]);
    const parts = [`order_number.ilike.${like}`];
    const uids = (users ?? []).map((u: { id: string }) => u.id);
    const oids = (items ?? []).map((i: { order_id: string }) => i.order_id);
    if (uids.length) parts.push(`user_id.in.(${uids.join(",")})`);
    if (oids.length) parts.push(`id.in.(${oids.join(",")})`);
    query = query.or(parts.join(","));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as JobRow[];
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

