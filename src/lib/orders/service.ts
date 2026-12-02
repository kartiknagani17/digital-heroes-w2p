import "server-only";
/**
 * Order workflows. Every function here runs on the server, re-validates and
 * re-prices from catalogue data, and writes through the service-role client
 * only AFTER the caller has been authorised. All state changes are logged to
 * order_events / proof_events and trigger notifications.
 */
import { getProductByIdWith } from "../catalog/queries";
import type { ProductConfig, ProductFull } from "../catalog/types";
import { validateConfig } from "../catalog/validate";
import { loadServerFonts } from "../design/fonts-server";
import { enforcePrintArea, hasBlockingIssues, preflight } from "../design/preflight";
import { buildScene, fontsUsed } from "../design/render";
import type { DesignDoc, VariableData } from "../design/types";
import { notify, notifyAdmins } from "../email";
import { calculatePrice, DEFAULT_VAT_RATE, formatMoney } from "../pricing";
import { generatePrintFiles } from "../print/engine";
import { adminClient } from "../supabase/admin";
import { ALLOWED, STATUS_META, type OrderStatus } from "./pipeline";

export class WorkflowError extends Error {}

export interface Actor {
  id: string | null;
  label: "system" | "customer" | "admin";
  email?: string | null;
}

const SYSTEM: Actor = { id: null, label: "system" };

async function getVatRate(): Promise<number> {
  const { data } = await adminClient().from("app_settings").select("value").eq("key", "vat_rate").maybeSingle();
  const v = Number(data?.value);
  return Number.isFinite(v) && v >= 0 && v < 1 ? v : DEFAULT_VAT_RATE;
}

async function profileOf(userId: string) {
  const { data } = await adminClient().from("profiles").select("id, email, full_name").eq("id", userId).single();
  return data as { id: string; email: string; full_name: string | null };
}

// ----------------------------------------------------------------- pricing --
export async function priceFor(product: ProductFull, config: ProductConfig) {
  const material = product.materials.find((m) => m.id === config.materialId);
  return calculatePrice({
    pricing: product.pricing,
    tiers: product.tiers,
    materialMultiplier: material?.price_multiplier ?? 1,
    config,
    vatRate: await getVatRate(),
  });
}

/**
 * Validate artwork server-side: snap to print area, run preflight with real
 * fonts (including every CSV row for overflow) and return the safe document.
 */
export async function validateArtwork(doc: DesignDoc, product: ProductFull, vars: VariableData | null) {
  const safe = enforcePrintArea(doc, product.print_spec);
  const fonts = await loadServerFonts(fontsUsed(safe));
  const rows = vars?.rows?.length ? vars.rows : [null];
  const issues = preflight(safe, product.print_spec, buildScene(safe, product.print_spec, fonts, rows[0]), vars);
  // row-by-row overflow check for variable data
  if (vars?.rows?.length) {
    for (let i = 1; i < rows.length; i++) {
      const scene = buildScene(safe, product.print_spec, fonts, rows[i]);
      const bad = Object.entries(scene.fits).find(([, f]) => f.overflow);
      if (bad) {
        issues.push({ level: "error", code: "row-overflow", elementId: bad[0], message: `CSV row ${i + 1} does not fit its text box even at minimum size.` });
        break;
      }
    }
  }
  return { doc: safe, issues };
}

/**
 * Storage references inside customer artwork must point at that customer's own
 * folder in the `artwork` bucket. Without this a crafted design (or upload row,
 * which customers can write through RLS) could pull another customer's files —
 * or production files — into its own proofs and print output.
 */
export function assertOwnStorageRefs(userId: string, doc: DesignDoc | null, uploadPath?: string | null) {
  const own = `artwork/${userId}/`;
  if (uploadPath && !uploadPath.startsWith(own)) throw new WorkflowError("Artwork file not found.");
  for (const el of doc?.elements ?? []) {
    if (el.type !== "image") continue;
    const src = (el as { src: string }).src;
    if (src.startsWith("storage:") && !src.startsWith(`storage:${own}`)) throw new WorkflowError("An image in this design is not available.");
  }
}

