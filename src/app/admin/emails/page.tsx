import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import { fmtDate, PageHeader } from "@/components/ui";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Email log" };

export default async function EmailsPage() {
  await requireAdmin(); // defence in depth: never rely on the layout alone
  const { data } = await adminClient().from("notifications").select("*").order("created_at", { ascending: false }).limit(200);
  const provider = process.env.RESEND_API_KEY ? "Resend" : process.env.BREVO_API_KEY ? "Brevo" : "log-only (no provider key set)";
  return (
    <div>
      <PageHeader eyebrow="Production console" title="Email log" />
      <p className="mb-4 text-sm text-muted">Every notification is recorded here and in the customer&apos;s inbox. Delivery provider: <b>{provider}</b>.</p>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-surface-2 text-left font-mono text-[11px] uppercase tracking-wider text-muted">
            <tr>
              <th className="px-4 py-2.5 font-medium">When</th>
              <th className="px-4 py-2.5 font-medium">To</th>
              <th className="px-4 py-2.5 font-medium">Subject</th>
              <th className="px-4 py-2.5 font-medium">Type</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((n) => (
              <tr key={n.id} className="border-t border-line align-top">
                <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-muted">{fmtDate(n.created_at, true)}</td>
                <td className="px-4 py-3">{n.to_email}</td>
                <td className="px-4 py-3">
                  <details>
                    <summary className="cursor-pointer">{n.subject}</summary>
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-fg-2">{n.body_text}</pre>
                  </details>
                </td>
                <td className="px-4 py-3 font-mono text-[11px]">{n.type}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${n.status === "sent" ? "bg-emerald-500/15 text-emerald-700" : n.status === "failed" ? "bg-red-500/15 text-red-700" : "bg-surface-2 text-fg-2"}`} title={n.error ?? ""}>
                    {n.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
