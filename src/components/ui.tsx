import clsx from "clsx";
import { STATUS_META, type OrderStatus } from "@/lib/orders/pipeline";

export function StatusBadge({ status, customer = false }: { status: OrderStatus; customer?: boolean }) {
  const m = STATUS_META[status];
  return (
    <span className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", m.tone)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {customer ? m.customer : m.label}
    </span>
  );
}

export function ProofBadge({ status, version }: { status: string; version: number }) {
  const tone =
    status === "approved"
      ? "bg-emerald-500/15 text-emerald-700"
      : status === "pending"
        ? "bg-amber-500/15 text-amber-700"
        : status === "changes_requested"
          ? "bg-red-500/15 text-red-700"
          : "bg-black/10 text-fg-2";
  return (
    <span className={clsx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider", tone)}>
      v{version} · {status.replace("_", " ")}
    </span>
  );
}

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h1 className="display text-3xl sm:text-4xl">{title}</h1>
      </div>
      {children}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="card dotgrid flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <div className="display text-xl">{title}</div>
      {children}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="card p-5">
      <div className="eyebrow">{label}</div>
      <div className="display num mt-2 text-3xl">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "ok" | "warn" | "bad"; children: React.ReactNode }) {
  const t = {
    info: "border-sky-500/35 bg-sky-500/15 text-sky-700",
    ok: "border-emerald-500/35 bg-emerald-500/15 text-emerald-700",
    warn: "border-amber-500/35 bg-amber-500/15 text-amber-700",
    bad: "border-red-500/35 bg-red-500/15 text-red-700",
  }[tone];
  return <div className={clsx("rounded-xl border px-4 py-3 text-sm", t)}>{children}</div>;
}

export const fmtDate = (d: string | null | undefined, withTime = false) =>
  d
    ? new Date(d).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Europe/London",
        ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
      })
    : "—";
