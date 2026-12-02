import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "/account" } = await searchParams;
  const { user } = await getSession();
  if (user) redirect(next);
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to approve proofs, track jobs and reorder.">
      <LoginForm next={next} />
    </AuthShell>
  );
}
