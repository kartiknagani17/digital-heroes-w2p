-- =============================================================================
-- Digital Heroes Web-to-Print — core schema
-- -----------------------------------------------------------------------------
-- Design principles
--   * Parameter-driven catalogue: one `products` row models every size/material/
--     shape/quantity variant. No SKU-per-dimension.
--   * Money is always computed server-side from catalogue data (see
--     src/lib/pricing.ts) and stored on the order with a full breakdown.
--   * Every state change (order pipeline, proof approvals) is append-only logged.
--   * Row Level Security on every table; customers only ever see their own rows,
--     production files are admin-only.
--   * `organisation_id` columns prepare for corporate / multi-account ordering.
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums ------
do $$ begin
  create type public.user_role as enum ('customer', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  -- QUOTE -> ORDER -> ARTWORK -> PROOF -> PRODUCTION -> COMPLETED (+ cancelled)
  create type public.order_status as enum ('quote', 'order', 'artwork', 'proof', 'production', 'completed', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('unpaid', 'paid', 'refunded');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.proof_status as enum ('pending', 'approved', 'changes_requested', 'superseded');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.artwork_source as enum ('designer', 'upload');
exception when duplicate_object then null; end $$;

-- ------------------------------------------------------- helper: updated_at --
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ------------------------------------------------------------ organisations --
-- Future corporate / multi-account ordering: several profiles can share one
-- organisation; orders carry organisation_id so billing can be consolidated.
create table if not exists public.organisations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  vat_number  text,
  created_at  timestamptz not null default now()
);

-- ----------------------------------------------------------------- profiles --
create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  email            text not null,
  full_name        text,
  company          text,
  phone            text,
  role             public.user_role not null default 'customer',
  organisation_id  uuid references public.organisations (id) on delete set null,
  billing_address  jsonb not null default '{}'::jsonb,
  notify_email     boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists profiles_role_idx on public.profiles (role);
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Auto-create a profile for every new auth user.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, company)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'company', '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role check used by RLS policies. SECURITY DEFINER avoids recursive RLS on profiles.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

