import { AdminNav } from "@/components/admin/admin-nav";
import { requireAdmin } from "@/lib/auth";

export const maxDuration = 300; // approvals / regeneration run the print engine (bulk CSV jobs)

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireAdmin();
  return (
    <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[210px_1fr] lg:py-8">
      <AdminNav email={profile.email} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
