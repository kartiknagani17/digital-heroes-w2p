/**
 * Seeds the catalogue, test accounts, gallery and (optionally) demo orders.
 *
 *   npx tsx --conditions=react-server scripts/seed.mts           catalogue + users + gallery
 *   npx tsx --conditions=react-server scripts/seed.mts --demo    …and walk demo orders through the real pipeline
 *
 * Idempotent: catalogue rows are upserted by slug/name; demo orders are only
 * created when the demo customer has none.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

const { createClient } = await import("@supabase/supabase-js");
const { divisions, products, sampleRows } = await import("../src/lib/catalog/seed-data");
const { applyVariables } = await import("../src/lib/design/text");
const { reflowDoc } = await import("../src/lib/design/factory");

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!URL || !KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db: any = createClient(URL, KEY, { auth: { persistSession: false } });

// Test accounts for reviewers (test values for this application only).
export const ACCOUNTS = {
  admin: { email: process.env.SEED_ADMIN_EMAIL ?? "admin@digitalheroes.demo", password: process.env.SEED_ADMIN_PASSWORD ?? "PrintAdmin#2026", full_name: "Dana Ops", company: "Digital Heroes Print" },
  customer: { email: process.env.SEED_CUSTOMER_EMAIL ?? "customer@digitalheroes.demo", password: process.env.SEED_CUSTOMER_PASSWORD ?? "PrintCustomer#2026", full_name: "Sam Rider", company: "Riverside Running Club" },
  customer2: { email: "events@trailco.demo", password: "TrailCo#2026", full_name: "Priya Raman", company: "Brecon Trail Co." },
};

const must = <T,>(r: { data: T; error: { message: string } | null }, what: string): T => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

// ---------------------------------------------------------------- catalogue --
console.log("• divisions");
const divRows = must(await db.from("divisions").upsert(divisions, { onConflict: "slug" }).select("id, slug"), "divisions") as { id: string; slug: string }[];
const divId = Object.fromEntries(divRows.map((d) => [d.slug, d.id]));

console.log("• products, materials, tiers, templates");
const productIds: Record<string, string> = {};
for (const p of products) {
  const { materials, tiers, templates, division, ...row } = p;
  const saved = must(await db.from("products").upsert({ ...row, division_id: divId[division], active: true }, { onConflict: "slug" }).select("id").single(), `product ${p.slug}`) as { id: string };
  productIds[p.slug] = saved.id;

  const existing = must(await db.from("product_materials").select("id, name").eq("product_id", saved.id), "materials") as { id: string; name: string }[];
  for (const [i, m] of materials.entries()) {
    const hit = existing.find((e) => e.name === m.name);
    if (hit) await db.from("product_materials").update({ ...m, sort: i, active: true }).eq("id", hit.id);
    else must(await db.from("product_materials").insert({ ...m, product_id: saved.id, sort: i }), "material insert");
  }
  await db.from("price_tiers").delete().eq("product_id", saved.id);
  must(await db.from("price_tiers").insert(tiers.map(([min_qty, discount_pct]) => ({ product_id: saved.id, min_qty, discount_pct }))), "tiers");

  const tExisting = must(await db.from("templates").select("id, name").eq("product_id", saved.id), "templates") as { id: string; name: string }[];
  for (const [i, t] of templates.entries()) {
    const hit = tExisting.find((e) => e.name === t.name);
    const row2 = { product_id: saved.id, name: t.name, description: t.description, document: t.document, is_default: Boolean(t.is_default), sort: i, active: true };
    if (hit) await db.from("templates").update(row2).eq("id", hit.id);
    else must(await db.from("templates").insert(row2), "template insert");
  }
}

// ------------------------------------------------------------------ gallery --
console.log("• gallery (rendered live by the print engine)");
const GALLERY: { slug: string; t: number; title: string; client: string; caption: string; row?: Record<string, string>; size?: [number, number] }[] = [
  { slug: "race-bibs", t: 0, title: "Riverside City 10K bibs", client: "Riverside Running Club", caption: "2,400 Tyvek bibs · CSV merge", row: sampleRows["race-bibs"][0] },
  { slug: "custom-stickers", t: 0, title: "Makers & Co. badge stickers", client: "Makers & Co.", caption: "75 mm circles · gloss vinyl" },
  { slug: "trophy-plates", t: 0, title: "Season award plates", client: "Harbour FC", caption: "Brushed gold · 18 winners merged", row: sampleRows["trophy-plates"][1] },
  { slug: "mtb-race-board", t: 0, title: "Gravity Enduro boards", client: "Gravity Enduro Series", caption: "Polypropylene · zip-tie holes", row: sampleRows["mtb-race-board"][0] },
  { slug: "laser-signage", t: 0, title: "The Old Workshop sign", client: "Private commission", caption: "Birch ply · engraved & contour cut" },
  { slug: "self-inking-stamp", t: 1, title: "Quality-control stamps", client: "Northfield Engineering", caption: "Ø40 mm · red ink" },
  { slug: "roll-labels", t: 0, title: "Wild Honey jar labels", client: "Wild Honey Co.", caption: "5,000 on a roll · batch-coded", row: sampleRows["roll-labels"][0] },
  { slug: "race-bibs", t: 1, title: "Brecon Trail Ultra bibs", client: "Brecon Trail Co.", caption: "Waterproof synthetic", row: sampleRows["race-bibs"][1] },
  { slug: "custom-stickers", t: 1, title: "STAY WEIRD promo stickers", client: "Odd Coffee", caption: "100 × 50 mm rounded" },
  { slug: "laser-keyrings", t: 0, title: "Summer camp keyrings", client: "Camp Wildwood", caption: "Birch · 300 names merged", row: sampleRows["laser-keyrings"][1] },
  { slug: "acrylic-awards", t: 0, title: "Excellence awards", client: "Digital Heroes", caption: "10 mm acrylic, deep engraved", row: sampleRows["acrylic-awards"][0] },
  { slug: "trophy-plates", t: 0, title: "Top scorer plate", client: "Harbour FC", caption: "Brushed gold", row: sampleRows["trophy-plates"][0] },
];
await db.from("gallery_items").delete().is("image_url", null);
const galleryRows = GALLERY.map((g, i) => {
  const p = products.find((x) => x.slug === g.slug)!;
  const tdoc = p.templates[g.t].document;
  // bake the sample row into the document so the gallery shows finished work
  const baked = { ...tdoc, elements: tdoc.elements.map((e) => (e.type === "text" ? { ...e, text: applyVariables(e.text, g.row ?? null) } : e)) };
  return { division_id: divId[p.division], product_slug: p.slug, title: g.title, client: g.client, caption: g.caption, document: baked, sort: i, active: true };
});
must(await db.from("gallery_items").insert(galleryRows), "gallery");

// -------------------------------------------------------------------- users --
console.log("• test accounts");
async function ensureUser(a: { email: string; password: string; full_name: string; company: string }, role: "admin" | "customer") {
  const list = must(await db.auth.admin.listUsers({ page: 1, perPage: 1000 }), "listUsers") as { users: { id: string; email: string }[] };
  let user = list.users.find((u) => u.email === a.email);
  if (!user) {
    const created = must(await db.auth.admin.createUser({ email: a.email, password: a.password, email_confirm: true, user_metadata: { full_name: a.full_name, company: a.company } }), `createUser ${a.email}`) as { user: { id: string; email: string } };
    user = created.user;
  } else {
    await db.auth.admin.updateUserById(user.id, { password: a.password });
  }
  await db
    .from("profiles")
    .upsert({ id: user.id, email: a.email, full_name: a.full_name, company: a.company, role, phone: "+44 117 496 0000", billing_address: { line1: "12 Quay Street", city: "Bristol", postcode: "BS1 4XY", country: "United Kingdom" } }, { onConflict: "id" });
  return user.id;
}
const adminId = await ensureUser(ACCOUNTS.admin, "admin");
const customerId = await ensureUser(ACCOUNTS.customer, "customer");
const customer2Id = await ensureUser(ACCOUNTS.customer2, "customer");

// --------------------------------------------------------------- demo orders --
if (process.argv.includes("--demo")) {
  const { count } = await db.from("orders").select("id", { count: "exact", head: true }).in("user_id", [customerId, customer2Id]);
  if ((count ?? 0) > 0) {
    console.log("• demo orders already present — skipped");
  } else {
    console.log("• demo orders (running the real workflow: quote → pay → proof → approve → print files)");
    const svc = await import("../src/lib/orders/service");
    const { getProductByIdWith } = await import("../src/lib/catalog/queries");

    const cust = { id: customerId, label: "customer" as const, email: ACCOUNTS.customer.email };
    const cust2 = { id: customer2Id, label: "customer" as const, email: ACCOUNTS.customer2.email };
    const admin = { id: adminId, label: "admin" as const, email: ACCOUNTS.admin.email };
    const meta = { ip: "203.0.113.10", ua: "seed-script" };

    async function design(userId: string, slug: string, opts: { t?: number; w?: number; h?: number; qty: number; material?: number; rows?: Record<string, string>[]; name: string; shape?: string }) {
      const prod = (await getProductByIdWith(db, productIds[slug]))!;
      const src = products.find((p) => p.slug === slug)!;
      const w = opts.w ?? prod.default_width_mm;
      const h = opts.h ?? prod.default_height_mm;
      const shape = (opts.shape ?? src.templates[opts.t ?? 0].document.shape) as "rect";
      const doc = reflowDoc(src.templates[opts.t ?? 0].document, w, h, shape, prod.print_spec);
      const vars = opts.rows ? { fileName: `${slug}-entries.csv`, headers: Object.keys(opts.rows[0]), rows: opts.rows } : null;
      const config = { widthMm: w, heightMm: h, shape, materialId: prod.materials[opts.material ?? 0].id, quantity: opts.qty, copiesPerRow: 1 };
      const d = must(await db.from("designs").insert({ user_id: userId, product_id: prod.id, name: opts.name, config, document: doc, variable_data: vars, source: "designer" }).select("id").single(), "design") as { id: string };
      return d.id;
    }
    const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
    async function backdate(orderId: string, n: number) {
      await db.from("orders").update({ created_at: daysAgo(n), paid_at: daysAgo(n) }).eq("id", orderId);
      await db.from("order_events").update({ created_at: daysAgo(n) }).eq("order_id", orderId).in("to_status", ["quote", "order"]);
    }
    const latestProof = async (orderId: string) =>
      (must(await db.from("proofs").select("id, version").eq("order_id", orderId).order("version", { ascending: false }).limit(1).single(), "proof") as { id: string; version: number });

    const runners = ["Amelia Hart", "Kwame Mensah-Boateng", "Li Wei", "Jo Park", "Siobhán Ní Bhriain-O'Sullivan", "Tom Ellis", "Aisha Khan", "Mateo García", "Hannah Schmidt", "Ollie Brown", "Grace Okafor", "Ben Carter"];

    // 1. Race bibs, CSV merge, v1 → changes → v2 → approved → completed
    {
      const rows = runners.map((name, i) => ({ number: String(101 + i), name }));
      const o = await svc.createQuoteFromDesign(customerId, await design(customerId, "race-bibs", { qty: 12, rows, name: "Riverside 10K 2026 bibs" }));
      await svc.markOrderPaid(o.id, "simulated", "SIM-DEMO-1");
      await svc.requestChanges((await latestProof(o.id)).id, cust, { note: "Please make the event name say 2026 edition", ...meta });
      await svc.submitRevision(customerId, o.id, cust.email!);
      await svc.approveProof((await latestProof(o.id)).id, cust, meta);
      await svc.transitionOrder(o.id, "completed", admin, "Dispatched via DPD 15 5544 2210");
      await backdate(o.id, 21);
    }
    // 2. MTB boards, completed (reorderable)
    {
      const rows = [27, 33, 41, 58, 64, 72, 88, 91].map((n, i) => ({ number: String(n), category: i % 2 ? "U18 WOMEN" : "ELITE MEN" }));
      const o = await svc.createQuoteFromDesign(customer2Id, await design(customer2Id, "mtb-race-board", { qty: 8, rows, name: "Enduro round 3 boards" }));
      await svc.markOrderPaid(o.id, "simulated", "SIM-DEMO-2");
      await svc.approveProof((await latestProof(o.id)).id, cust2, meta);
      await svc.transitionOrder(o.id, "completed", admin);
      await backdate(o.id, 14);
    }
    // 3. Trophy plates — approved, in production (files ready)
    {
      const rows = [
        { award: "PLAYERS' PLAYER", name: "Jordan Okafor" },
        { award: "TOP SCORER", name: "Siobhán Ní Bhriain" },
        { award: "MOST IMPROVED", name: "Mateo García" },
        { award: "GOLDEN GLOVE", name: "Hannah Schmidt" },
        { award: "CLUB PERSON OF THE YEAR", name: "Margaret Thompson-Fairweather" },
        { award: "YOUNG PLAYER", name: "Ollie Brown" },
      ];
      const o = await svc.createQuoteFromDesign(customerId, await design(customerId, "trophy-plates", { qty: 6, rows, name: "Club awards night plates" }));
      await svc.markOrderPaid(o.id, "simulated", "SIM-DEMO-3");
      await svc.approveProof((await latestProof(o.id)).id, cust, meta);
      await backdate(o.id, 6);
    }
    // 4. Stickers — proof v1 awaiting customer approval
    {
      const o = await svc.createQuoteFromDesign(customerId, await design(customerId, "custom-stickers", { qty: 250, name: "Club badge stickers", w: 75, h: 75, shape: "circle" }));
      await svc.markOrderPaid(o.id, "simulated", "SIM-DEMO-4");
      await backdate(o.id, 2);
    }
    // 5. Stamp — unpaid quote
    {
      await svc.createQuoteFromDesign(customerId, await design(customerId, "self-inking-stamp", { qty: 2, name: "Club address stamp" }));
    }
    // 6. Laser sign — uploaded artwork, awaiting studio prepress (ARTWORK)
    {
      const prod = (await getProductByIdWith(db, productIds["laser-signage"]))!;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120"><rect width="300" height="120" rx="10" fill="#dcbf91"/><text x="150" y="72" font-size="40" text-anchor="middle" font-family="serif" fill="#3b2414">Brecon Trail Co.</text></svg>`;
      const path = `${customer2Id}/uploads/seed-brecon-sign.svg`;
      await db.storage.from("artwork").upload(path, new Blob([svg], { type: "image/svg+xml" }), { contentType: "image/svg+xml", upsert: true });
      const d = must(
        await db
          .from("designs")
          .insert({ user_id: customer2Id, product_id: prod.id, name: "brecon-sign.svg", config: { widthMm: 300, heightMm: 120, shape: "rounded", materialId: prod.materials[2].id, quantity: 2, copiesPerRow: 1 }, source: "upload", upload_path: `artwork/${path}`, upload_name: "brecon-sign.svg", upload_mime: "image/svg+xml" })
          .select("id")
          .single(),
        "upload design",
      ) as { id: string };
      const o = await svc.createQuoteFromDesign(customer2Id, d.id);
      await svc.markOrderPaid(o.id, "simulated", "SIM-DEMO-6");
      await backdate(o.id, 1);
    }
    // 7. Older labels order (revenue history)
    {
      const o = await svc.createQuoteFromDesign(customer2Id, await design(customer2Id, "roll-labels", { qty: 1000, rows: [{ batch: "WH-0426", best_before: "04/2028" }], name: "Jar labels batch 0426" }));
      await svc.markOrderPaid(o.id, "simulated", "SIM-DEMO-7");
      await svc.approveProof((await latestProof(o.id)).id, cust2, meta);
      await svc.transitionOrder(o.id, "completed", admin);
      await backdate(o.id, 27);
    }
  }
}

console.log("\n✓ Seed complete");
console.log(`  admin:    ${ACCOUNTS.admin.email}`);
console.log(`  customer: ${ACCOUNTS.customer.email}`);
