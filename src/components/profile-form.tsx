"use client";
import { useActionState } from "react";
import { updateProfileAction } from "@/app/actions/orders";
import type { Profile } from "@/lib/auth";

export function ProfileForm({ profile }: { profile: Profile }) {
  const [state, action, pending] = useActionState(updateProfileAction, {});
  const a = profile.billing_address ?? {};
  return (
    <form action={action} className="card space-y-6 p-6 sm:p-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <F label="Full name" name="full_name" defaultValue={profile.full_name ?? ""} required />
        <F label="Company" name="company" defaultValue={profile.company ?? ""} />
        <div>
          <span className="label">Email</span>
          <div className="field bg-surface-2 text-muted">{profile.email}</div>
        </div>
        <F label="Phone" name="phone" type="tel" defaultValue={profile.phone ?? ""} />
      </div>
      <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <legend className="eyebrow mb-3">Billing & delivery address</legend>
        <F label="Address line 1" name="line1" defaultValue={a.line1 ?? ""} />
        <F label="Address line 2" name="line2" defaultValue={a.line2 ?? ""} />
        <F label="Town / city" name="city" defaultValue={a.city ?? ""} />
        <F label="Postcode" name="postcode" defaultValue={a.postcode ?? ""} />
        <F label="Country" name="country" defaultValue={a.country ?? "United Kingdom"} />
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="notify_email" defaultChecked={profile.notify_email} className="h-4 w-4 accent-[#4f46ff]" />
        Email me order updates, proof notifications and completion alerts
      </label>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save profile"}</button>
        {state.ok && <span className="text-sm text-ok">{state.ok}</span>}
        {state.error && <span className="text-sm text-bad">{state.error}</span>}
      </div>
    </form>
  );
}

function F({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input className="field" {...props} />
    </label>
  );
}
