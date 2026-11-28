"use client";
import { Loader2, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reorderAction } from "@/app/actions/orders";

/** One-click reorder: clones the approved artwork into a new quote and opens checkout. */
export function ReorderButton({ orderId, compact = false }: { orderId: string; compact?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        className={compact ? "btn btn-sm btn-dark" : "btn btn-dark"}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await reorderAction(orderId);
            if (!r.ok) setError(r.error);
            else router.push(`/checkout/${r.orderId}`);
          })
        }
      >
        {pending ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} Reorder
      </button>
      {error && <span className="max-w-48 text-right text-xs text-bad">{error}</span>}
    </span>
  );
}