/** How many CSV rows an order line was priced for. */
function paidRows(config: ProductConfig) {
  return Math.floor(Number(config.quantity) / Math.max(1, Number(config.copiesPerRow ?? 1)));
}

/**
 * A paid job's artwork may change, but not what was paid for: size, shape and
 * the number of CSV rows are locked to the order line. Returns the document
 * re-sized to the paid configuration.
 */
function lockToPaidConfig(doc: DesignDoc, vars: VariableData | null, item: { config: ProductConfig }) {
  const cfg = item.config;
  const rows = vars?.rows?.length ?? 0;
  if (rows > 0 && rows > paidRows(cfg)) {
    throw new WorkflowError(`This order was paid for ${paidRows(cfg)} CSV rows; the revision has ${rows}. Remove rows, or place a new order for the extra ones.`);
  }
  if (Math.abs(doc.widthMm - cfg.widthMm) > 0.01 || Math.abs(doc.heightMm - cfg.heightMm) > 0.01 || (cfg.shape && doc.shape !== cfg.shape)) {
    throw new WorkflowError(`Size and shape are fixed once an order is paid (${cfg.widthMm} × ${cfg.heightMm} mm${cfg.shape ? `, ${cfg.shape}` : ""}). Place a new order for a different size.`);
  }
  return doc;
}

// ------------------------------------------------------------------ quotes --
/** Create an order in QUOTE status from a saved design (designer or upload). */
export async function createQuoteFromDesign(userId: string, designId: string, opts: { reorderOf?: string | null } = {}) {
  const db = adminClient();
  const { data: design } = await db.from("designs").select("*").eq("id", designId).single();
  if (!design || design.user_id !== userId) throw new WorkflowError("Design not found.");
  const product = await getProductByIdWith(db, design.product_id);
  if (!product || !product.active) throw new WorkflowError("This product is no longer available.");

  const vars = (design.variable_data as VariableData | null) ?? null;
  const check = validateConfig(product, design.config as ProductConfig);
  const config = check.config;
  if (vars?.rows?.length) config.quantity = Math.max(product.min_qty, vars.rows.length * (config.copiesPerRow ?? 1));
  const recheck = validateConfig(product, config);
  if (!recheck.ok) throw new WorkflowError(recheck.errors.join(" "));

  if (design.source === "designer") {
    if (!design.document) throw new WorkflowError("This design has no artwork yet.");
    assertOwnStorageRefs(userId, design.document as DesignDoc);
    const { doc, issues } = await validateArtwork(design.document as DesignDoc, product, vars);
    if (hasBlockingIssues(issues)) throw new WorkflowError(issues.filter((i) => i.level === "error").map((i) => i.message).join(" "));
    await db.from("designs").update({ document: doc, config }).eq("id", design.id);
  } else if (!design.upload_path) {
    throw new WorkflowError("Upload your artwork file first.");
  } else if (!opts.reorderOf) {
    // reorders carry the original approved proof's file (possibly studio-supplied); it is re-read from that proof at payment
    assertOwnStorageRefs(userId, null, design.upload_path);
  }

  const price = await priceFor(product, config);
  const material = product.materials.find((m) => m.id === config.materialId)!;

  const { data: order, error } = await db
    .from("orders")
    .insert({
      user_id: userId,
      status: "quote",
      subtotal_ex_vat: price.subtotalExVat,
      discount_ex_vat: price.discountAmount,
      vat_rate: price.vatRate,
      vat_amount: price.vat,
      total_inc_vat: price.totalIncVat,
      reorder_of: opts.reorderOf ?? null,
    })
    .select("*")
    .single();
  if (error || !order) throw new WorkflowError(error?.message ?? "Could not create order.");

  const { error: itemErr } = await db.from("order_items").insert({
    order_id: order.id,
    product_id: product.id,
    design_id: design.id,
    product_snapshot: {
      slug: product.slug,
      name: product.name,
      division: product.division.name,
      division_slug: product.division.slug,
      material: material.name,
      material_swatch: material.swatch,
      print_spec: product.print_spec,
      turnaround_days: product.turnaround_days,
    },
    config,
    quantity: config.quantity,
    unit_price_ex_vat: price.unitNet,
    line_subtotal_ex_vat: price.subtotalExVat,
    line_discount_ex_vat: price.discountAmount,
    pricing_breakdown: price,
    artwork_source: design.source,
  });
  if (itemErr) throw new WorkflowError(itemErr.message);

  await logEvent(order.id, null, "quote", { id: userId, label: "customer" }, opts.reorderOf ? "Reorder created from saved artwork" : "Quote created");
  return order as { id: string; order_number: string };
}

