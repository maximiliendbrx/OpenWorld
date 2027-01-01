-- Migration unique après public-launch, free-service, messages et catalog-contributors.
create schema hgp_private;
revoke all on schema hgp_private from public, anon, authenticated;
create table hgp_private.staff (
  member uuid primary key references auth.users(id) on delete restrict,
  privilege text not null check (privilege in ('owner','admin'))
);
create unique index single_owner on hgp_private.staff(privilege) where privilege='owner';
create table hgp_private.gifts (
  member uuid references auth.users(id) on delete cascade not null,
  created timestamptz not null default now(), expires timestamptz, revoked timestamptz,
  reason text not null
);
create unique index current_gift on hgp_private.gifts(member) where revoked is null;
create table hgp_private.history (
  member uuid references auth.users(id) on delete cascade not null,
  created timestamptz not null default now(), plan text, status text, ends timestamptz
);
insert into hgp_private.history select user_id, updated_at, plan, status, current_period_end from public.openworld_subscriptions;
create function hgp_private.track_plan() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    insert into hgp_private.history(member,plan,status)
      select old.user_id,old.plan,'removed' where exists(select from auth.users where id=old.user_id);
  elsif tg_op='INSERT' or (old.plan,old.status,old.current_period_end) is distinct from (new.plan,new.status,new.current_period_end) then
    insert into hgp_private.history(member,plan,status,ends) values(new.user_id,new.plan,new.status,new.current_period_end);
  end if;
  return null;
end $$;
create trigger hgp_plan_history after insert or update or delete on public.openworld_subscriptions
for each row execute function hgp_private.track_plan();
create table hgp_private.audit (
  created timestamptz not null default now(), actor uuid not null, action text not null, target uuid, detail text
);
alter table public.openworld_messages add column resolution text not null default 'new' check(resolution in ('new','pending','done'));

create or replace function public.openworld_is_pro(uid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select uid=auth.uid() and (exists(select from public.openworld_subscriptions where user_id=uid and plan='pro'
    and status in ('active','trialing') and (current_period_end is null or current_period_end>now()))
    or exists(select from hgp_private.gifts where member=uid and revoked is null and (expires is null or expires>now())))
$$;

-- Même les jetons déjà émis ne doivent plus donner accès aux documents après suspension.
create function public.hgp_active() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from auth.users where id=auth.uid() and deleted_at is null and (banned_until is null or banned_until<=now()))
$$;
revoke all on function public.hgp_active() from public,anon;
grant execute on function public.hgp_active() to authenticated;
do $$
declare t text;
begin
  foreach t in array array['openworld_documents','openworld_subscriptions','openworld_catalog_routes','openworld_catalog_lists','openworld_catalog_folders','openworld_catalog_contributors','openworld_admins','openworld_members'] loop
    execute format('create policy hgp_active_only on public.%I as restrictive for all to authenticated using ((select public.hgp_active())) with check ((select public.hgp_active()))',t);
  end loop;
end $$;

create function public.hgp_role() returns text language sql stable security definer set search_path='' as $$
  select privilege from hgp_private.staff where member=auth.uid() and public.hgp_active()
$$;
revoke all on function public.hgp_role() from public,anon;
grant execute on function public.hgp_role() to authenticated;

create function hgp_private.authorize() returns text language plpgsql stable set search_path='' as $$
declare r text:=public.hgp_role();
begin
  if r is null or (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
    select from auth.sessions s where s.user_id=auth.uid() and s.id=(auth.jwt()->>'session_id')::uuid
    and s.aal='aal2' and (s.not_after is null or s.not_after>now())
    and exists(select from auth.mfa_factors f where f.user_id=s.user_id and f.status='verified' and f.factor_type='totp')
  ) then raise exception 'Accès refusé' using errcode='42501'; end if;
  return r;
end $$;

create view hgp_private.people as
select u.id,u.email,u.raw_user_meta_data->>'first_name' as first,u.raw_user_meta_data->>'last_name' as last,
  coalesce(nullif(u.phone,''),u.raw_user_meta_data->>'phone') as phone,
  u.created_at as joined,u.last_sign_in_at as seen,u.email_confirmed_at is not null as verified,
  coalesce(u.banned_until>now(),false) as banned,coalesce(a.privilege,'user') as privilege,
  s.plan,s.status,s.current_period_end as ends,
  coalesce(s.plan='pro' and s.status in ('active','trialing') and (s.current_period_end is null or s.current_period_end>now()),false) as subscribed,
  exists(select from hgp_private.history h where h.member=u.id and h.plan='pro' and h.status in ('active','trialing','canceled','cancelled','past_due')) as previous,
  g.member is not null as gifted,g.expires,
  case when jsonb_typeof(d.payload)='array' then jsonb_array_length(d.payload) else 0 end as routes
from auth.users u left join hgp_private.staff a on a.member=u.id
left join public.openworld_subscriptions s on s.user_id=u.id
left join hgp_private.gifts g on g.member=u.id and g.revoked is null and (g.expires is null or g.expires>now())
left join public.openworld_documents d on d.user_id=u.id and d.document_key='saved'
where u.deleted_at is null;

