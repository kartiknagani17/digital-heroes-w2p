-- 0002 · Internal job notes live in their own admin-only table.
--
-- `orders.admin_note` was readable by the order's customer: RLS filters rows,
-- not columns, and `orders_owner_read` exposes the whole row through the
-- Supabase API. Studio notes are internal, so they move to a table that only
-- admins can read or write. Idempotent: safe to re-run.

create table if not exists public.order_admin_notes (
  order_id    uuid primary key references public.orders (id) on delete cascade,
  note        text not null default '',
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);

alter table public.order_admin_notes enable row level security;

drop policy if exists order_admin_notes_admin_all on public.order_admin_notes;
create policy order_admin_notes_admin_all on public.order_admin_notes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- carry existing notes over, then drop the customer-visible column
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'admin_note'
  ) then
    insert into public.order_admin_notes (order_id, note)
      select id, admin_note from public.orders where coalesce(admin_note, '') <> ''
      on conflict (order_id) do nothing;
    alter table public.orders drop column admin_note;
  end if;
end $$;