/** Change quantity on an unpaid quote (re-priced server-side). */
export async function updateQuoteQuantity(userId: string, orderId: string, quantity: number) {
  const db = adminClient();
  const { data: order } = await db.from("orders").select("*, order_items(*)").eq("id", orderId).single();
  if (!order || order.user_id !== userId) throw new WorkflowError("Order not found.");
  if (order.status !== "quote" || order.payment_status !== "unpaid") throw new WorkflowError("Only unpaid quotes can be changed.");
  const item = order.order_items[0];
  const product = await getProductByIdWith(db, item.product_id);
  if (!product) throw new WorkflowError("Product unavailable.");
  if (item.design_id) {
    // CSV-merge jobs are priced per row: quantity is rows × copies, not free.
    const { data: design } = await db.from("designs").select("variable_data").eq("id", item.design_id).maybeSingle();
    const rows = (design?.variable_data as VariableData | null)?.rows?.length ?? 0;
    if (rows > 0) {
      const required = Math.max(product.min_qty, rows * Math.max(1, Number(item.config?.copiesPerRow ?? 1)));
      if (quantity !== required) throw new WorkflowError(`This job merges ${rows} CSV rows, so the quantity is fixed at ${required}.`);
    }
  }
  const check = validateConfig(product, { ...item.config, quantity });
  if (!check.ok) throw new WorkflowError(check.errors.join(" "));
  const price = await priceFor(product, check.config);
  // keep the saved design in step, so reopening it (or revising the order) shows the quantity actually bought
  if (item.design_id) await db.from("designs").update({ config: check.config }).eq("id", item.design_id);
  await db
    .from("order_items")
    .update({
      config: check.config,
      quantity: check.config.quantity,
      unit_price_ex_vat: price.unitNet,
      line_subtotal_ex_vat: price.subtotalExVat,
      line_discount_ex_vat: price.discountAmount,
      pricing_breakdown: price,
    })
    .eq("id", item.id);
  await db
    .from("orders")
    .update({ subtotal_ex_vat: price.subtotalExVat, discount_ex_vat: price.discountAmount, vat_rate: price.vatRate, vat_amount: price.vat, total_inc_vat: price.totalIncVat })
    .eq("id", orderId);
}

// ------------------------------------------------------------------ events --
async function logEvent(orderId: string, from: OrderStatus | null, to: OrderStatus, actor: Actor, note?: string) {
  await adminClient().from("order_events").insert({ order_id: orderId, from_status: from, to_status: to, actor_id: actor.id, actor_label: actor.label, note: note ?? null });
}

/**
 * Move an order through the pipeline with gates:
 *   → order       requires payment
 *   → proof       requires a pending proof
 *   → production  requires an APPROVED latest proof (approval gate)
 */
