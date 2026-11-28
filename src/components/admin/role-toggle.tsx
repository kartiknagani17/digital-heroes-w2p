"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setRoleAction } from "@/app/actions/admin";

export function RoleToggle({ userId, role, self }: { userId: string; role: "customer" | "admin"; self: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span className="inline-flex items-center gap-2">
      <select
        className="field w-auto py-1 text-xs"
        value={role}
        disabled={pending || self}
        onChange={(e) => {
          const next = e.target.value as "customer" | "admin";
          if (!confirm(`Change this user to ${next}?`)) return;
          start(async () => {
            const r = await setRoleAction(userId, next);
            if (!r.ok) setError(r.error);
            router.refresh();
          });
        }}
      >
        <option value="customer">customer</option>
        <option value="admin">admin</option>
      </select>
      {self && <span className="text-[10px] text-muted">you</span>}
      {error && <span className="text-xs text-bad">{error}</span>}
    </span>
  );
}
