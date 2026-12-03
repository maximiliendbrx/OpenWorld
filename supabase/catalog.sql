-- HorizonsGPX : bibliothèque (dossiers, parcours et listes de points KMZ), lisible par tous les comptes,
-- modifiable uniquement par les administrateurs. À exécuter dans le SQL Editor Supabase. Ce script est rejouable.
begin;

-- 1) Administrateurs de la bibliothèque. Personne ne peut s’ajouter depuis le site.
create table if not exists public.openworld_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.openworld_admins enable row level security;
revoke all on public.openworld_admins from public, anon, authenticated;
grant select on public.openworld_admins to authenticated;
drop policy if exists openworld_admins_read on public.openworld_admins;
create policy openworld_admins_read on public.openworld_admins for select to authenticated
  using ((select auth.uid()) = user_id);

-- 2) Dossiers (imbriqués) et parcours.
create table if not exists public.openworld_catalog_folders (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.openworld_catalog_folders(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  check (parent_id <> id)
);
create index if not exists openworld_catalog_folders_parent on public.openworld_catalog_folders (parent_id);

create table if not exists public.openworld_catalog_routes (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references public.openworld_catalog_folders(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  activity text not null check (activity in ('road', 'gravel', 'mtb')),
  distance_m integer not null default 0 check (distance_m >= 0),
  ascent_m integer check (ascent_m >= 0),
  stages integer not null default 1 check (stages between 1 and 1000),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) < 6000000),
  created_at timestamptz not null default now()
);
create index if not exists openworld_catalog_routes_folder on public.openworld_catalog_routes (folder_id);

create table if not exists public.openworld_catalog_lists (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references public.openworld_catalog_folders(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  point_count integer not null check (point_count between 1 and 2000),
  icons text not null default '' check (char_length(icons) <= 100),
  points jsonb not null check (jsonb_typeof(points) = 'array' and octet_length(points::text) < 6000000),
  created_at timestamptz not null default now()
);
create index if not exists openworld_catalog_lists_folder on public.openworld_catalog_lists (folder_id);

-- Un dossier ne peut pas être rangé dans lui-même ni dans l’un de ses sous-dossiers.
create or replace function public.openworld_catalog_no_cycle() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.parent_id is not null and exists (
    with recursive up as (
      select f.id, f.parent_id from public.openworld_catalog_folders f where f.id = new.parent_id
      union
      select f.id, f.parent_id from public.openworld_catalog_folders f join up on f.id = up.parent_id
    )
    select 1 from up where up.id = new.id
  ) then
    raise exception 'catalog_cycle' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists openworld_catalog_no_cycle on public.openworld_catalog_folders;
create trigger openworld_catalog_no_cycle before update of parent_id on public.openworld_catalog_folders
  for each row execute function public.openworld_catalog_no_cycle();

-- 3) Droits : lecture pour tout compte connecté, écriture pour les seuls administrateurs. Rien sans compte.
alter table public.openworld_catalog_folders enable row level security;
alter table public.openworld_catalog_routes enable row level security;
revoke all on public.openworld_catalog_folders from public, anon, authenticated;
revoke all on public.openworld_catalog_routes from public, anon, authenticated;
grant select, insert, update, delete on public.openworld_catalog_folders to authenticated;
grant select, insert, update, delete on public.openworld_catalog_routes to authenticated;

drop policy if exists openworld_catalog_folders_read on public.openworld_catalog_folders;
create policy openworld_catalog_folders_read on public.openworld_catalog_folders for select to authenticated using (true);
drop policy if exists openworld_catalog_folders_insert on public.openworld_catalog_folders;
create policy openworld_catalog_folders_insert on public.openworld_catalog_folders for insert to authenticated
  with check (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())));
drop policy if exists openworld_catalog_folders_update on public.openworld_catalog_folders;
create policy openworld_catalog_folders_update on public.openworld_catalog_folders for update to authenticated
  using (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())));
drop policy if exists openworld_catalog_folders_delete on public.openworld_catalog_folders;
create policy openworld_catalog_folders_delete on public.openworld_catalog_folders for delete to authenticated
  using (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())));

drop policy if exists openworld_catalog_routes_read on public.openworld_catalog_routes;
create policy openworld_catalog_routes_read on public.openworld_catalog_routes for select to authenticated using (true);
drop policy if exists openworld_catalog_routes_insert on public.openworld_catalog_routes;
create policy openworld_catalog_routes_insert on public.openworld_catalog_routes for insert to authenticated
  with check (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())));
drop policy if exists openworld_catalog_routes_update on public.openworld_catalog_routes;
create policy openworld_catalog_routes_update on public.openworld_catalog_routes for update to authenticated
  using (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())));
drop policy if exists openworld_catalog_routes_delete on public.openworld_catalog_routes;
create policy openworld_catalog_routes_delete on public.openworld_catalog_routes for delete to authenticated
  using (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())));

alter table public.openworld_catalog_lists enable row level security;
revoke all on public.openworld_catalog_lists from public, anon, authenticated;
grant select, insert, update, delete on public.openworld_catalog_lists to authenticated;
drop policy if exists openworld_catalog_lists_read on public.openworld_catalog_lists;
create policy openworld_catalog_lists_read on public.openworld_catalog_lists for select to authenticated using (true);
drop policy if exists openworld_catalog_lists_insert on public.openworld_catalog_lists;
create policy openworld_catalog_lists_insert on public.openworld_catalog_lists for insert to authenticated
  with check (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())));
drop policy if exists openworld_catalog_lists_update on public.openworld_catalog_lists;
create policy openworld_catalog_lists_update on public.openworld_catalog_lists for update to authenticated
  using (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())));
drop policy if exists openworld_catalog_lists_delete on public.openworld_catalog_lists;
create policy openworld_catalog_lists_delete on public.openworld_catalog_lists for delete to authenticated
  using (exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid())));

commit;

-- Ensuite, désigner l’administrateur (remplacer l’adresse par celle de son compte) :
-- insert into public.openworld_admins (user_id)
--   select id from auth.users where email = 'adresse@exemple.fr' on conflict do nothing;
