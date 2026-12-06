-- HorizonsGPX : contributeurs de la bibliothèque. Un administrateur peut autoriser une personne (compte confirmé) à
-- ajouter des parcours et des listes de points dans un dossier et ses sous-dossiers, et à renommer ou retirer ce
-- qu'elle a elle-même ajouté. Elle ne peut ni créer de dossier, ni toucher au reste.
-- À exécuter dans le SQL Editor Supabase, APRÈS catalog.sql (qui redéfinit les droits d'écriture : le rejouer
-- effacerait ceux-ci). Ce script est rejouable.
begin;

-- 1) Qui peut ajouter où (un dossier donné vaut aussi pour ses sous-dossiers).
create table if not exists public.openworld_catalog_contributors (
  folder_id uuid not null references public.openworld_catalog_folders(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (folder_id, user_id)
);
create index if not exists openworld_catalog_contributors_user on public.openworld_catalog_contributors (user_id);
alter table public.openworld_catalog_contributors enable row level security;
revoke all on public.openworld_catalog_contributors from public, anon, authenticated;
grant select on public.openworld_catalog_contributors to authenticated;
drop policy if exists openworld_catalog_contributors_read on public.openworld_catalog_contributors;
create policy openworld_catalog_contributors_read on public.openworld_catalog_contributors for select to authenticated
  using ((select auth.uid()) = user_id);

-- 2) Auteur de chaque élément (vide pour ceux publiés avant ce script : seuls les administrateurs les modifient).
alter table public.openworld_catalog_routes add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.openworld_catalog_routes alter column created_by set default auth.uid();
alter table public.openworld_catalog_lists add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.openworld_catalog_lists alter column created_by set default auth.uid();

-- 3) Fonctions de contrôle (exécutées avec les droits du propriétaire, pour lire les tables protégées).
create or replace function public.openworld_catalog_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.openworld_admins a where a.user_id = (select auth.uid()))
$$;

create or replace function public.openworld_catalog_can_add(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.openworld_catalog_is_admin() or (target is not null and exists (
    with recursive up as (
      select f.id, f.parent_id from public.openworld_catalog_folders f where f.id = target
      union
      select f.id, f.parent_id from public.openworld_catalog_folders f join up on f.id = up.parent_id
    )
    select 1 from up join public.openworld_catalog_contributors c on c.folder_id = up.id
    where c.user_id = (select auth.uid())
  ))
$$;

-- 4) Droits d'écriture : administrateurs partout ; contributeurs dans leurs dossiers, sur leurs propres éléments.
drop policy if exists openworld_catalog_routes_insert on public.openworld_catalog_routes;
create policy openworld_catalog_routes_insert on public.openworld_catalog_routes for insert to authenticated
  with check (public.openworld_catalog_can_add(folder_id) and (created_by = (select auth.uid()) or public.openworld_catalog_is_admin()));
drop policy if exists openworld_catalog_routes_update on public.openworld_catalog_routes;
create policy openworld_catalog_routes_update on public.openworld_catalog_routes for update to authenticated
  using (public.openworld_catalog_is_admin() or (created_by = (select auth.uid()) and public.openworld_catalog_can_add(folder_id)))
  with check (public.openworld_catalog_is_admin() or (created_by = (select auth.uid()) and public.openworld_catalog_can_add(folder_id)));
drop policy if exists openworld_catalog_routes_delete on public.openworld_catalog_routes;
create policy openworld_catalog_routes_delete on public.openworld_catalog_routes for delete to authenticated
  using (public.openworld_catalog_is_admin() or (created_by = (select auth.uid()) and public.openworld_catalog_can_add(folder_id)));

drop policy if exists openworld_catalog_lists_insert on public.openworld_catalog_lists;
create policy openworld_catalog_lists_insert on public.openworld_catalog_lists for insert to authenticated
  with check (public.openworld_catalog_can_add(folder_id) and (created_by = (select auth.uid()) or public.openworld_catalog_is_admin()));
drop policy if exists openworld_catalog_lists_update on public.openworld_catalog_lists;
create policy openworld_catalog_lists_update on public.openworld_catalog_lists for update to authenticated
  using (public.openworld_catalog_is_admin() or (created_by = (select auth.uid()) and public.openworld_catalog_can_add(folder_id)))
  with check (public.openworld_catalog_is_admin() or (created_by = (select auth.uid()) and public.openworld_catalog_can_add(folder_id)));
drop policy if exists openworld_catalog_lists_delete on public.openworld_catalog_lists;
create policy openworld_catalog_lists_delete on public.openworld_catalog_lists for delete to authenticated
  using (public.openworld_catalog_is_admin() or (created_by = (select auth.uid()) and public.openworld_catalog_can_add(folder_id)));

-- 5) Gestion des contributeurs, réservée aux administrateurs (le site n'a pas accès à la liste des comptes).
create or replace function public.openworld_catalog_contributors_list(target uuid)
returns table (user_id uuid, email text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.openworld_catalog_is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select c.user_id, u.email::text from public.openworld_catalog_contributors c
    join auth.users u on u.id = c.user_id where c.folder_id = target order by u.email;
end $$;

create or replace function public.openworld_catalog_contributor_add(target uuid, address text) returns text
language plpgsql security definer set search_path = public as $$
declare found uuid;
begin
  if not public.openworld_catalog_is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select u.id into found from auth.users u
    where lower(u.email) = lower(btrim(address)) and u.email_confirmed_at is not null limit 1;
  if found is null then return 'not_found'; end if;
  insert into public.openworld_catalog_contributors (folder_id, user_id) values (target, found) on conflict do nothing;
  return 'ok';
end $$;

create or replace function public.openworld_catalog_contributor_remove(target uuid, member uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.openworld_catalog_is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from public.openworld_catalog_contributors where folder_id = target and user_id = member;
end $$;

revoke all on function public.openworld_catalog_is_admin() from public, anon;
revoke all on function public.openworld_catalog_can_add(uuid) from public, anon;
revoke all on function public.openworld_catalog_contributors_list(uuid) from public, anon;
revoke all on function public.openworld_catalog_contributor_add(uuid, text) from public, anon;
revoke all on function public.openworld_catalog_contributor_remove(uuid, uuid) from public, anon;
grant execute on function public.openworld_catalog_is_admin() to authenticated;
grant execute on function public.openworld_catalog_can_add(uuid) to authenticated;
grant execute on function public.openworld_catalog_contributors_list(uuid) to authenticated;
grant execute on function public.openworld_catalog_contributor_add(uuid, text) to authenticated;
grant execute on function public.openworld_catalog_contributor_remove(uuid, uuid) to authenticated;

commit;