export async function transitionOrder(orderId: string, to: OrderStatus, actor: Actor, note?: string, opts: { force?: boolean; silent?: boolean } = {}) {
  const db = adminClient();
  const { data: order } = await db.from("orders").select("*").eq("id", orderId).single();
  if (!order) throw new WorkflowError("Order not found.");
  const from = order.status as OrderStatus;
  if (from === to) return order;
  if (!opts.force && !ALLOWED[from].includes(to)) throw new WorkflowError(`Cannot move from ${STATUS_META[from].label} to ${STATUS_META[to].label}.`);

  if (to === "order" && order.payment_status !== "paid") throw new WorkflowError("Payment has not been captured.");
  if (to === "proof" || to === "production") {
    const { data: latest } = await db.from("proofs").select("status, version").eq("order_id", orderId).order("version", { ascending: false }).limit(1).maybeSingle();
    if (to === "proof" && latest?.status !== "pending") throw new WorkflowError("Issue a proof before moving to Proof.");
    if (to === "production" && latest?.status !== "approved") throw new WorkflowError("Approval gate: the latest proof has not been approved.");
  }

  const patch: Record<string, unknown> = { status: to };
  if (to === "completed") {
    patch.completed_at = new Date().toISOString();
    patch.archived = true;
  }
  await db.from("orders").update(patch).eq("id", orderId);
  await logEvent(orderId, from, to, actor, note);

  if (!opts.silent && ["production", "completed", "cancelled", "artwork"].includes(to) && actor.label !== "customer") {
    const customer = await profileOf(order.user_id);
    const copy: Partial<Record<OrderStatus, string>> = {
      artwork: "Our studio is preparing your artwork. We'll send a proof for approval shortly.",
      production: "Your approved artwork is now in production. Print files have been generated and the job is on the floor.",
      completed: "Your order is complete and on its way. Thanks for printing with us — you can reorder it in one click from your dashboard.",
      cancelled: "Your order has been cancelled. If this is unexpected, reply to this email.",
    };
    await notify({
      to: customer.email,
      userId: customer.id,
      orderId,
      type: to === "completed" ? "completed" : "status_update",
      subject: `${order.order_number}: ${STATUS_META[to].customer}`,
      text: `Hi ${customer.full_name || "there"},\n\n${copy[to] ?? ""}${note ? `\n\nNote from the studio: ${note}` : ""}`,
      cta: { label: "View order", path: `/account/orders/${orderId}` },
    });
  }
  return { ...order, ...patch };
}

