import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import { GalleryAdmin } from "@/components/admin/gallery-admin";
import { PageHeader } from "@/components/ui";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Gallery" };

export default async function AdminGallery() {
  await requireAdmin(); // defence in depth: never rely on the layout alone
  const db = adminClient();
  const [{ data: items }, { data: divisions }] = await Promise.all([
    db.from("gallery_items").select("id, title, caption, image_url, active, product_slug, divisions(name)").order("created_at", { ascending: false }),
    db.from("divisions").select("id, name").order("sort"),
  ]);
  return (
    <div>
      <PageHeader eyebrow="Production console" title="Work gallery" />
      <GalleryAdmin
        divisions={divisions ?? []}
        items={(items ?? []).map((i) => ({ id: i.id, title: i.title, caption: i.caption, image_url: i.image_url, active: i.active, division: (i.divisions as unknown as { name: string } | null)?.name ?? "", engine: !i.image_url }))}
      />
    </div>
  );
}
