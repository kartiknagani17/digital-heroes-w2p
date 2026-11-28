"use client";
import { ArrowRight, Ban, FileUp, Loader2, RefreshCw, Send, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { advanceOrderAction, approveOnBehalfAction, issueProofAction, markPaidOfflineAction, regenerateFilesAction, saveAdminNoteAction } from "@/app/actions/admin";
import { nextStatus, STATUS_META, type OrderStatus } from "@/lib/orders/pipeline";

type R = { ok: true } | { ok: false; error: string };

function useRun() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<R>, okText: string) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { tone: "ok", text: okText } : { tone: "bad", text: r.error });
      if (r.ok) router.refresh();
    });
  return { pending, msg, run };
}

export function JobActions({
  orderId,
  status,
  paid,
  pendingProofId,
  pendingProofVersion,
  canIssueProof,
  hasApproved,
  adminNote,
}: {
  orderId: string;
  status: OrderStatus;
  paid: boolean;
  pendingProofId: string | null;
  pendingProofVersion: number | null;
  canIssueProof: boolean;
  hasApproved: boolean;
  adminNote: string | null;
}) {
  const { pending, msg, run } = useRun();
  const [note, setNote] = useState("");
  const [ref, setRef] = useState("");
  const [onBehalf, setOnBehalf] = useState("");
  const [memo, setMemo] = useState(adminNote ?? "");
  const fileRef = useRef<HTMLInputElement>(null);
  const next = nextStatus(status);
  // stages that are reached through their own gate rather than a plain "advance"
  const gated: OrderStatus[] = ["order", "proof", "production"];

  return (
    <div className="space-y-4">
      {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.tone === "ok" ? "bg-emerald-500/15 text-emerald-700" : "bg-red-500/15 text-red-700"}`}>{msg.text}</p>}

      {!paid && status === "quote" && (
        <div className="card space-y-2 p-4">
          <div className="font-semibold">Record offline payment</div>
          <p className="text-xs text-muted">For BACS / invoice customers. Moves the job to ORDER and starts proofing.</p>
          <input className="field" placeholder="Payment reference" value={ref} onChange={(e) => setRef(e.target.value)} />
          <button className="btn btn-dark w-full" disabled={pending} onClick={() => run(() => markPaidOfflineAction(orderId, ref), "Marked as paid.")}>
            <Wallet size={15} /> Mark paid
          </button>
        </div>
      )}

      {canIssueProof && (
        <div className="card space-y-2 p-4">
          <div className="font-semibold">Issue proof {pendingProofVersion ? `(replaces pending v${pendingProofVersion})` : ""}</div>
          <p className="text-xs text-muted">Generated from the customer&apos;s current artwork — or attach a corrected file from the studio.</p>
          <textarea className="field min-h-16 text-sm" placeholder="Note to customer (what changed)" value={note} onChange={(e) => setNote(e.target.value)} />
          <input ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.svg" className="block w-full text-xs file:mr-2 file:rounded-full file:border-0 file:bg-surface-2 file:px-3 file:py-1.5" />
          <button
            className="btn btn-primary w-full"
            disabled={pending}
            onClick={() => {
              const fd = new FormData();
              fd.set("note", note);
              const f = fileRef.current?.files?.[0];
              if (f) fd.set("file", f);
              run(() => issueProofAction(orderId, fd), "Proof issued and customer notified.");
            }}
          >
            {pending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Issue proof
          </button>
        </div>
      )}

      {pendingProofId && (
        <div className="card space-y-2 p-4">
          <div className="font-semibold">Approval received offline?</div>
          <p className="text-xs text-muted">Record it here — logged against your account with your note.</p>
          <input className="field text-sm" placeholder="e.g. Approved by phone, 14:05, J. Smith" value={onBehalf} onChange={(e) => setOnBehalf(e.target.value)} />
          <button className="btn btn-ghost w-full" disabled={pending} onClick={() => run(() => approveOnBehalfAction(pendingProofId, orderId, onBehalf), "Approved — files generated.")}>
            Approve v{pendingProofVersion} on behalf
          </button>
        </div>
      )}

      <div className="card space-y-2 p-4">
        <div className="font-semibold">Pipeline</div>
        {next && !gated.includes(next) && (
          <button className="btn btn-dark w-full" disabled={pending} onClick={() => run(() => advanceOrderAction(orderId, next), `Moved to ${STATUS_META[next].label}.`)}>
            Advance to {STATUS_META[next].label} <ArrowRight size={15} />
          </button>
        )}
        {next && gated.includes(next) && (
          <p className="text-xs text-muted">
            Next stage ({STATUS_META[next].label}) is gated:{" "}
            {next === "order" ? "requires payment." : next === "proof" ? "issue a proof." : "the customer must approve the proof."}
          </p>
        )}
        {hasApproved && (
          <button className="btn btn-ghost w-full" disabled={pending} onClick={() => run(() => regenerateFilesAction(orderId), "Print files regenerated.")}>
            <RefreshCw size={15} /> Regenerate print files
          </button>
        )}
        {!["completed", "cancelled", "production"].includes(status) && (
          <button
            className="btn btn-ghost w-full text-bad"
            disabled={pending}
            onClick={() => confirm("Cancel this order? The customer will be notified.") && run(() => advanceOrderAction(orderId, "cancelled"), "Order cancelled.")}
          >
            <Ban size={15} /> Cancel order
          </button>
        )}
      </div>

      <div className="card space-y-2 p-4">
        <div className="font-semibold">Internal note</div>
        <textarea className="field min-h-20 text-sm" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Visible to staff only" />
        <button className="btn btn-sm btn-ghost" disabled={pending} onClick={() => run(() => saveAdminNoteAction(orderId, memo), "Note saved.")}>
          <FileUp size={14} /> Save note
        </button>
      </div>
    </div>
  );
}
