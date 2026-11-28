"use client";
import clsx from "clsx";
import { CheckCircle2, Loader2, MessageSquareWarning } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { approveProofAction, requestChangesAction } from "@/app/actions/orders";

/** Customer approval gate: approve (unlocks production files) or request changes. */
export function ProofDecision({ proofId, orderId, version }: { proofId: string; orderId: string; version: number }) {
  const [mode, setMode] = useState<"idle" | "changes">("idle");
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <div className="rounded-2xl border-2 border-amber-500/35 bg-amber-500/10 p-5">
      <div className="eyebrow mb-1 text-amber-700!">Your approval is needed</div>
      <h3 className="text-lg font-semibold">Proof v{version}</h3>
      <p className="mt-1 text-sm text-fg-2">Check spelling, numbers, colours and layout. Print files are generated only after you approve — and exactly as shown.</p>
      {mode === "idle" ? (
        <>
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#4f46ff]" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            I have checked this proof and approve it for production.
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="btn btn-primary"
              disabled={!checked || pending}
              onClick={() =>
                start(async () => {
                  const r = await approveProofAction(proofId, orderId, checked);
                  if (!r.ok) setError(r.error);
                  else router.refresh();
                })
              }
            >
              {pending ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Approve v{version}
            </button>
            <button className="btn btn-ghost" onClick={() => setMode("changes")} disabled={pending}>
              <MessageSquareWarning size={16} /> Request changes
            </button>
          </div>
        </>
      ) : (
        <div className="mt-4 space-y-3">
          <textarea className="field min-h-24" placeholder="What should change? e.g. “Make the logo bigger and change 2025 to 2026”" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button
              className="btn btn-dark"
              disabled={pending || note.trim().length < 3}
              onClick={() =>
                start(async () => {
                  const r = await requestChangesAction(proofId, orderId, note);
                  if (!r.ok) setError(r.error);
                  else router.refresh();
                })
              }
            >
              {pending ? <Loader2 size={16} className="animate-spin" /> : null} Send change request
            </button>
            <button className="btn btn-ghost" onClick={() => setMode("idle")}>Back</button>
          </div>
        </div>
      )}
      {error && <p className={clsx("mt-3 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700")}>{error}</p>}
    </div>
  );
}