create function public.hgp_read(section text, target uuid default null, page_no int default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r text:=hgp_private.authorize();
begin
  if section='people' then
    return jsonb_build_object('role',r,'people',(select jsonb_agg(p order by joined desc) from hgp_private.people p),
      'tickets',(select count(*) from public.openworld_messages where resolution<>'done'),
      'catalog',(select count(*) from public.openworld_catalog_routes),
      'lists',(select count(*) from public.openworld_catalog_lists));
  elsif section='person' then
    return jsonb_build_object(
      'km',(select round(sum((item#>>'{snapshot,cached,route,distance}')::numeric)/1000,1)
        from public.openworld_documents d cross join lateral jsonb_array_elements(case when jsonb_typeof(payload)='array' then payload else '[]' end) item
        where user_id=target and document_key='saved' and jsonb_typeof(item#>'{snapshot,cached,route,distance}')='number'),
      'points',(select sum(case when jsonb_typeof(item->'points')='array' then jsonb_array_length(item->'points') else 0 end)
        from public.openworld_documents d cross join lateral jsonb_array_elements(case when jsonb_typeof(payload)='array' then payload else '[]' end) item
        where user_id=target and document_key='library'),
      'gifts',(select jsonb_agg(g order by created desc) from hgp_private.gifts g where member=target),
      'history',(select jsonb_agg(h order by created desc) from hgp_private.history h where member=target));
  elsif section='tickets' then
    return (select jsonb_agg(m) from (select * from public.openworld_messages order by created_at desc limit 50 offset 50*page_no) m);
  elsif section='audit' then
    return (select jsonb_agg(x) from (select a.*, u.email as who, t.email as recipient from hgp_private.audit a
      left join auth.users u on u.id=a.actor left join auth.users t on t.id=a.target order by a.created desc limit 50 offset 50*page_no) x);
  end if;
  raise exception 'Section inconnue';
end $$;

create function public.hgp_change(op text, target uuid, params jsonb default '{}')
returns void language plpgsql security definer set search_path='' as $$
declare r text; u auth.users; level text; until_date timestamptz; note text;
begin
  perform pg_advisory_xact_lock(hashtext('hgp_staff_actions'));
  r:=hgp_private.authorize();
  if op='ticket' then
    note:=params->>'status';
    update public.openworld_messages set resolution=note where id=target;
    if not found then raise exception 'Message introuvable'; end if;
  else
    select * into strict u from auth.users where id=target and deleted_at is null for update;
    if lower(u.email) is distinct from lower(params->>'email') or u.email is null then raise exception 'Adresse modifiée'; end if;
    select privilege into level from hgp_private.staff where member=target;
    if level='owner' or target=auth.uid() or (level='admin' and r<>'owner') then raise exception 'Compte protégé'; end if;
    if op='promote' and r='owner' and level is null and u.email_confirmed_at is not null and coalesce(u.banned_until<=now(),true) then
      insert into hgp_private.staff values(target,'admin');
    elsif op='demote' and r='owner' and level='admin' then
      delete from hgp_private.staff where member=target and privilege='admin';
    elsif op='gift' and u.email_confirmed_at is not null then
      until_date:=case params->>'duration'
        when '7d' then now()+interval '7 days' when '1m' then now()+interval '1 month'
        when '3m' then now()+interval '3 months' when '6m' then now()+interval '6 months'
        when '1y' then now()+interval '1 year' when 'custom' then (params->>'expires')::timestamptz end;
      if (params->>'duration' is distinct from 'life') and (until_date is null or until_date<=now() or not isfinite(until_date)) then raise exception 'Date invalide'; end if;
      update hgp_private.gifts set revoked=now() where member=target and revoked is null and (expires is null or expires>now());
      update hgp_private.gifts set revoked=expires where member=target and revoked is null;
      insert into hgp_private.gifts(member,expires,reason) values(target,until_date,left(coalesce(params->>'reason',''),250));
      note:=coalesce(until_date::text,'À vie');
    elsif op='revoke' then
      update hgp_private.gifts set revoked=now() where member=target and revoked is null and (expires is null or expires>now());
      if not found then raise exception 'Offre déjà terminée'; end if;
    elsif level is null and op in ('suspend','restore') then
      update auth.users set banned_until=case when op='suspend' then now()+interval '100 years' end where id=target;
      if op='suspend' then delete from auth.sessions where user_id=target; end if;
    elsif level is null and op='profile' then
      update auth.users set raw_user_meta_data=coalesce(raw_user_meta_data,'{}')||jsonb_build_object(
        'first_name',left(trim(params->>'first'),80),'last_name',left(trim(params->>'last'),80)) where id=target;
    elsif level is null and op='delete' and r='owner' and params->>'confirm'=u.email then
      if exists(select from public.openworld_subscriptions where user_id=target and status in ('active','trialing','past_due')) then raise exception 'Abonnement à clôturer'; end if;
      delete from auth.users where id=target;
    else raise exception 'Action refusée' using errcode='42501';
    end if;
  end if;
  insert into hgp_private.audit values(now(),auth.uid(),op,target,note);
end $$;
revoke all on function public.hgp_read(text,uuid,int),public.hgp_change(text,uuid,jsonb) from public,anon;
grant execute on function public.hgp_read(text,uuid,int),public.hgp_change(text,uuid,jsonb) to authenticated;