// ----------------------------------------------------------------- payment --
/** Idempotent: called by the Stripe return/webhook/sync or the simulated checkout. */
export async function markOrderPaid(orderId: string, provider: string, ref: string, captured?: { amountMinor: number | null; currency: string | null }) {
  const db = adminClient();
  const { data: order } = await db.from("orders").select("*, order_items(*)").eq("id", orderId).single();
  if (!order) throw new WorkflowError("Order not found.");
  if (order.payment_status === "paid") return order;

  // The gateway must have captured exactly the current order total. A checkout
  // session opened before the quote changed (e.g. quantity raised in another
  // tab) is rejected rather than marking a bigger order as paid.
  if (captured) {
    const expected = Math.round(Number(order.total_inc_vat) * 100);
    const currencyOk = !captured.currency || captured.currency.toLowerCase() === String(order.currency).toLowerCase();
    if (captured.amountMinor !== expected || !currencyOk) {
      const got = `${((captured.amountMinor ?? 0) / 100).toFixed(2)} ${(captured.currency ?? "").toUpperCase()}`;
      await logEvent(orderId, order.status, order.status, SYSTEM, `Payment ${ref} NOT applied: captured ${got}, order total is ${formatMoney(Number(order.total_inc_vat))}. Refund or reconcile manually.`);
      await notifyAdmins({
        orderId,
        type: "status_update",
        subject: `${order.order_number}: payment amount mismatch`,
        text: `Payment ${ref} via ${provider} captured ${got}, but the order total is ${formatMoney(Number(order.total_inc_vat))}. The order was not marked paid — refund or reconcile it.`,
        cta: { label: "Open job", path: `/admin/jobs/${orderId}` },
      });
      throw new WorkflowError("The amount paid does not match this order's current total. The studio has been alerted.");
    }
  }

  // conditional update guards against double processing (webhook + redirect race)
  const { data: updated } = await db
    .from("orders")
    .update({ payment_status: "paid", payment_provider: provider, payment_ref: ref, paid_at: new Date().toISOString(), status: "order" })
    .eq("id", orderId)
    .eq("payment_status", "unpaid")
    .select("id");
  if (!updated?.length) return order;
  await logEvent(orderId, "quote", "order", SYSTEM, `Payment captured via ${provider} (${ref})`);

  const customer = await profileOf(order.user_id);
  await notify({
    to: customer.email,
    userId: customer.id,
    orderId,
    type: "order_paid",
    subject: `Order ${order.order_number} confirmed — ${formatMoney(Number(order.total_inc_vat))}`,
    text: `Hi ${customer.full_name || "there"},\n\nThanks — payment received for ${order.order_number}. Next up: your proof. You'll approve it before anything is printed.`,
    cta: { label: "Track your order", path: `/account/orders/${orderId}` },
  });

  const item = order.order_items[0];
  await transitionOrder(orderId, "artwork", SYSTEM, item.artwork_source === "designer" ? "Designer artwork received" : "Uploaded artwork received — awaiting prepress check", {
    silent: true,
  });

  // The money is captured at this point. If the automatic proof step fails
  // (preflight, a font/asset fetch, a missing original), the payment must still
  // read as successful to the customer — the job just waits in ARTWORK and the
  // studio is alerted to issue the proof by hand.
  try {
    await startArtworkAfterPayment(orderId, order, item);
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    console.error(`[markOrderPaid] ${order.order_number}: automatic proof step failed`, e);
    await logEvent(orderId, "artwork", "artwork", SYSTEM, `Automatic proof could not be issued: ${reason}`);
    await notifyAdmins({
      orderId,
      type: "status_update",
      subject: `${order.order_number}: paid, but the automatic proof failed`,
      text: `Payment for ${order.order_number} was captured, but the automatic proof step failed (${reason}). Check the artwork and issue proof v1 from the job page.`,
      cta: { label: "Open job", path: `/admin/jobs/${orderId}` },
    });
  }
  return order;
}

/** Post-payment artwork step: reorder → approved snapshot straight to production;
 *  designer → automatic proof v1; upload → waits for a studio prepress check. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function startArtworkAfterPayment(orderId: string, order: any, item: any) {
  const db = adminClient();
  if (order.reorder_of) {
    // One-click reorder: artwork was already approved on the original job —
    // reprint exactly that approved snapshot.
    const { data: original } = await db
      .from("proofs")
      .select("document, variable_data, upload_path")
      .eq("order_id", order.reorder_of)
      .eq("status", "approved")
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!original) throw new WorkflowError("The original job has no approved artwork.");
    const proof = await issueProof(orderId, SYSTEM, { note: "Reorder of previously approved artwork", silent: true, fromProof: original });
    await approveProof(proof.id, { id: null, label: "system" }, { note: "Auto-approved: identical artwork approved on original order", ip: null, ua: null });
  } else if (item.artwork_source === "designer") {
    await issueProof(orderId, SYSTEM, { note: "Automatic proof from online designer" });
  } else {
    await notifyAdmins({
      orderId,
      type: "status_update",
      subject: `${order.order_number}: uploaded artwork needs a prepress check`,
      text: `A customer uploaded finished artwork for ${order.order_number}. Check the file and issue proof v1.`,
      cta: { label: "Open job", path: `/admin/jobs/${orderId}` },
    });
  }
}

// ------------------------------------------------------------------ proofs --
/**
 * Issue the next proof version (v1, v2 …) from the current design (or a
 * replacement file supplied by staff). Earlier pending proofs are superseded.
 */
