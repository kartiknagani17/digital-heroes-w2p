import type { Metadata } from "next";
import { ProfileForm } from "@/components/profile-form";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { profile } = await requireUser("/account/profile");
  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow="Account" title="Profile & settings" />
      <ProfileForm profile={profile} />
    </div>
  );
}
