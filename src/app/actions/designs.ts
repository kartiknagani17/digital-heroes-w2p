"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { getProductByIdWith } from "@/lib/catalog/queries";
import type { ProductConfig } from "@/lib/catalog/types";
import { validateConfig } from "@/lib/catalog/validate";
import { enforcePrintArea } from "@/lib/design/preflight";
import type { DesignDoc, VariableData } from "@/lib/design/types";
import { createQuoteFromDesign, submitRevision, WorkflowError } from "@/lib/orders/service";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const fail = (e: unknown): { ok: false; error: string } => ({
  ok: false,
  error: e instanceof WorkflowError ? e.message : e instanceof Error ? e.message : "Something went wrong.",
});

const MAX_ROWS = 2000;

function cleanVars(v: VariableData | null | undefined): VariableData | null {
  if (!v || !Array.isArray(v.rows) || !Array.isArray(v.headers)) return null;
  if (v.rows.length > MAX_ROWS) throw new WorkflowError(`CSV merge is limited to ${MAX_ROWS} rows per order.`);
  const headers = v.headers.map((h) => String(h).slice(0, 60)).slice(0, 30);
  const rows = v.rows.map((r) => Object.fromEntries(headers.map((h) => [h, String(r[h] ?? "").slice(0, 200)])));
  return { fileName: String(v.fileName ?? "data.csv").slice(0, 120), headers, rows };
}

export interface SaveDesignInput {
  id?: string | null;
  productId: string;
  templateId?: string | null;
  name: string;
  config: ProductConfig;
  document: DesignDoc;
  variableData?: VariableData | null;
}

/** Save (insert or update) a designer document. RLS guarantees ownership. */
export async function saveDesignAction(input: SaveDesignInput): Promise<Result<{ id: string }>> {
  try {
    const { user } = await getSession();
    if (!user) return { ok: false, error: "Sign in to save your design." };
    const product = await getProductByIdWith(adminClient(), input.productId);
    if (!product) return { ok: false, error: "Unknown product." };
    const { config } = validateConfig(product, input.config);
    const document = enforcePrintArea({ ...input.document, widthMm: config.widthMm, heightMm: config.heightMm, shape: config.shape }, product.print_spec);
    const row = {
      user_id: user.id,
      product_id: product.id,
      template_id: input.templateId ?? null,
      name: (input.name || "Untitled design").slice(0, 80),
      config,
      document,
      source: "designer" as const,
      variable_data: cleanVars(input.variableData),
      is_saved: true,
    };
    const supabase = await createClient();
    if (input.id) {
      const { data, error } = await supabase.from("designs").update(row).eq("id", input.id).eq("user_id", user.id).select("id").single();
      if (error || !data) return { ok: false, error: error?.message ?? "Design not found." };
      revalidatePath("/account/designs");
      return { ok: true, id: data.id };
    }
    const { data, error } = await supabase.from("designs").insert(row).select("id").single();
    if (error || !data) return { ok: false, error: error?.message ?? "Could not save." };
    revalidatePath("/account/designs");
    return { ok: true, id: data.id };
  } catch (e) {
    return fail(e);
  }
}

/** Turn a saved design into a priced quote and send the customer to checkout. */
export async function quoteDesignAction(designId: string): Promise<Result<{ orderId: string }>> {
  try {
    const { user } = await getSession();
    if (!user) return { ok: false, error: "Sign in to continue." };
    const order = await createQuoteFromDesign(user.id, designId);
    return { ok: true, orderId: order.id };
  } catch (e) {
    return fail(e);
  }
}

/** Customer revision after "request changes": save + issue the next proof version. */
export async function submitRevisionAction(designInput: SaveDesignInput, orderId: string): Promise<Result<{ id: string }>> {
  try {
    const saved = await saveDesignAction(designInput);
    if (!saved.ok) return saved;
    const { user } = await getSession();
    await submitRevision(user!.id, orderId, user!.email ?? "");
    revalidatePath(`/account/orders/${orderId}`);
    return { ok: true, id: saved.id };
  } catch (e) {
    return fail(e);
  }
}

const UPLOAD_TYPES = ["application/pdf", "image/svg+xml", "image/png", "image/jpeg", "application/postscript", "application/illustrator"];

/** Upload path: customer supplies finished artwork (PDF, SVG, AI, PNG, JPG). */
export async function createUploadQuoteAction(input: {
  productId: string;
  config: ProductConfig;
  uploadPath: string;
  uploadName: string;
  uploadMime: string;
}): Promise<Result<{ orderId: string }>> {
  try {
    const { user } = await getSession();
    if (!user) return { ok: false, error: "Sign in to continue." };
    // the object must live in the caller's own folder of the artwork bucket
    if (!input.uploadPath.startsWith(`artwork/${user.id}/`)) return { ok: false, error: "Invalid upload." };
    const ext = input.uploadName.split(".").pop()?.toLowerCase() ?? "";
    if (!UPLOAD_TYPES.includes(input.uploadMime) && !["pdf", "svg", "ai", "png", "jpg", "jpeg"].includes(ext)) {
      return { ok: false, error: "Upload a PDF, SVG, AI, PNG or JPG file." };
    }
    const product = await getProductByIdWith(adminClient(), input.productId);
    if (!product) return { ok: false, error: "Unknown product." };
    const check = validateConfig(product, input.config);
    if (!check.ok) return { ok: false, error: check.errors.join(" ") };
    const supabase = await createClient();
    const { data: design, error } = await supabase
      .from("designs")
      .insert({
        user_id: user.id,
        product_id: product.id,
        name: input.uploadName.slice(0, 80),
        config: check.config,
        source: "upload",
        upload_path: input.uploadPath,
        upload_name: input.uploadName.slice(0, 120),
        upload_mime: input.uploadMime,
        is_saved: true,
      })
      .select("id")
      .single();
    if (error || !design) return { ok: false, error: error?.message ?? "Could not save upload." };
    const order = await createQuoteFromDesign(user.id, design.id);
    return { ok: true, orderId: order.id };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteDesignAction(id: string): Promise<Result> {
  const supabase = await createClient();
  // designs referenced by orders keep their row (FK set null) — history stays intact via proof snapshots
  const { error } = await supabase.from("designs").update({ is_saved: false }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/account/designs");
  revalidatePath("/account");
  return { ok: true };
}

export async function renameDesignAction(id: string, name: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.from("designs").update({ name: name.slice(0, 80) }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/account/designs");
  return { ok: true };
}
