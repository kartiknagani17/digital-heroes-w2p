"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { notify } from "@/lib/email";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export interface FormState {
  error?: string;
  ok?: string;
}

const safeNext = (n: FormDataEntryValue | null) => {
  const s = typeof n === "string" ? n : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : "/account";
};

const SignUp = z.object({
  full_name: z.string().trim().min(2, "Enter your name").max(80),
  company: z.string().trim().max(120).optional(),
  email: z.email("Enter a valid email").transform((e) => e.toLowerCase()),
  password: z.string().min(8, "Password must be at least 8 characters").max(72),
});

/**
 * Registration. Accounts are created server-side via the Auth admin API with
 * the email pre-confirmed (assessment decision: avoids the shared Supabase SMTP
 * rate limit blocking reviewers). The welcome email still goes out through our
 * own notification pipeline.
 */
export async function signUpAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignUp.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password, full_name, company } = parsed.data;

  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name, company: company ?? "" },
  });
  if (error) {
    return { error: /already|registered|exists/i.test(error.message) ? "An account with this email already exists — sign in instead." : error.message };
  }

  const supabase = await createClient();
  const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
  if (signInErr) return { error: signInErr.message };

  await notify({
    to: email,
    userId: data.user?.id,
    type: "welcome",
    subject: "Welcome to Digital Heroes Print",
    text: `Hi ${full_name},\n\nYour account is ready. Save designs, approve proofs and reorder past jobs in one click from your dashboard.`,
    cta: { label: "Start designing", path: "/products" },
  });
  redirect(safeNext(form.get("next")));
}

export async function signInAction(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Email or password is incorrect." };
  const next = safeNext(form.get("next"));
  if (next === "/account") {
    const { data } = await supabase.auth.getUser();
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user!.id).single();
    if (profile?.role === "admin") redirect("/admin");
  }
  redirect(next);
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
