-- Only the browser holds the key. Even the authenticated owner writes ciphertext.
create table if not exists public.ciei_vaults (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  packet jsonb not null check (
    jsonb_typeof(packet) = 'object'
    and packet ?& array['v', 'iv', 'data']
    and packet - array['v', 'iv', 'data'] = '{}'::jsonb
    and packet->'v' = '1'::jsonb
    and jsonb_typeof(packet->'iv') = 'string'
    and packet->>'iv' ~ '^[A-Za-z0-9_-]{16}$'
    and jsonb_typeof(packet->'data') = 'string'
    and length(packet->>'data') between 22 and 700000
    and packet->>'data' !~ '[^A-Za-z0-9_-]'
  )
);

alter table public.ciei_vaults enable row level security;
revoke all on public.ciei_vaults from public, anon, authenticated;
grant select, delete, insert (packet), update (packet, revision)
  on public.ciei_vaults to authenticated;

drop policy if exists ciei_vault_owner on public.ciei_vaults;
create policy ciei_vault_owner on public.ciei_vaults for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Submissions have no author, address, free-form notes or profile fields.
create table if not exists public.ciei_dishes (
  id uuid primary key default gen_random_uuid(),
  dish_name text not null check (
    length(dish_name) between 1 and 180 and btrim(dish_name) <> '' and dish_name !~ '[[:cntrl:]]'
  ),
  restaurant_name text check (
    length(restaurant_name) between 1 and 180 and btrim(restaurant_name) <> '' and restaurant_name !~ '[[:cntrl:]]'
  ),
  restaurant_city text check (
    length(restaurant_city) between 1 and 120 and btrim(restaurant_city) <> '' and restaurant_city !~ '[[:cntrl:]]'
  ),
  ingredient_ids text[] not null check (
    cardinality(ingredient_ids) between 1 and 100
    -- PostgreSQL quotes non-identifiers in its array representation. Reject them, NULLs and nested arrays.
    and ingredient_ids::text ~ '^\{[a-z0-9_-]{1,64}(,[a-z0-9_-]{1,64})*\}$'
  ),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'community_verified', 'rejected')),
  created_at timestamptz not null default now()
);
create index if not exists ciei_dishes_status_date on public.ciei_dishes (status, created_at desc);

alter table public.ciei_dishes enable row level security;
revoke all on public.ciei_dishes from public, anon, authenticated;
grant select on public.ciei_dishes to anon, authenticated;
grant insert (dish_name, restaurant_name, restaurant_city, ingredient_ids), update (status)
  on public.ciei_dishes to authenticated;

drop policy if exists ciei_read_verified on public.ciei_dishes;
create policy ciei_read_verified on public.ciei_dishes for select to anon, authenticated
  using (status = 'community_verified');

drop policy if exists ciei_submit on public.ciei_dishes;
create policy ciei_submit on public.ciei_dishes for insert to authenticated
  with check (status = 'pending_review');

-- Only the Auth admin can set app_metadata. Never trust user_metadata for moderation.
drop policy if exists ciei_moderator_read on public.ciei_dishes;
create policy ciei_moderator_read on public.ciei_dishes for select to authenticated
  using (((select auth.jwt())->'app_metadata'->>'ciei_moderator') = 'true');

drop policy if exists ciei_moderator_review on public.ciei_dishes;
create policy ciei_moderator_review on public.ciei_dishes for update to authenticated
  using (((select auth.jwt())->'app_metadata'->>'ciei_moderator') = 'true');

notify pgrst, 'reload schema';