interface ProofSource {
  document: unknown;
  variable_data: unknown;
  upload_path: string | null;
}

export async function issueProof(orderId: string, actor: Actor, opts: { note?: string; uploadPath?: string | null; silent?: boolean; fromProof?: ProofSource } = {}) {
  const db = adminClient();
  const { data: order } = await db.from("orders").select("*, order_items(*)").eq("id", orderId).single();
  if (!order) throw new WorkflowError("Order not found.");
  if (order.payment_status !== "paid") throw new WorkflowError("Proofs are issued after payment.");
  if (["production", "completed", "cancelled"].includes(order.status)) throw new WorkflowError("This job is already past proofing.");
  const item = order.order_items[0];
  const { data: design } = item.design_id ? await db.from("designs").select("*").eq("id", item.design_id).single() : { data: null };

  let document: DesignDoc | null = null;
  let variable_data: VariableData | null = null;
  let upload_path: string | null = opts.uploadPath ?? null; // studio-supplied file (admin only)
  if (!upload_path) {
    // Reorders reprint the artwork approved on the original job — never the
    // (customer-editable) design row — so the auto-approval stays truthful.
    const source = opts.fromProof ?? (design ? { document: design.source === "designer" ? design.document : null, variable_data: design.variable_data, upload_path: design.source === "upload" ? design.upload_path : null } : null);
    if (source?.document) {
      const product = await getProductByIdWith(db, item.product_id);
      if (!product) throw new WorkflowError("Product unavailable.");
      variable_data = (source.variable_data as VariableData | null) ?? null;
      const locked = lockToPaidConfig(source.document as DesignDoc, variable_data, item);
      assertOwnStorageRefs(order.user_id, locked);
      const { doc, issues } = await validateArtwork(locked, product, variable_data);
      if (hasBlockingIssues(issues)) throw new WorkflowError(issues.filter((i) => i.level === "error").map((i) => i.message).join(" "));
      document = doc;
    } else if (source?.upload_path) {
      // a reorder may reprint a studio-supplied file from the original job's approved proof
      if (!opts.fromProof) assertOwnStorageRefs(order.user_id, null, source.upload_path);
      upload_path = source.upload_path;
    } else throw new WorkflowError("No artwork to proof.");
  }

  const { data: prev } = await db.from("proofs").select("id, version, status").eq("order_item_id", item.id).order("version", { ascending: false });
  const version = (prev?.[0]?.version ?? 0) + 1;
  for (const p of (prev ?? []).filter((p: { status: string }) => p.status === "pending")) {
    await db.from("proofs").update({ status: "superseded", decided_at: new Date().toISOString() }).eq("id", p.id);
    await db.from("proof_events").insert({ proof_id: p.id, order_id: orderId, version: p.version, action: "superseded", actor_id: actor.id, actor_role: actor.label, note: `Replaced by v${version}` });
  }

  const { data: proof, error } = await db
    .from("proofs")
    .insert({ order_id: orderId, order_item_id: item.id, version, document, variable_data, upload_path, status: "pending", note: opts.note ?? null, created_by: actor.id })
    .select("*")
    .single();
  if (error || !proof) throw new WorkflowError(error?.message ?? "Could not create proof.");
  await db.from("proof_events").insert({ proof_id: proof.id, order_id: orderId, version, action: "issued", actor_id: actor.id, actor_role: actor.label, actor_email: actor.email ?? null, note: opts.note ?? null });

  if (order.status !== "artwork") await transitionOrder(orderId, "artwork", actor, undefined, { force: true, silent: true });
  await transitionOrder(orderId, "proof", actor, `Proof v${version} issued`, { silent: true });

  if (!opts.silent) {
    const customer = await profileOf(order.user_id);
    await notify({
      to: customer.email,
      userId: customer.id,
      orderId,
      type: "proof_ready",
      subject: `${order.order_number}: proof v${version} is ready for approval`,
      text: `Hi ${customer.full_name || "there"},\n\nProof v${version} for ${order.order_number} is ready. Please check every detail — print files are only released once you approve.${opts.note ? `\n\nStudio note: ${opts.note}` : ""}`,
      cta: { label: "Review proof", path: `/account/orders/${orderId}` },
    });
  }
  return proof as { id: string; version: number };
}

