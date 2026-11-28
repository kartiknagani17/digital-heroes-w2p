import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { PRINT_BUCKET } from "@/lib/print/engine";
import { adminClient } from "@/lib/supabase/admin";

/** Admin-only download of a production file via a short-lived signed URL. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile } = await getSession();
  if (profile?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const db = adminClient();
  const { data: file } = await db.from("print_files").select("storage_path, file_name").eq("id", id).maybeSingle();
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data, error } = await db.storage.from(PRINT_BUCKET).createSignedUrl(file.storage_path, 120, { download: file.file_name });
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Could not sign" }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
