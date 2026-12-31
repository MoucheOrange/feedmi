-- Durcissement après l'avis de sécurité de Supabase.
-- Les fonctions de contrôle ne répondent que pour la personne connectée : appelées directement,
-- elles ne révèlent rien sur les amitiés ou les séances des autres.
create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() in (a, b) and exists (select 1 from friend_access where owner = a and friend = b);
$$;

create or replace function public.shows_details(owner_id uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select viewer = auth.uid() and exists (select 1 from friend_access where owner = owner_id and friend = viewer and level = 'close');
$$;

create or replace function public.is_member(sid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select uid = auth.uid() and exists (select 1 from session_members where session_id = sid and user_id = uid);
$$;

-- Fonctions internes : ni appelables par l'app, ni modifiables par le chemin de recherche.
alter function public.make_friend_code(text) set search_path = public;
revoke execute on function public.make_friend_code(text) from public, anon, authenticated;
revoke execute on function public.on_new_user() from public, anon, authenticated;