-- ---------------------------------------------------------------- catalogue --
create table if not exists public.divisions (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique,
  name         text not null,
  tagline      text,
  description  text,
  accent       text,               -- hex colour used for division tiles
  icon         text,               -- lucide icon name
  sort         int not null default 0,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists public.products (
  id                      uuid primary key default gen_random_uuid(),
  division_id             uuid not null references public.divisions (id) on delete restrict,
  slug                    text not null unique,
  name                    text not null,
  summary                 text,
  description             text,
  active                  boolean not null default true,
  sort                    int not null default 0,
  -- dynamic sizing: 'custom' = any W x H within limits; 'preset' = named sizes
  -- (presets may still be combined with custom limits for "Custom size").
  size_mode               text not null default 'custom' check (size_mode in ('custom', 'preset')),
  min_width_mm            numeric(8,2) not null default 10,
  max_width_mm            numeric(8,2) not null default 1000,
  min_height_mm           numeric(8,2) not null default 10,
  max_height_mm           numeric(8,2) not null default 1000,
  default_width_mm        numeric(8,2) not null default 100,
  default_height_mm       numeric(8,2) not null default 100,
  size_presets            jsonb not null default '[]'::jsonb,   -- [{label, widthMm, heightMm, shape?}]
  shapes                  text[] not null default '{rect}',     -- rect | rounded | circle | oval
  min_qty                 int not null default 1,
  max_qty                 int not null default 100000,
  -- pricing parameters: {setupFee, baseUnit, ratePerCm2, minUnit, shapeSurcharge}
  pricing                 jsonb not null,
  -- print spec: {bleedMm, safeMm, dpi, colourMode, inks?, mirror, cutLine, holes[], mockup}
  print_spec              jsonb not null,
  supports_variable_data  boolean not null default false,
  turnaround_days         int not null default 3,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index if not exists products_division_idx on public.products (division_id);
drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

create table if not exists public.product_materials (
  id                uuid primary key default gen_random_uuid(),
  product_id        uuid not null references public.products (id) on delete cascade,
  name              text not null,
  description       text,
  price_multiplier  numeric(6,3) not null default 1,
  swatch            text,           -- hex for UI swatch / engraving colour
  sort              int not null default 0,
  active            boolean not null default true
);
create index if not exists product_materials_product_idx on public.product_materials (product_id);

-- Volume discounts: highest tier whose min_qty <= quantity applies.
create table if not exists public.price_tiers (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products (id) on delete cascade,
  min_qty       int not null check (min_qty > 0),
  discount_pct  numeric(5,2) not null check (discount_pct >= 0 and discount_pct < 100),
  unique (product_id, min_qty)
);

-- Template groups: starting designs per product, managed by admins.
create table if not exists public.templates (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products (id) on delete cascade,
  name         text not null,
  description  text,
  document     jsonb not null,      -- DesignDoc (see src/lib/design/types.ts)
  is_default   boolean not null default false,
  active       boolean not null default true,
  sort         int not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists templates_product_idx on public.templates (product_id);

-- ------------------------------------------------------------------ designs --
-- A customer's artwork + configuration. Saved designs power one-click reorder.
create table if not exists public.designs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  product_id     uuid not null references public.products (id) on delete restrict,
  template_id    uuid references public.templates (id) on delete set null,
  name           text not null default 'Untitled design',
  config         jsonb not null,      -- {widthMm, heightMm, materialId, shape, quantity, copiesPerRow}
  document       jsonb,               -- DesignDoc for designer artwork
  source         public.artwork_source not null default 'designer',
  upload_path    text,                -- storage path in `artwork` bucket for uploaded files
  upload_name    text,
  upload_mime    text,
  variable_data  jsonb,               -- {fileName, headers[], rows[{}]} for CSV merge jobs
  is_saved       boolean not null default true,
  approved_at    timestamptz,         -- set when a proof of this design is approved
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists designs_user_idx on public.designs (user_id, updated_at desc);
drop trigger if exists designs_touch on public.designs;
create trigger designs_touch before update on public.designs
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------------- orders --
create sequence if not exists public.order_number_seq start 10001;

create table if not exists public.orders (
  id                uuid primary key default gen_random_uuid(),
  order_number      text not null unique default ('DH-' || nextval('public.order_number_seq')::text),
  user_id           uuid not null references public.profiles (id) on delete restrict,
  organisation_id   uuid references public.organisations (id) on delete set null,
  status            public.order_status not null default 'quote',
  payment_status    public.payment_status not null default 'unpaid',
  currency          text not null default 'GBP',
  subtotal_ex_vat   numeric(12,2) not null default 0,   -- after volume discount
  discount_ex_vat   numeric(12,2) not null default 0,   -- informational
  vat_rate          numeric(5,4) not null default 0.2,
  vat_amount        numeric(12,2) not null default 0,
  total_inc_vat     numeric(12,2) not null default 0,
  payment_provider  text,                               -- 'stripe' | 'simulated'
  payment_ref       text,
  paid_at           timestamptz,
  reorder_of        uuid references public.orders (id) on delete set null,
  customer_note     text,
  admin_note        text,
  files_ready       boolean not null default false,     -- approval gate output
  archived          boolean not null default false,
  completed_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists orders_user_idx on public.orders (user_id, created_at desc);
create index if not exists orders_status_idx on public.orders (status, created_at desc);
drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

create table if not exists public.order_items (
  id                    uuid primary key default gen_random_uuid(),
  order_id              uuid not null references public.orders (id) on delete cascade,
  product_id            uuid not null references public.products (id) on delete restrict,
  design_id             uuid references public.designs (id) on delete set null,
  product_snapshot      jsonb not null,   -- name, division, print_spec at time of order
  config                jsonb not null,
  quantity              int not null check (quantity > 0),
  unit_price_ex_vat     numeric(12,4) not null,
  line_subtotal_ex_vat  numeric(12,2) not null,
  line_discount_ex_vat  numeric(12,2) not null default 0,
  pricing_breakdown     jsonb not null,
  artwork_source        public.artwork_source not null,
  created_at            timestamptz not null default now()
);
create index if not exists order_items_order_idx on public.order_items (order_id);

-- Append-only pipeline history.
create table if not exists public.order_events (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  from_status  public.order_status,
  to_status    public.order_status not null,
  actor_id     uuid references public.profiles (id) on delete set null,
  actor_label  text,                -- 'system' | 'customer' | 'admin'
  note         text,
  created_at   timestamptz not null default now()
);
create index if not exists order_events_order_idx on public.order_events (order_id, created_at);

-- ------------------------------------------------------------------- proofs --
create table if not exists public.proofs (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders (id) on delete cascade,
  order_item_id  uuid not null references public.order_items (id) on delete cascade,
  version        int not null check (version > 0),
  document       jsonb,             -- frozen DesignDoc snapshot (designer artwork)
  variable_data  jsonb,             -- frozen CSV snapshot
  upload_path    text,              -- frozen artwork file (upload path / admin proof)
  status         public.proof_status not null default 'pending',
  note           text,              -- what changed in this version
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  decided_at     timestamptz,
  unique (order_item_id, version)
);
create index if not exists proofs_order_idx on public.proofs (order_id, version);

-- Approval log: who approved which version and when.
create table if not exists public.proof_events (
  id          uuid primary key default gen_random_uuid(),
  proof_id    uuid not null references public.proofs (id) on delete cascade,
  order_id    uuid not null references public.orders (id) on delete cascade,
  version     int not null,
  action      text not null check (action in ('issued', 'approved', 'changes_requested', 'superseded')),
  actor_id    uuid references public.profiles (id) on delete set null,
  actor_role  text,
  actor_email text,
  note        text,
  ip          text,
  user_agent  text,
  created_at  timestamptz not null default now()
);
create index if not exists proof_events_order_idx on public.proof_events (order_id, created_at);

-- -------------------------------------------------------------- print files --
-- Production outputs: OrderID_ProductType_Date_Output, grouped per order folder.
create table if not exists public.print_files (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders (id) on delete cascade,
  order_item_id  uuid references public.order_items (id) on delete cascade,
  proof_id       uuid references public.proofs (id) on delete set null,
  kind           text not null,      -- print_pdf | print_png | row_pdf | row_png | merged_pdf | bundle_zip | cutline_svg | source
  file_name      text not null,
  storage_path   text not null,
  row_index      int,
  bytes          int,
  meta           jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);
create index if not exists print_files_order_idx on public.print_files (order_id);

-- ------------------------------------------------------------ notifications --
-- Every outbound email is logged here (also the fallback when no provider is set).
create table if not exists public.notifications (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid references public.profiles (id) on delete set null,
  order_id      uuid references public.orders (id) on delete set null,
  to_email      text not null,
  subject       text not null,
  body_text     text not null,
  type          text not null,      -- order_paid | proof_ready | proof_approved | changes_requested | status_update | completed | welcome
  channel       text not null default 'email',
  status        text not null default 'logged',  -- sent | logged | failed
  provider      text,
  provider_ref  text,
  error         text,
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- ------------------------------------------------------------------ gallery --
create table if not exists public.gallery_items (
  id            uuid primary key default gen_random_uuid(),
  division_id   uuid not null references public.divisions (id) on delete cascade,
  product_slug  text,
  title         text not null,
  caption       text,
  client        text,
  image_url     text,               -- photo of real work (admin upload)
  document      jsonb,              -- or a DesignDoc rendered live by the print engine
  sort          int not null default 0,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

-- ----------------------------------------------------------------- settings --
create table if not exists public.app_settings (
  key    text primary key,
  value  jsonb not null
);

-- =============================================================================
-- Row Level Security
-- =============================================================================
alter table public.organisations     enable row level security;
alter table public.profiles          enable row level security;
alter table public.divisions         enable row level security;
alter table public.products          enable row level security;
alter table public.product_materials enable row level security;
alter table public.price_tiers       enable row level security;
alter table public.templates         enable row level security;
alter table public.designs           enable row level security;
alter table public.orders            enable row level security;
alter table public.order_items       enable row level security;
alter table public.order_events      enable row level security;
alter table public.proofs            enable row level security;
alter table public.proof_events      enable row level security;
alter table public.print_files       enable row level security;
alter table public.notifications     enable row level security;
alter table public.gallery_items     enable row level security;
alter table public.app_settings      enable row level security;

-- Drop & recreate so this file is idempotent.
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- organisations
create policy org_read on public.organisations for select to authenticated
  using (public.is_admin() or id in (select organisation_id from public.profiles where id = auth.uid()));
create policy org_admin on public.organisations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- profiles: self or admin. Column-level grants below stop customers editing `role`.
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke update on public.profiles from authenticated, anon;
grant update (full_name, company, phone, billing_address, notify_email) on public.profiles to authenticated;

-- public catalogue: anyone can read active rows; admins read/write everything.
create policy divisions_read on public.divisions for select to anon, authenticated using (active or public.is_admin());
create policy divisions_admin on public.divisions for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy products_read on public.products for select to anon, authenticated using (active or public.is_admin());
create policy products_admin on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy materials_read on public.product_materials for select to anon, authenticated using (active or public.is_admin());
create policy materials_admin on public.product_materials for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy tiers_read on public.price_tiers for select to anon, authenticated using (true);
create policy tiers_admin on public.price_tiers for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy templates_read on public.templates for select to anon, authenticated using (active or public.is_admin());
create policy templates_admin on public.templates for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy gallery_read on public.gallery_items for select to anon, authenticated using (active or public.is_admin());
create policy gallery_admin on public.gallery_items for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy settings_read on public.app_settings for select to anon, authenticated using (true);
create policy settings_admin on public.app_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- designs: owners manage their own; admins can read all.
create policy designs_owner on public.designs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy designs_admin_read on public.designs for select to authenticated using (public.is_admin());

-- orders & children: customers read their own; all writes happen server-side
-- (service role) after server-side pricing / validation, or by admins.
create policy orders_owner_read on public.orders for select to authenticated using (user_id = auth.uid());
create policy orders_admin on public.orders for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy items_owner_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
create policy items_admin on public.order_items for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy order_events_owner_read on public.order_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
create policy order_events_admin on public.order_events for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy proofs_owner_read on public.proofs for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
create policy proofs_admin on public.proofs for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy proof_events_owner_read on public.proof_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
create policy proof_events_admin on public.proof_events for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- production files: admins only. Customers never see these rows.
create policy print_files_admin on public.print_files for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy notifications_owner_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_owner_mark on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_admin on public.notifications for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Storage buckets
--   artwork      (private) customer logos + uploaded finished artwork: {uid}/...
--   print-files  (private) production output, admin + service role only
--   gallery      (public)  photos of real work
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values
  ('artwork', 'artwork', false, 52428800),
  ('print-files', 'print-files', false, 524288000),
  ('gallery', 'gallery', true, 10485760)
on conflict (id) do nothing;

drop policy if exists artwork_owner_insert on storage.objects;
drop policy if exists artwork_owner_read on storage.objects;
drop policy if exists artwork_owner_update on storage.objects;
drop policy if exists artwork_admin_all on storage.objects;
drop policy if exists print_files_admin_all on storage.objects;
drop policy if exists gallery_public_read on storage.objects;
drop policy if exists gallery_admin_write on storage.objects;

create policy artwork_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'artwork' and (storage.foldername(name))[1] = auth.uid()::text);
create policy artwork_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'artwork' and (storage.foldername(name))[1] = auth.uid()::text);
create policy artwork_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'artwork' and (storage.foldername(name))[1] = auth.uid()::text);
create policy artwork_admin_all on storage.objects for all to authenticated
  using (bucket_id = 'artwork' and public.is_admin()) with check (bucket_id = 'artwork' and public.is_admin());
create policy print_files_admin_all on storage.objects for all to authenticated
  using (bucket_id = 'print-files' and public.is_admin()) with check (bucket_id = 'print-files' and public.is_admin());
create policy gallery_public_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'gallery');
create policy gallery_admin_write on storage.objects for all to authenticated
  using (bucket_id = 'gallery' and public.is_admin()) with check (bucket_id = 'gallery' and public.is_admin());

-- =============================================================================
-- Reporting view (admin analytics). security_invoker so RLS still applies.
-- =============================================================================
create or replace view public.v_order_report with (security_invoker = true) as
select
  o.id as order_id,
  o.order_number,
  o.status,
  o.payment_status,
  o.created_at,
  o.paid_at,
  o.total_inc_vat,
  o.subtotal_ex_vat,
  o.vat_amount,
  oi.quantity,
  p.slug as product_slug,
  p.name as product_name,
  d.slug as division_slug,
  d.name as division_name
from public.orders o
join public.order_items oi on oi.order_id = o.id
join public.products p on p.id = oi.product_id
join public.divisions d on d.id = p.division_id;
