import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  company: string | null;
  phone: string | null;
  role: "customer" | "admin";
  organisation_id: string | null;
  billing_address: Record<string, string>;
  notify_email: boolean;
  created_at: string;
}

/** Current user + profile (memoised per request). getUser() validates the JWT with Supabase Auth. */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { user: null, profile: null as Profile | null };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
  return { user: data.user, profile: (profile as Profile | null) ?? null };
});

export async function requireUser(next = "/account") {
  const s = await getSession();
  if (!s.user || !s.profile) redirect(`/login?next=${encodeURIComponent(next)}`);
  return { user: s.user, profile: s.profile };
}

export async function requireAdmin() {
  const s = await getSession();
  if (!s.user || !s.profile) redirect(`/login?next=/admin`);
  if (s.profile.role !== "admin") redirect("/account?denied=1");
  return { user: s.user, profile: s.profile };
}
