"use server";
/**
 * Admin-only server actions. Every action re-checks the caller's role on the
 * server (never trust the UI) before touching data with the service-role client.
 */
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { enforcePrintArea } from "@/lib/design/preflight";
import type { DesignDoc } from "@/lib/design/types";
import { issueProof, transitionOrder, WorkflowError, type Actor } from "@/lib/orders/service";
import type { OrderStatus } from "@/lib/orders/pipeline";
import { generatePrintFiles } from "@/lib/print/engine";
import { adminClient } from "@/lib/supabase/admin";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function adminActor(): Promise<Actor> {
  const { user, profile } = await getSession();
  if (!user || profile?.role !== "admin") throw new WorkflowError("Admins only.");
  return { id: user.id, label: "admin", email: profile.email };
}

const fail = (e: unknown): { ok: false; error: string } => {
  // expected business-rule errors go to the user; anything else is also logged for ops
  if (!(e instanceof WorkflowError)) console.error("[admin action]", e);
  return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
};

const refreshJob = (orderId: string) => {
  revalidatePath(`/admin/jobs/${orderId}`);
  revalidatePath("/admin/jobs");
  revalidatePath("/admin");
};

export async function advanceOrderAction(orderId: string, to: OrderStatus, note?: string): Promise<Result> {
  try {
    const actor = await adminActor();
    await transitionOrder(orderId, to, actor, note || undefined);
    refreshJob(orderId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Issue the next proof version — from the current design, or from a file the studio uploads. */
export async function issueProofAction(orderId: string, form: FormData): Promise<Result> {
  try {
    const actor = await adminActor();
    const note = String(form.get("note") ?? "").trim() || undefined;
    const file = form.get("file");
    let uploadPath: string | null = null;
    if (file instanceof File && file.size > 0) {
      if (file.size > 4 * 1024 * 1024) throw new WorkflowError("Proof files must be under 4 MB here — larger files can be attached via storage.");
      const safe = file.name.replace(/[^\w.-]+/g, "_").slice(-80);
      const path = `studio/${orderId}/${Date.now()}-${safe}`;
      const { error } = await adminClient().storage.from("artwork").upload(path, file, { contentType: file.type || "application/octet-stream" });
      if (error) throw new WorkflowError(error.message);
      uploadPath = `artwork/${path}`;
    }
    await issueProof(orderId, actor, { note, uploadPath });
    refreshJob(orderId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function regenerateFilesAction(orderId: string): Promise<Result<{ count: number }>> {
  try {
    await adminActor();
    const r = await generatePrintFiles(orderId);
    refreshJob(orderId);
    return { ok: true, count: r.count };
  } catch (e) {
    return fail(e);
  }
}

export async function saveAdminNoteAction(orderId: string, note: string): Promise<Result> {
  try {
    const actor = await adminActor();
    const db = adminClient();
    const { error } = await db
      .from("order_admin_notes")
      .upsert({ order_id: orderId, note: note.slice(0, 2000), updated_by: actor.id, updated_at: new Date().toISOString() }, { onConflict: "order_id" });
    if (error) {
      // table missing → migration 0002 not applied yet: keep using the legacy column
      const missing = error.code === "42P01" || error.code === "PGRST205" || /order_admin_notes/.test(error.message);
      if (!missing) throw new WorkflowError(error.message);
      const legacy = await db.from("orders").update({ admin_note: note.slice(0, 2000) }).eq("id", orderId);
      if (legacy.error) throw new WorkflowError(legacy.error.message);
    }
    refreshJob(orderId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------- users --
export async function setRoleAction(userId: string, role: "customer" | "admin"): Promise<Result> {
  try {
    const actor = await adminActor();
    if (userId === actor.id && role !== "admin") throw new WorkflowError("You can't remove your own admin role.");
    await adminClient().from("profiles").update({ role }).eq("id", userId);
    revalidatePath("/admin/users");
    revalidatePath(`/admin/users/${userId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Deactivate / reactivate an account. Uses a Supabase Auth ban, so the user can
 * no longer sign in or refresh their session; getSession() also treats a banned
 * user as signed out. Their orders, proofs and files are kept untouched.
 */
export async function setUserActiveAction(userId: string, active: boolean): Promise<Result> {
  try {
    const actor = await adminActor();
    if (userId === actor.id) throw new WorkflowError("You can't deactivate your own account.");
    const db = adminClient();
    if (!active) {
      const { data: target } = await db.from("profiles").select("role").eq("id", userId).maybeSingle();
      if (!target) throw new WorkflowError("User not found.");
      if (target.role === "admin") throw new WorkflowError("Change this admin to a customer before deactivating them.");
    }
    const { error } = await db.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
    if (error) throw new Error(error.message);
    revalidatePath("/admin/users");
    revalidatePath(`/admin/users/${userId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------- products --
const n = (v: FormDataEntryValue | null, d = 0) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : d;
};

// ------------------------------------------------------ catalogue: create --
const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60);

const DIVISION_ICONS = ["sticker", "flag", "bike", "stamp", "trophy", "scissors", "package"];

/** New product division. Starts hidden from the storefront until it is switched on. */
export async function createDivisionAction(form: FormData): Promise<Result<{ id: string }>> {
  try {
    await adminActor();
    const name = String(form.get("name") ?? "").trim().slice(0, 80);
    if (!name) throw new WorkflowError("Give the division a name.");
    const slug = slugify(String(form.get("slug") ?? "") || name);
    if (!slug) throw new WorkflowError("Enter a URL slug.");
    const accent = String(form.get("accent") ?? "");
    const icon = String(form.get("icon") ?? "package");
    const db = adminClient();
    const { data: last } = await db.from("divisions").select("sort").order("sort", { ascending: false }).limit(1).maybeSingle();
    const { data, error } = await db
      .from("divisions")
      .insert({
        name,
        slug,
        tagline: String(form.get("tagline") ?? "").slice(0, 160) || null,
        accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : null,
        icon: DIVISION_ICONS.includes(icon) ? icon : "package",
        sort: (last?.sort ?? 0) + 1,
        active: form.get("active") === "on",
      })
      .select("id")
      .single();
    if (error) throw new WorkflowError(error.code === "23505" ? `A division with the slug “${slug}” already exists.` : error.message);
    revalidatePath("/admin/products");
    revalidatePath("/products");
    revalidatePath("/");
    return { ok: true, id: data.id };
  } catch (e) {
    return fail(e);
  }
}

export async function setDivisionActiveAction(divisionId: string, active: boolean): Promise<Result> {
  try {
    await adminActor();
    const { error } = await adminClient().from("divisions").update({ active }).eq("id", divisionId);
    if (error) throw new WorkflowError(error.message);
    revalidatePath("/admin/products");
    revalidatePath("/products");
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * New product. Products are parameter-driven, so a new one starts as a copy
 * of an existing product's sizing, pricing, print spec, materials, volume
 * tiers and templates (re-sized), then is tuned on its edit page. It is
 * created hidden ("Live in store" off) so nothing half-configured is sold.
 */
export async function createProductAction(form: FormData): Promise<Result<{ id: string }>> {
  try {
    await adminActor();
    const db = adminClient();
    const name = String(form.get("name") ?? "").trim().slice(0, 120);
    if (!name) throw new WorkflowError("Give the product a name.");
    const divisionId = String(form.get("division_id") ?? "");
    const baseId = String(form.get("base_id") ?? "");
    const slug = slugify(String(form.get("slug") ?? "") || name);
    const [{ data: division }, { data: base }] = await Promise.all([
      db.from("divisions").select("id").eq("id", divisionId).maybeSingle(),
      db.from("products").select("*, product_materials(*), price_tiers(*), templates(*)").eq("id", baseId).maybeSingle(),
    ]);
    if (!division) throw new WorkflowError("Choose a division.");
    if (!base) throw new WorkflowError("Choose a product to start from.");

    const { id: _id, created_at: _c, updated_at: _u, product_materials, price_tiers, templates, ...fields } = base;
    void _id;
    void _c;
    void _u;
    const { data: product, error } = await db
      .from("products")
      .insert({ ...fields, name, slug, division_id: division.id, summary: String(form.get("summary") ?? "").slice(0, 300) || fields.summary, active: false })
      .select("id")
      .single();
    if (error) throw new WorkflowError(error.code === "23505" ? `A product with the slug “${slug}” already exists.` : error.message);

    const strip = <T extends Record<string, unknown>>(rows: T[]) =>
      rows.map(({ id: _i, product_id: _p, created_at: _ca, ...r }) => {
        void _i;
        void _p;
        void _ca;
        return { ...r, product_id: product.id };
      });
    const copies = [
      product_materials?.length ? db.from("product_materials").insert(strip(product_materials)) : null,
      price_tiers?.length ? db.from("price_tiers").insert(strip(price_tiers)) : null,
      templates?.length ? db.from("templates").insert(strip(templates)) : null,
    ].filter(Boolean);
    const results = await Promise.all(copies);
    const failed = results.find((r) => r?.error);
    if (failed?.error) {
      await db.from("products").delete().eq("id", product.id); // children cascade
      throw new WorkflowError(failed.error.message);
    }
    revalidatePath("/admin/products");
    return { ok: true, id: product.id };
  } catch (e) {
    return fail(e);
  }
}

export async function updateProductAction(productId: string, form: FormData): Promise<Result> {
  try {
    await adminActor();
    const db = adminClient();
    const { data: current } = await db.from("products").select("pricing, print_spec").eq("id", productId).single();
    if (!current) throw new WorkflowError("Product not found.");
    const patch = {
      name: String(form.get("name") ?? "").slice(0, 120),
      summary: String(form.get("summary") ?? "").slice(0, 300),
      active: form.get("active") === "on",
      min_width_mm: n(form.get("min_width_mm")),
      max_width_mm: n(form.get("max_width_mm")),
      min_height_mm: n(form.get("min_height_mm")),
      max_height_mm: n(form.get("max_height_mm")),
      min_qty: Math.max(1, Math.floor(n(form.get("min_qty"), 1))),
      max_qty: Math.max(1, Math.floor(n(form.get("max_qty"), 1000))),
      turnaround_days: Math.max(1, Math.floor(n(form.get("turnaround_days"), 3))),
      pricing: {
        ...current.pricing,
        setupFee: n(form.get("setupFee")),
        baseUnit: n(form.get("baseUnit")),
        ratePerCm2: n(form.get("ratePerCm2")),
        minUnit: n(form.get("minUnit")),
        shapeSurcharge: n(form.get("shapeSurcharge"), 1) || 1,
      },
      print_spec: { ...current.print_spec, bleedMm: n(form.get("bleedMm")), safeMm: n(form.get("safeMm")), dpi: Math.max(72, n(form.get("dpi"), 300)) },
    };
    if (patch.min_width_mm > patch.max_width_mm || patch.min_height_mm > patch.max_height_mm) throw new WorkflowError("Minimum size can't exceed maximum.");
    if (patch.min_qty > patch.max_qty) throw new WorkflowError("Minimum quantity can't exceed maximum.");
    const { error } = await db.from("products").update(patch).eq("id", productId);
    if (error) throw new WorkflowError(error.message);
    revalidatePath("/admin/products");
    revalidatePath(`/admin/products/${productId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveTiersAction(productId: string, tiers: { min_qty: number; discount_pct: number }[]): Promise<Result> {
  try {
    await adminActor();
    const clean = tiers
      .filter((t) => t.min_qty > 0 && t.discount_pct >= 0 && t.discount_pct < 90)
      .map((t) => ({ product_id: productId, min_qty: Math.floor(t.min_qty), discount_pct: Math.round(t.discount_pct * 100) / 100 }));
    const uniq = [...new Map(clean.map((t) => [t.min_qty, t])).values()];
    const db = adminClient();
    await db.from("price_tiers").delete().eq("product_id", productId);
    if (uniq.length) await db.from("price_tiers").insert(uniq);
    revalidatePath(`/admin/products/${productId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveMaterialAction(productId: string, m: { id?: string; name: string; description: string; price_multiplier: number; swatch: string; active: boolean }): Promise<Result> {
  try {
    await adminActor();
    if (!m.name.trim()) throw new WorkflowError("Material needs a name.");
    const row = { product_id: productId, name: m.name.slice(0, 80), description: m.description.slice(0, 160), price_multiplier: Math.max(0.1, m.price_multiplier || 1), swatch: m.swatch, active: m.active };
    const db = adminClient();
    const { error } = m.id ? await db.from("product_materials").update(row).eq("id", m.id) : await db.from("product_materials").insert({ ...row, sort: 99 });
    if (error) throw new WorkflowError(error.message);
    revalidatePath(`/admin/products/${productId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveTemplateAction(productId: string, name: string, document: DesignDoc): Promise<Result> {
  try {
    await adminActor();
    const db = adminClient();
    const { data: product } = await db.from("products").select("print_spec").eq("id", productId).single();
    if (!product) throw new WorkflowError("Product not found.");
    const { error } = await db.from("templates").insert({ product_id: productId, name: name.slice(0, 80), document: enforcePrintArea(document, product.print_spec), sort: 50 });
    if (error) throw new WorkflowError(error.message);
    revalidatePath(`/admin/products/${productId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function toggleTemplateAction(id: string, active: boolean, productId: string): Promise<Result> {
  try {
    await adminActor();
    await adminClient().from("templates").update({ active }).eq("id", id);
    revalidatePath(`/admin/products/${productId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ----------------------------------------------------------------- gallery --
export async function addGalleryItemAction(form: FormData): Promise<Result> {
  try {
    await adminActor();
    const file = form.get("image");
    const title = String(form.get("title") ?? "").trim();
    const division_id = String(form.get("division_id") ?? "");
    if (!title || !division_id) throw new WorkflowError("Title and division are required.");
    if (!(file instanceof File) || file.size === 0) throw new WorkflowError("Choose a photo.");
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new WorkflowError("Use a PNG, JPG or WebP photo.");
    if (file.size > 4 * 1024 * 1024) throw new WorkflowError("Photos must be under 4 MB.");
    const db = adminClient();
    const path = `work/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
    const { error } = await db.storage.from("gallery").upload(path, file, { contentType: file.type });
    if (error) throw new WorkflowError(error.message);
    const { data: pub } = db.storage.from("gallery").getPublicUrl(path);
    await db.from("gallery_items").insert({
      division_id,
      title: title.slice(0, 100),
      caption: String(form.get("caption") ?? "").slice(0, 240),
      client: String(form.get("client") ?? "").slice(0, 80),
      image_url: pub.publicUrl,
      sort: 0,
    });
    revalidatePath("/gallery");
    revalidatePath("/admin/gallery");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function toggleGalleryItemAction(id: string, active: boolean): Promise<Result> {
  try {
    await adminActor();
    await adminClient().from("gallery_items").update({ active }).eq("id", id);
    revalidatePath("/gallery");
    revalidatePath("/admin/gallery");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
