-- HorizonsGPX : messages envoyés depuis le site (idées et problèmes), transmis par la fonction « send-message ».
-- Aucun accès direct depuis le navigateur : seule la fonction (rôle service) lit et écrit. Rejouable.
create table if not exists public.openworld_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('suggestion', 'probleme')),
  message text not null check (char_length(message) between 5 and 3000),
  sender_name text not null default '',
  sender_email text not null,
  page text not null default '',
  browser text not null default '',
  emailed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists openworld_messages_user_idx on public.openworld_messages (user_id, created_at desc);
create index if not exists openworld_messages_date_idx on public.openworld_messages (created_at desc);
alter table public.openworld_messages enable row level security;
revoke all on public.openworld_messages from public, anon, authenticated;
-- La fonction d'envoi (rôle service_role) retrouve un message par son id et le marque comme envoyé ; rien d'autre.
grant select (id), update (emailed) on public.openworld_messages to service_role;

-- Enregistre un message en appliquant les limites : 5 par heure et par compte, 40 par jour pour tout le site
-- (pour ne pas épuiser le quota d'e-mails, partagé avec les e-mails d'inscription).
create or replace function public.openworld_record_message(p_user uuid, p_kind text, p_message text, p_name text, p_email text, p_page text, p_browser text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('openworld_messages'));
  if (select count(*) from public.openworld_messages where user_id = p_user and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.openworld_messages where created_at > now() - interval '24 hours') >= 40 then
    raise exception 'rate_limited';
  end if;
  insert into public.openworld_messages (user_id, kind, message, sender_name, sender_email, page, browser)
  values (p_user, p_kind, p_message, p_name, p_email, p_page, p_browser)
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.openworld_record_message(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.openworld_record_message(uuid, text, text, text, text, text, text) to service_role;
