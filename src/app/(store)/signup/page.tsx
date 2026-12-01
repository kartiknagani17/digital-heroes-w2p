import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignupForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Create account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "/account" } = await searchParams;
  const { user } = await getSession();
  if (user) redirect(next);
  return (
    <AuthShell title="Create your account" subtitle="Free forever. You only pay per order.">
      <SignupForm next={next} />
    </AuthShell>
  );
}
