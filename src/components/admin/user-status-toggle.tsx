"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setUserActiveAction } from "@/app/actions/admin";

/** Deactivate / reactivate a user's account (admin console). */
export function UserStatusToggle({ userId, active, disabled }: { userId: string; active: boolean; disabled?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className={active ? "btn btn-sm btn-ghost text-bad" : "btn btn-sm btn-dark"}
        disabled={pending || disabled}
        onClick={() => {
          const msg = active
            ? "Deactivate this account? They will be signed out and can't sign in again until reactivated. Their orders are kept."
            : "Reactivate this account so they can sign in again?";
          if (!confirm(msg)) return;
          setError(null);
          start(async () => {
            const r = await setUserActiveAction(userId, !active);
            if (!r.ok) setError(r.error);
            router.refresh();
          });
        }}
      >
        {pending ? "Saving…" : active ? "Deactivate" : "Reactivate"}
      </button>
      {error && <span className="text-xs text-bad">{error}</span>}
    </span>
  );
}