interface DecisionMeta {
  note?: string | null;
  ip: string | null;
  ua: string | null;
}

async function loadDecidableProof(proofId: string, actor: Actor) {
  const db = adminClient();
  const { data: proof } = await db.from("proofs").select("*, orders(*)").eq("id", proofId).single();
  if (!proof) throw new WorkflowError("Proof not found.");
  if (actor.label === "customer" && proof.orders.user_id !== actor.id) throw new WorkflowError("Proof not found.");
  if (proof.status !== "pending") throw new WorkflowError(`Proof v${proof.version} is already ${proof.status.replace("_", " ")}.`);
  // check before writing anything, so a decision can't half-apply to a job that has moved on (e.g. cancelled)
  if (proof.orders.status !== "proof") throw new WorkflowError("This job is not awaiting proof approval.");
  const { data: latest } = await db.from("proofs").select("id").eq("order_item_id", proof.order_item_id).order("version", { ascending: false }).limit(1).single();
  if (latest?.id !== proof.id) throw new WorkflowError("A newer proof version exists.");
  return proof;
}

/**
 * Approval gate. Records the approval and moves the job to PRODUCTION; print
 * files are produced by finalizeApproval(). Pass `deferFiles` (customer
 * requests) to run that step after the response via next/server `after()`, so
 * the customer isn't kept waiting while the engine renders and uploads.
 */
export async function approveProof(proofId: string, actor: Actor, meta: DecisionMeta, opts: { deferFiles?: (job: () => Promise<unknown>) => void } = {}) {
  const db = adminClient();
  const proof = await loadDecidableProof(proofId, actor);
  const now = new Date().toISOString();
  await db.from("proofs").update({ status: "approved", decided_at: now }).eq("id", proofId);
  await db.from("proof_events").insert({
    proof_id: proofId,
    order_id: proof.order_id,
    version: proof.version,
    action: "approved",
    actor_id: actor.id,
    actor_role: actor.label,
    actor_email: actor.email ?? null,
    note: meta.note ?? null,
    ip: meta.ip,
    user_agent: meta.ua,
  });
  const { data: item } = await db.from("order_items").select("design_id").eq("id", proof.order_item_id).single();
  // A reorder's design row is an internal copy of artwork already saved on the
  // original job — don't add it to Saved designs again (one entry per design).
  if (item?.design_id) await db.from("designs").update(proof.orders.reorder_of ? { approved_at: now } : { approved_at: now, is_saved: true }).eq("id", item.design_id);

  await transitionOrder(proof.order_id, "production", actor, `Proof v${proof.version} approved`, { silent: true });

  const customer = await profileOf(proof.orders.user_id);
  await notify({
    to: customer.email,
    userId: customer.id,
    orderId: proof.order_id,
    type: "proof_approved",
    subject: `${proof.orders.order_number}: proof v${proof.version} approved — now in production`,
    text: `Hi ${customer.full_name || "there"},

Thanks for approving proof v${proof.version}. Your job is now in production. The approved artwork is saved to your account for one-click reorders.`,
    cta: { label: "View order", path: `/account/orders/${proof.order_id}` },
  });

  const job = () => finalizeApproval(proof.order_id, proof.orders.order_number, proof.version, actor);
  if (opts.deferFiles) {
    opts.deferFiles(job);
    return { fileError: null as string | null, deferred: true };
  }
  return { ...(await job()), deferred: false };
}

