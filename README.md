# Digital Heroes — Web-to-Print Platform

A transactional web-to-print platform for a print house with six divisions — **labels & stickers, race & event numbers, MTB boards, stamps, trophies and laser-cut work**. Customers configure, design, proof and order online; staff run every job from quote to production in one console.

- **Live site:** https://digital-heroes-w2p-ochre.vercel.app
- **Source:** https://github.com/kartiknagani17/digital-heroes-w2p
- **Stack:** Next.js 16 (App Router, React 19, Server Actions) · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage, RLS) · Stripe Checkout · Resend email · pdf-lib · resvg · pdf.js · opentype.js

---

## Test credentials

Created by `npm run db:seed` (values live in [`scripts/seed.mts`](scripts/seed.mts); override with `SEED_*` env vars).

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@digitalheroes.demo` | `PrintAdmin#2026` |
| Customer | `customer@digitalheroes.demo` | `PrintCustomer#2026` |
| Customer 2 | `events@trailco.demo` | `TrailCo#2026` |

`npm run db:demo` also walks seven demo orders through the **real** workflow (quote → payment → proof → change request → v2 → approval → print files → completed), so the dashboards, reports, archive and file downloads have data on first login.

Payments: with `STRIPE_SECRET_KEY` (a test-mode `sk_test_…` key) checkout is Stripe Checkout — pay with Stripe’s test card `4242 4242 4242 4242`, any future expiry and any CVC. Without a key, checkout shows a clearly-labelled simulated gateway.

Email: with `RESEND_API_KEY` and an `EMAIL_FROM` on a Resend-verified domain, every notification is emailed for real. Seed accounts use the non-existent `.demo` domain, so their mail is kept in the in-app inbox / admin email log only (sending to it would just bounce).

---

## What the PRD asked for → where it lives

