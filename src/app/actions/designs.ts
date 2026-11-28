"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { getProductByIdWith } from "@/lib/catalog/queries";
import type { ProductConfig } from "@/lib/catalog/types";
import { validateConfig } from "@/lib/catalog/validate";
import { enforcePrintArea } from "@/lib/design/preflight";
import type { DesignDoc, VariableData } from "@/lib/design/types";
import { createQuoteFromDesign, submitRevision, WorkflowError } from "@/lib/orders/service";
import { checkUploadedPdf } from "@/lib/print/raster";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const fail = (e: unknown): { ok: false; error: string } => {
  // expected business-rule errors go to the user; anything else is also logged for ops
  if (!(e instanceof WorkflowError)) console.error("[action]", e);
  return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
};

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

// Legacy PostScript-only .ai (pre-CS Illustrator) is refused with instructions:
// it can't be rendered server-side, so it could never get automated print files.
const UPLOAD_TYPES = ["application/pdf", "image/svg+xml", "image/png", "image/jpeg"];

/** Identify artwork from its magic bytes. Modern .ai files are PDF-compatible (%PDF); legacy ones are PostScript. */
function sniffArtwork(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  const head = new TextDecoder("utf-8", { fatal: false }).decode(b).replace(/^﻿/, "").trimStart();
  if (head.startsWith("%PDF-")) return "application/pdf";
  if (head.startsWith("%!PS-Adobe")) return "application/postscript";
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(head)) return "image/svg+xml";
  return null;
}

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
    if (input.uploadPath.includes("..")) return { ok: false, error: "Invalid upload." };
    // Never trust the browser's MIME claim or the file name: read the stored
    // object and identify it from its first bytes.
    const { data: blob, error: dlErr } = await adminClient().storage.from("artwork").download(input.uploadPath.slice("artwork/".length));
    if (dlErr || !blob) return { ok: false, error: "We couldn't read the uploaded file — please try again." };
    const sniffed = sniffArtwork(new Uint8Array(await blob.slice(0, 2048).arrayBuffer()));
    const reject = async (error: string) => {
      await adminClient().storage.from("artwork").remove([input.uploadPath.slice("artwork/".length)]);
      return { ok: false as const, error };
    };
    if (sniffed === "application/postscript") {
      return reject("That's an older PostScript-style Illustrator file. In Illustrator, use Save As → tick “Create PDF Compatible File” (or export a PDF), then upload again.");
    }
    if (!sniffed || !UPLOAD_TYPES.includes(sniffed)) return reject("That file isn't a valid PDF, SVG, AI, PNG or JPG.");
    if (sniffed === "application/pdf") {
      // PDF / modern .ai: make sure the server can actually render it into print files
      const problem = await checkUploadedPdf(new Uint8Array(await blob.arrayBuffer()));
      if (problem) return reject(problem);
    }
    input = { ...input, uploadMime: sniffed };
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