/** Generate production files for an approved job and alert the studio. */
export async function finalizeApproval(orderId: string, orderNumber: string, version: number, actor: Actor) {
  let fileError: string | null = null;
  try {
    await generatePrintFiles(orderId);
  } catch (e) {
    fileError = e instanceof Error ? e.message : String(e);
    console.error("print file generation failed", e);
  }
  await notifyAdmins({
    orderId,
    type: "files_ready",
    subject: `${orderNumber}: approved — ${fileError ? "file generation FAILED" : "print files ready"}`,
    text: fileError
      ? `Proof v${version} was approved but print-file generation failed: ${fileError}. Regenerate from the job page.`
      : `Proof v${version} approved by ${actor.email ?? actor.label}. Production files are ready to download.`,
    cta: { label: "Open job", path: `/admin/jobs/${orderId}` },
  });
  return { fileError };
}

export async function requestChanges(proofId: string, actor: Actor, meta: DecisionMeta) {
  const db = adminClient();
  if (!meta.note?.trim()) throw new WorkflowError("Tell us what to change.");
  const proof = await loadDecidableProof(proofId, actor);
  await db.from("proofs").update({ status: "changes_requested", decided_at: new Date().toISOString() }).eq("id", proofId);
  await db.from("proof_events").insert({
    proof_id: proofId,
    order_id: proof.order_id,
    version: proof.version,
    action: "changes_requested",
    actor_id: actor.id,
    actor_role: actor.label,
    actor_email: actor.email ?? null,
    note: meta.note,
    ip: meta.ip,
    user_agent: meta.ua,
  });
  await transitionOrder(proof.order_id, "artwork", actor, `Changes requested on v${proof.version}: ${meta.note}`, { silent: true });
  await notifyAdmins({
    orderId: proof.order_id,
    type: "changes_requested",
    subject: `${proof.orders.order_number}: changes requested on proof v${proof.version}`,
    text: `The customer asked for changes:\n\n“${meta.note}”\n\nThey can revise in the designer, or you can issue a corrected proof.`,
    cta: { label: "Open job", path: `/admin/jobs/${proof.order_id}` },
  });
}

/** Customer re-submits edited artwork after requesting changes → next proof version. */
export async function submitRevision(userId: string, orderId: string, email: string) {
  const db = adminClient();
  const { data: order } = await db.from("orders").select("id, user_id, status").eq("id", orderId).single();
  if (!order || order.user_id !== userId) throw new WorkflowError("Order not found.");
  if (order.status !== "artwork") throw new WorkflowError("This order is not awaiting artwork changes.");
  return issueProof(orderId, { id: userId, label: "customer", email }, { note: "Customer revision from online designer" });
}

// ----------------------------------------------------------------- reorder --
/** One-click reorder: clone the approved artwork into a fresh quote. */
export async function reorder(userId: string, orderId: string) {
  const db = adminClient();
  const { data: order } = await db.from("orders").select("*, order_items(*)").eq("id", orderId).single();
  if (!order || order.user_id !== userId) throw new WorkflowError("Order not found.");
  const item = order.order_items[0];
  const { data: proof } = await db
    .from("proofs")
    .select("*")
    .eq("order_item_id", item.id)
    .eq("status", "approved")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!proof) throw new WorkflowError("Only jobs with approved artwork can be reordered.");

  const { data: design, error } = await db
    .from("designs")
    .insert({
      user_id: userId,
      product_id: item.product_id,
      name: `Reorder of ${order.order_number}`,
      config: item.config,
      document: proof.document,
      variable_data: proof.variable_data,
      source: proof.document ? "designer" : "upload",
      upload_path: proof.document ? null : proof.upload_path,
      is_saved: false,
      approved_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !design) throw new WorkflowError(error?.message ?? "Could not copy artwork.");
  return createQuoteFromDesign(userId, design.id, { reorderOf: order.id });
}