| PRD § | Requirement | Implementation |
|---|---|---|
| 03 | Visitor / customer / admin roles | Supabase Auth + `profiles.role`; RLS on every table; `/account/*` and `/admin/*` guarded in proxy, layouts **and** the database |
| 04 | Parameter-driven catalogue, dynamic sizing (size, material, orientation, quantity) | One `products` row per product with size limits, presets, shapes, materials, tiers — no SKU per size ([`supabase/migrations/0001_schema.sql`](supabase/migrations/0001_schema.sql)) |
| 04/07 | Per-placeholder fitting | Shrink-to-fit → tracking → condense, with min/max size per text box ([`src/lib/design/text.ts`](src/lib/design/text.ts)) |
| 05 | Instant pricing, volume discounts, VAT, payment gateway | Pure pricing function shared by UI and server ([`src/lib/pricing.ts`](src/lib/pricing.ts)); server always re-prices; Stripe Checkout with server-side verification that the paid session matches the exact order total ([`src/lib/payments.ts`](src/lib/payments.ts)) |
| 05 | Xero-ready records | Xero sales-invoice CSV export + API-shaped mapping ([`src/lib/accounting/xero.ts`](src/lib/accounting/xero.ts)) |
| 06 | Designer locked to print areas, live proof, uploads | SVG designer with move/resize/rotate constrained to the safe area, snapping, undo/redo, logos, CSV merge, preflight ([`src/components/designer`](src/components/designer)); upload path for PDF/SVG/AI/PNG/JPG (type checked from the file bytes on the server; PDFs/AI are opened server-side at upload so damaged, password-protected or non-PDF-compatible files are refused with instructions; inline proof preview incl. PDF/AI). Round/oval products check the actual outlined ink against the curved safe zone — crossing it blocks checkout |
| 07 | Server-side print files + CSV merge, naming | [`src/lib/print/engine.ts`](src/lib/print/engine.ts) — vector CMYK PDF with bleed/crop marks/TrimBox, PNG at product DPI, one file per CSV row, merged PDF, ZIP + manifest, cut-contour SVG; every PNG carries its print DPI; uploaded artwork also gets a print PDF (vector for PDF/AI) **and** a PNG at product DPI for every upload type (PDF/AI rasterised from the print PDF with pdf.js, [`src/lib/print/raster.ts`](src/lib/print/raster.ts)); `OrderID_PRODUCT_YYYYMMDD_OUTPUT` in per-order folders |
| 08 | Versioned proofs, approval log, change requests, approval gate | `proofs` (v1, v2…) + append-only `proof_events` (who, when, IP, UA); files are generated **only** on approval |
| 09/10 | Accounts, history, saved designs, one-click reorder, invoices | `/account` dashboard with all six required modules + inbox; reorder clones the approved proof and skips re-proofing |
| 11 | Production dashboard | `/admin/jobs` searchable job DB (status/customer/date/product type), list + kanban board, ready-for-production indicator, file downloads, gated pipeline advance, reports, archive, users (per-user order history, role change, deactivate / reactivate), products & templates (create divisions and products in the console), gallery, email log |
| 12 | Boutique-industrial UI | Cool slate neutrals with one confident blue accent (`#2563eb`) driving every call to action, expanded geometric display type, crop-mark / CMYK motifs, product hub of equal tiles, live calculator, gallery by product family, mobile-first |
| 13 | Email notifications | Order paid, proof ready, changes requested, approved, status updates, completion — via Resend or Brevo, always logged to `notifications`; the customer’s email opt-out in Profile is honoured (messages still land in their account inbox) |
| 13 | Technical non-negotiables | Mobile-first responsive (no horizontal scroll at 375 px, designer stacks on phones); Supabase Auth sessions (JWT cookies) refreshed in [`src/proxy.ts`](src/proxy.ts); HTTPS enforced by Vercel + HSTS header ([`next.config.ts`](next.config.ts)); print files, CSV merge and PDF→PNG rasterising all run server-side |
| 14 | Scalability | Divisions, products and templates are data; organisations table for corporate accounts; framework-free `src/lib` for a future mobile app; Xero API body already built — see [Scalability](#scalability) |
| 15 | Deliverables | Live URL and test/admin credentials above; documented schema in [Data model](#data-model) + commented migrations; env vars only in Vercel / `.env.local` (git-ignored, see [`.env.example`](.env.example)) |

### Who can see and do what (PRD §03)

| | Public visitor | Registered customer | Administrator |
|---|---|---|---|
| Browse products, gallery, instant price calculator | ✅ | ✅ | ✅ |
| Sign up / start a first order | ✅ can configure and try the designer; asked to sign in / sign up to save, upload or check out | — | — |
| Save designs, upload artwork, pay | — | ✅ own orders | ✅ (as a customer, for their own orders) |
| Approve proofs / request changes | — | ✅ own proofs only | ❌ customer's decision (server rejects it) |
| Order history, saved designs, reorder, invoices | — | ✅ own only | ✅ own only in `/account`; all jobs in `/admin` |
| Profile & settings | — | ✅ own profile (cannot change own role) | ✅ |
| Production files (PDF/PNG/CSV-merge output) | ❌ | ❌ never | ✅ download via short-lived signed links |
| Job pipeline: issue proofs, advance stages, cancel, notes | — | — | ✅ |
| Users (change roles), products & templates, gallery | — | — | ✅ |
| Reports, archive, email log, Xero export | — | — | ✅ |

Enforced three times: route guard in the proxy, a role/ownership check in every server action and route handler, and Row Level Security in Postgres. The customer pages (`/account/*`) filter by the signed-in user even for admins, so the customer view and the admin view stay strictly separate (PRD §10).

---

## Architecture

```
src/
  app/                    routes (App Router). Server Components by default.
    actions/              Server Actions — auth, designs, orders, admin (every one re-checks auth)
    api/                  Stripe return + webhook, invoice PDF, admin file download, Xero export
    account/ admin/ design/ checkout/ p/ products/ gallery/ calculator/
  components/             UI (designer/, admin/ sub-folders)
  lib/
    design/               DesignDoc model, geometry, text fitting, the shared renderer, preflight
    print/                PDF back-end, asset loading, print-file engine, invoices
    orders/               pipeline definition, workflows (quote, pay, proof, approve, reorder), queries
    catalog/              types, queries, config validation, seed data
    pricing.ts            the pricing engine
    email.ts payments.ts accounting/xero.ts
  proxy.ts                session refresh + private-route guard (Next 16 "proxy", formerly middleware)
supabase/migrations/      schema, RLS, storage buckets, reporting view
scripts/                  migrate, seed, engine render tests
```

### One renderer, three outputs — "what is approved is what is printed"

```
DesignDoc (JSON, mm) ──► buildScene() ──► scene ops (outlined paths + images)
                                           ├─► sceneToSvg()  → designer canvas, proof previews, gallery
                                           ├─► resvg         → PNG at product DPI (server)
                                           │   (uploaded PDF/AI: print PDF → pdf.js → PNG, same placement)
                                           └─► pdf.ts        → vector CMYK PDF with bleed & marks (server)
```

Text is converted to outlines with opentype.js from the same TTFs in the browser and on the server, so the proof and the PDF are geometrically identical and printers never hit a missing font. Proofs freeze a **snapshot** of the document; print files are always generated from the approved snapshot, never from the live, editable design.

### Security model
- Row Level Security on every table. Customers can read only their own orders, proofs, designs and notifications; `print_files` is admin-only (customers never see production files).
- All order/price/proof writes happen in server code with the service-role client **after** an explicit authorisation check; client-sent prices are ignored.
- Customers cannot change their own role (column-level `GRANT UPDATE` on `profiles`).
- Storage: `artwork` bucket is private with per-user folders; `print-files` is private and served only through short-lived signed URLs from an admin-only route.
- Server-side image fetches are limited to the project's own Supabase host (no SSRF through design JSON).
- `/account/*` queries are scoped to the signed-in user in code as well as by RLS, so an admin opening the customer dashboard sees only their own orders — never another customer's.
- Uploaded artwork is identified from its bytes (never the file name or browser MIME type), and PDFs are opened server-side before an order is created.
- HTTPS everywhere (Vercel redirect + `Strict-Transport-Security`), `X-Content-Type-Options: nosniff`, strict referrer policy.

---

## Data model

| Table | Purpose |
|---|---|
| `profiles` | 1:1 with `auth.users`; role, company, billing address, `organisation_id` (future multi-account) |
| `organisations` | Corporate accounts (prepared, not yet surfaced in UI) |
| `divisions` | The six product families (add a row → new division, no code changes) |
| `products` | Parameter-driven product: size limits/presets, shapes, qty limits, `pricing` params, `print_spec` (bleed, safe, dpi, colour mode, inks, mirror, cut line, holes, mockup) |
| `product_materials` | Materials with price multiplier + swatch |
| `price_tiers` | Volume discount floors per product |
| `templates` | Template groups per product (DesignDoc JSON) |
| `designs` | Customer artwork + config; designer doc **or** uploaded file; CSV variable data |
| `orders` | Header: number `DH-10001…`, status, payment, totals ex/inc VAT, reorder link, `files_ready` |
| `order_items` | Line with product snapshot, config, qty, unit price, full pricing breakdown |
| `order_events` | Append-only pipeline history |
| `proofs` | v1, v2… frozen document/CSV/file snapshot + status |
| `proof_events` | Approval log: issued / approved / changes requested / superseded, actor, IP, UA, note |
| `print_files` | Generated production outputs and their storage paths |
| `order_admin_notes` | Internal studio notes per job — admin-only (kept off `orders`, which customers can read) |
| `notifications` | Every email sent (or logged) — powers the customer inbox and admin email log |
| `gallery_items` | Photos of real work, or DesignDocs rendered live by the engine |
| `v_order_report` | Reporting view (orders × items × products × divisions) |

### Order pipeline & gates

```
QUOTE ──pay──► ORDER ──► ARTWORK ──issue proof──► PROOF ──approve──► PRODUCTION ──► COMPLETED
                           ▲                         │
                           └──── request changes ◄───┘          (cancel allowed before production)
```
- **→ ORDER** requires captured payment (Stripe payment verified server-side, or the simulated gateway when no Stripe key is set).
- **→ PROOF** requires a pending proof. Designer orders get proof v1 automatically on payment; uploaded files wait in ARTWORK for a studio prepress check.
- **→ PRODUCTION** requires the latest proof to be **approved** — this is the approval gate that generates and unlocks the print files.

### Pricing
```
area            = W × H  (cm²)
unit list       = max(minUnit, baseUnit + area × ratePerCm2) × material multiplier × shape surcharge
volume discount = highest tier with min_qty ≤ quantity (automatic)
line ex VAT     = round2(unit net × qty) + setup fee
VAT             = 20 % ; prices shown VAT-inclusive with the ex-VAT breakdown
```

---

## Decisions on ambiguous requirements

| Ambiguity | Decision |
|---|---|
| Market / currency / tax | GBP and 20 % UK VAT (Xero + "VAT-inclusive" suggest UK). Rate is a constant with an `app_settings` override hook. |
| Order of pay vs proof | Pay first, then proof (matches the PRD pipeline ORDER → ARTWORK → PROOF). Nothing is printed before approval; changes before approval are free. |
| Who issues proofs | Designer artwork is preflighted server-side, so proof v1 is automatic. Uploaded files need a human prepress check, so they wait in ARTWORK for staff to issue v1 (optionally with a corrected file). |
| Change requests | Customer can edit in the designer and resubmit (→ v n+1) or wait for the studio to issue a corrected proof. Superseded versions are kept. |
| Reorders | Clone the approved proof into a new quote at **current** prices; after payment the original approved snapshot (not the editable design row) is re-proofed, auto-approved (logged as such) and goes straight to production. |
| Changes after payment | A paid job’s artwork can be revised freely, but size, shape and CSV row count are locked to what was paid; a bigger job needs a new order. The payment gateway must capture exactly the current order total — a stale checkout session is refused and escalated to staff. |
| Orientation | A configured option (portrait / landscape swaps width and height), not a separate SKU; price is area-based so it doesn’t change. Presets are valid either way round. |
| Uploaded artwork outputs | PRD §07 asks for PDF **and** PNG per order, for every job. PDF and PDF-compatible .ai are placed as **vector** on a production page with bleed/trim boxes and crop marks (the PDF is never rasterised); the PNG is rendered from that same print PDF at the product DPI with pdf.js and cropped to the bleed box, so it matches the PDF exactly (mirroring included). PNG/JPG/SVG uploads go through the same renderer as designer artwork → PDF + PNG + cut line. The customer's file is always kept untouched as SOURCE. |
| Which .ai files | Modern Illustrator files (CS and later, saved with “Create PDF Compatible File”, Illustrator's default) are PDFs inside and are fully automated. Legacy PostScript-only .ai, and .ai saved *without* PDF content, can't be rendered server-side, so they are refused at upload with instructions to re-save — every accepted upload gets automated print files. |
| Variable data quantity | Quantity = CSV rows × copies per row (min order still applies). Max 2,000 rows/order. Every row gets its own PDF; per-row PNGs are produced for up to 100 rows (≈0.3 s each — the merged PDF and per-row PDFs are the production files for bigger runs). Above 50 rows, per-row files are delivered in the ZIP rather than as individual downloads. Functions that run the engine have a 300 s limit (Vercel Fluid compute), enough for the full 2,000 rows. |
| "Unprintable artwork cannot be created" | Elements are clamped to the safe area live in the designer *and* re-clamped on the server; text that cannot fit even at min size is a blocking preflight error. On circles/ovals the outlined glyphs are checked against the curved safe zone (blocking). Background elements may opt into the bleed. |
| Mono products (stamps, engraving) | Palette restricted to the product's inks; stamps are designed right-reading and mirrored automatically in production files. |
| Email verification | Sign-up creates confirmed accounts server-side (avoids Supabase's shared-SMTP rate limit blocking reviewers). Transactional emails go through our own provider + log. |
| Email provider | Resend or Brevo via env; with no key, messages are still logged and shown in the customer inbox / admin email log. |
| Payment provider | Stripe Checkout (hosted, PCI DSS L1). The server creates a Checkout Session for the exact total and, on return, via the signed webhook or when the order is next viewed, re-reads the session from Stripe and checks its paid status, amount, currency and order reference before marking the order paid — nothing is charged if the customer abandons checkout. Simulated mode only when no Stripe key is configured. |
| Cart | One line per order in v1 (each job has its own artwork, proof and pipeline). The schema supports multi-line orders. |
| Gallery "real work" | Admins upload photos; seed pieces are real artwork rendered live by the print engine. |

---

## Scalability
- **New divisions / products / template groups** are data, not code: insert rows (or use the admin console) and the hub, configurator, designer, pricing and print engine pick them up. Product behaviour (holes, mirroring, cut lines, ink sets, mockups) is driven by `print_spec`.
- **Corporate accounts:** `organisations` + `organisation_id` on profiles and orders are already in place for consolidated billing.
- **Mobile app:** all business logic lives in `src/lib` as framework-free TypeScript (pricing, rendering, preflight, workflows) behind Server Actions/route handlers — a React Native client can reuse the lib and call the same endpoints; Supabase RLS already enforces per-user access.
- **Accounting:** `toXeroInvoice()` already produces the Xero API invoice body; enabling sync = OAuth2 credentials + a job.
- **Heavy jobs:** print generation is isolated in `generatePrintFiles(orderId)` and idempotent, so it can move to a queue/worker without touching callers.

---

## Running locally

Requires Node 22.13+ (pdf.js, used to rasterise uploaded PDF/AI artwork).

```bash
npm install
cp .env.example .env.local     # fill in Supabase values
npm run db:migrate             # applies supabase/migrations/*.sql (uses DATABASE_URL)
npm run db:demo                # catalogue, test accounts, gallery, demo orders
npm run dev                    # http://localhost:3000
```

Other scripts: `npm run typecheck`, `npm run lint`, `npm run engine:test` (renders sample print files to `.tmp/`).

## Deploying (Vercel)
1. Import the repo (or `vercel deploy`) on a new Vercel account.
2. Set env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL` (the production URL), and `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM` (on a Resend-verified domain).
3. In Stripe, add a webhook endpoint `https://<site>/api/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `checkout.session.async_payment_failed`, and put its signing secret in `STRIPE_WEBHOOK_SECRET`. (Payments still settle on the return redirect without it; the webhook covers customers who close the tab early.)
4. HTTPS is enforced by Vercel; environment files are git-ignored and never committed.

## Testing checklist
| Check | How |
|---|---|
| Signup & login | `/signup`, `/login`; admins land on `/admin` |
| Configuration & live pricing | any `/p/<product>` or `/calculator` — change size/material/qty |
| Volume discounts | step quantity across a tier; price box shows the discount and the "add N more" nudge |
| Designer print-area constraints | drag/resize/rotate an element past the dashed safe line — it stops; preflight blocks overflowing text |
| Proof versioning & approval gate | order → request changes → edit & resubmit (v2) → approve; files appear in admin only after approval |
| Print-file & CSV merge | race bibs / trophy plates with a CSV → admin job page: merged PDF, ZIP, per-row files, manifest. Upload a PDF on any product → after approval the job has PRINT.pdf + PRINT.png + SOURCE |
| Reorder | completed order → Reorder → checkout → goes straight to production |
| Admin pipeline & downloads | `/admin/jobs` filters, board view, advance stages, download files, Xero export on `/admin` |
| Responsive | all pages are mobile-first (designer stacks panels below the canvas on phones) |
| Errors & edge cases | invalid sizes/qty, CSV missing columns, row overflow, fake/damaged/password-protected PDF uploads, unpaid/foreign order access (404), role escalation (blocked by RLS/grants) |
