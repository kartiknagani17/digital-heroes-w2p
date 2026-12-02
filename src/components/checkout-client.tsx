"use client";
import { CreditCard, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { simulatePaymentAction, startCheckoutAction, updateQuantityAction } from "@/app/actions/orders";

export function QuantityEditor({ orderId, quantity, min, max, locked }: { orderId: string; quantity: number; min: number; max: number; locked: boolean }) {
  const [q, setQ] = useState(quantity);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (locked) return <span className="num font-semibold">{quantity.toLocaleString()}</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <input type="number" aria-label="Quantity" className="field num w-28 py-1.5" min={min} max={max} value={q} onChange={(e) => setQ(Math.floor(Number(e.target.value)))} />
      {q !== quantity && (
        <button
          className="btn btn-sm btn-dark"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await updateQuantityAction(orderId, q);
              if (!r.ok) setError(r.error);
              else {
                setError(null);
                router.refresh();
              }
            })
          }
        >
          {pending ? <Loader2 size={14} className="animate-spin" /> : "Update price"}
        </button>
      )}
      {error && <span className="text-xs text-bad">{error}</span>}
    </span>
  );
}

export function PayButton({ orderId, mode, testMode, total }: { orderId: string; mode: "stripe" | "simulated"; testMode: boolean; total: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="space-y-3">
      <button
        className="btn btn-primary w-full py-4 text-base"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await startCheckoutAction(orderId);
            if (!r.ok) return setError(r.error);
            if (r.url.startsWith("http")) window.location.href = r.url;
            else router.push(r.url);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" size={18} /> : <Lock size={17} />} {mode === "stripe" ? `Pay ${total} by card` : `Pay ${total} securely`}
      </button>
      {error && <p className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700">{error}</p>}
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
        <ShieldCheck size={14} />
        {mode === "stripe"
          ? "You pay on Stripe's secure, PCI-DSS Level 1 hosted checkout — your card details never reach our servers."
          : "Payment gateway is in simulated mode for this demo."}
      </p>
      {mode === "stripe" && testMode && (
        <p className="rounded-lg border border-dashed border-line px-3 py-2 text-center text-xs text-muted">
          Stripe test mode — no real money moves. Pay with card <span className="num font-semibold text-fg">4242 4242 4242 4242</span>, any future expiry, any CVC.
        </p>
      )}
    </div>
  );
}

export function SimulatedGateway({ orderId, total }: { orderId: string; total: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="animate-rise rounded-2xl border-2 border-dashed border-accent bg-surface-2 p-5">
      <div className="mb-1 flex items-center gap-2 font-semibold">
        <CreditCard size={18} /> Simulated payment gateway
      </div>
      <p className="text-sm text-muted">
        Card payments aren’t switched on for this demo, so this step is simulated: no card details are collected and nothing is charged. Live, this step is Stripe’s secure hosted checkout.
      </p>
      <button
        className="btn btn-dark mt-4 w-full"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await simulatePaymentAction(orderId);
            if (!r.ok) return setError(r.error);
            router.push(`/checkout/success?order=${orderId}`);
          })
        }
      >
        {pending ? <Loader2 size={16} className="animate-spin" /> : null} Complete test payment of {total}
      </button>
      {error && <p className="mt-3 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
