-- FeedMi, version 2 : amis, invitations et séances partagées.
-- Les droits sont appliqués par la base (Row Level Security), pas seulement par l'app.
-- Un ami simple ne voit que libre/occupé ; un ami proche voit le détail. Statut à sens unique.

-- ---------- Profils ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null check (length(first_name) between 1 and 40),
  friend_code text not null unique,
  created_at timestamptz not null default now()
);

-- Code d'ami lisible : 3 lettres du prénom + 4 chiffres (« MOU-4821 »), unique.
create or replace function public.make_friend_code(name text) returns text
language plpgsql as $$
declare
  base text := upper(substr(regexp_replace(translate(coalesce(name, 'X'),
    'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucAAAEEEEIIOOUUUC'), '[^A-Za-z]', '', 'g') || 'XXX', 1, 3));
  c text;
begin
  loop
    c := base || '-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
    exit when not exists (select 1 from public.profiles where friend_code = c);
  end loop;
  return c;
end $$;

-- Le profil naît avec le compte (connexion par e-mail et code, sans mot de passe).
create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  name text := coalesce(nullif(new.raw_user_meta_data ->> 'first_name', ''), split_part(new.email, '@', 1));
begin
  insert into public.profiles (id, first_name, friend_code) values (new.id, name, public.make_friend_code(name));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.on_new_user();

-- ---------- Amis ----------
-- Une amitié = deux lignes, une par sens : ce que `owner` montre à `friend`.
create table public.friend_access (
  owner uuid not null references public.profiles (id) on delete cascade,
  friend uuid not null references public.profiles (id) on delete cascade,
  level text not null default 'simple' check (level in ('simple', 'close')),
  since timestamptz not null default now(),
  primary key (owner, friend),
  check (owner <> friend)
);

create table public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (from_id, to_id),
  check (from_id <> to_id)
);

-- Lien d'invitation : valable 7 jours ; l'accepter crée l'amitié.
create table public.friend_links (
  token text primary key default replace(gen_random_uuid()::text, '-', ''),
  owner uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days'
);

create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friend_access where owner = a and friend = b);
$$;

create or replace function public.shows_details(owner_id uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friend_access where owner = owner_id and friend = viewer and level = 'close');
$$;

create or replace function public.befriend(a uuid, b uuid) returns void
language sql security definer set search_path = public as $$
  insert into friend_access (owner, friend) values (a, b), (b, a) on conflict do nothing;
  delete from friend_requests where (from_id = a and to_id = b) or (from_id = b and to_id = a);
$$;
revoke execute on function public.befriend(uuid, uuid) from public, anon, authenticated;

-- ---------- Ma semaine, telle que mes amis la voient ----------
create table public.blocks (
  id text not null,
  owner uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  start_min int not null check (start_min between 0 and 1440),
  end_min int not null check (end_min between 0 and 1440 and end_min > start_min),
  kind text not null check (kind in ('session', 'event', 'off')),
  title text,
  color text,
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);
create index blocks_owner_date on public.blocks (owner, date);

-- ---------- Séances partagées ----------
create table public.shared_sessions (
  id uuid primary key default gen_random_uuid(),
  organizer uuid references public.profiles (id) on delete set null,
  title text not null check (length(title) between 1 and 80),
  tag text,
  date date not null,
  start_min int not null check (start_min between 0 and 1440),
  end_min int not null check (end_min between 0 and 1440 and end_min > start_min),
  confirmed_once boolean not null default false,
  closed boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.session_members (
  session_id uuid not null references public.shared_sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'accepted', 'declined', 'left')),
  busy_at_invite boolean not null default false,
  primary key (session_id, user_id)
);
create index session_members_user on public.session_members (user_id);

create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.shared_sessions (id) on delete cascade,
  by_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  start_min int not null,
  end_min int not null check (end_min > start_min),
  reply_to uuid references public.proposals (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.proposal_votes (
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  vote text not null check (vote in ('yes', 'no')),
  primary key (proposal_id, user_id)
);

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid references public.shared_sessions (id) on delete set null,
  text text not null,
  at timestamptz not null default now()
);
create index notices_user on public.notices (user_id, at desc);

create or replace function public.is_member(sid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from session_members where session_id = sid and user_id = uid);
$$;

-- ---------- Règles d'accès ----------
alter table public.profiles enable row level security;
alter table public.friend_access enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friend_links enable row level security;
alter table public.blocks enable row level security;
alter table public.shared_sessions enable row level security;
alter table public.session_members enable row level security;
alter table public.proposals enable row level security;
alter table public.proposal_votes enable row level security;
alter table public.notices enable row level security;

-- Profils : le sien, ceux de ses amis, de ses demandes et des participants de ses séances.
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.are_friends(auth.uid(), id)
  or exists (select 1 from friend_requests r where (r.from_id = auth.uid() and r.to_id = profiles.id) or (r.to_id = auth.uid() and r.from_id = profiles.id))
  or exists (select 1 from session_members a join session_members b on a.session_id = b.session_id where a.user_id = auth.uid() and b.user_id = profiles.id)
);
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Amis : on voit les deux sens qui nous concernent ; on ne règle que ce qu'on montre soi-même.
create policy access_read on public.friend_access for select to authenticated using (owner = auth.uid() or friend = auth.uid());
create policy access_update on public.friend_access for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

create policy requests_read on public.friend_requests for select to authenticated using (from_id = auth.uid() or to_id = auth.uid());
create policy requests_delete on public.friend_requests for delete to authenticated using (from_id = auth.uid() or to_id = auth.uid());

create policy links_own on public.friend_links for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

-- Blocs : l'auteur écrit ; un ami proche lit le détail. Un ami simple passe par friend_busy().
create policy blocks_own on public.blocks for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy blocks_close_read on public.blocks for select to authenticated using (public.shows_details(owner, auth.uid()));

-- Séances : lisibles par leurs membres ; tout passe par les fonctions ci-dessous pour écrire.
create policy sessions_read on public.shared_sessions for select to authenticated using (public.is_member(id, auth.uid()));
create policy members_read on public.session_members for select to authenticated using (public.is_member(session_id, auth.uid()));
create policy proposals_read on public.proposals for select to authenticated using (public.is_member(session_id, auth.uid()));
create policy votes_read on public.proposal_votes for select to authenticated using (
  exists (select 1 from proposals p where p.id = proposal_id and public.is_member(p.session_id, auth.uid()))
);
create policy notices_own on public.notices for select to authenticated using (user_id = auth.uid());
create policy notices_delete on public.notices for delete to authenticated using (user_id = auth.uid());

-- ---------- Fonctions appelées par l'app ----------

-- Libre/occupé d'un ami, quel que soit ce qu'il me montre (rien d'autre que les heures).
create or replace function public.friend_busy(friend_id uuid, from_date date, to_date date)
returns table (id text, date date, start_min int, end_min int)
language sql stable security definer set search_path = public as $$
  select b.id, b.date, b.start_min, b.end_min from blocks b
  where b.owner = friend_id and b.date between from_date and to_date
    and public.are_friends(friend_id, auth.uid());
$$;

create or replace function public.add_by_code(code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  other uuid;
begin
  select id into other from profiles where friend_code = upper(trim(code));
  if other is null then raise exception 'Aucun compte avec ce code'; end if;
  if other = me then raise exception 'C''est ton propre code'; end if;
  if public.are_friends(me, other) then return 'friends'; end if;
  -- Une demande croisée vaut acceptation.
  if exists (select 1 from friend_requests where from_id = other and to_id = me) then
    perform public.befriend(me, other);
    return 'friends';
  end if;
  insert into friend_requests (from_id, to_id) values (me, other) on conflict do nothing;
  return 'sent';
end $$;

create or replace function public.answer_request(request_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r friend_requests;
begin
  select * into r from friend_requests where id = request_id and to_id = auth.uid();
  if r.id is null then raise exception 'Demande introuvable'; end if;
  if p_accept then perform public.befriend(r.from_id, r.to_id);
  else delete from friend_requests where id = request_id; end if;
end $$;

create or replace function public.accept_link(link_token text) returns text
language plpgsql security definer set search_path = public as $$
declare
  l friend_links;
  name text;
begin
  select * into l from friend_links where token = link_token and expires_at > now();
  if l.token is null then raise exception 'Lien inconnu ou expiré (un lien vaut 7 jours)'; end if;
  if l.owner = auth.uid() then raise exception 'C''est ton propre lien'; end if;
  perform public.befriend(l.owner, auth.uid());
  select first_name into name from profiles where id = l.owner;
  return name;
end $$;

create or replace function public.remove_friend(friend_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from friend_access where (owner = auth.uid() and friend = friend_id) or (owner = friend_id and friend = auth.uid());
$$;

create or replace function public.notify(uid uuid, sid uuid, msg text) returns void
language sql security definer set search_path = public as $$
  insert into notices (user_id, session_id, text) values (uid, sid, msg);
$$;
revoke execute on function public.notify(uuid, uuid, text) from public, anon, authenticated;

-- Règle les propositions où tout le monde a répondu, et note qu'une séance a réuni du monde.
create or replace function public.settle(sid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s shared_sessions;
  p proposals;
  voters int;
  answered int;
  yes int;
  by_name text;
begin
  select * into s from shared_sessions where id = sid;
  for p in select * from proposals where session_id = sid order by created_at loop
    select count(*) into voters from session_members where session_id = sid and status = 'accepted' and user_id <> p.by_id;
    select count(*), count(*) filter (where v.vote = 'yes') into answered, yes
      from proposal_votes v join session_members m on m.session_id = sid and m.user_id = v.user_id and m.status = 'accepted'
      where v.proposal_id = p.id;
    if answered >= voters then
      select first_name into by_name from profiles where id = p.by_id;
      if yes = answered then
        update shared_sessions set date = p.date, start_min = p.start_min, end_min = p.end_min where id = sid;
        perform public.notify(m.user_id, sid, format('« %s » déplacée : tout le monde est d''accord.', s.title))
          from session_members m where m.session_id = sid and m.status = 'accepted';
      else
        perform public.notify(m.user_id, sid, format('« %s » : la modification proposée par %s est refusée, l''horaire ne change pas.', s.title, by_name))
          from session_members m where m.session_id = sid and m.status = 'accepted';
      end if;
      delete from proposals where id = p.id;
    end if;
  end loop;
  update shared_sessions set
    confirmed_once = confirmed_once or (select count(*) >= 2 from session_members where session_id = sid and status = 'accepted'),
    updated_at = now()
  where id = sid;
end $$;
revoke execute on function public.settle(uuid) from public, anon, authenticated;

create or replace function public.invite(p_title text, p_tag text, p_date date, p_start int, p_end int, p_members uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  sid uuid;
  uid uuid;
begin
  foreach uid in array p_members loop
    if not public.are_friends(me, uid) then raise exception 'On n''invite que ses amis'; end if;
  end loop;
  insert into shared_sessions (organizer, title, tag, date, start_min, end_min)
    values (me, p_title, nullif(p_tag, ''), p_date, p_start, p_end) returning id into sid;
  insert into session_members (session_id, user_id, status) values (sid, me, 'accepted');
  insert into session_members (session_id, user_id, status, busy_at_invite)
    select sid, u, 'invited', exists (
      select 1 from blocks b where b.owner = u and b.date = p_date and b.start_min < p_end and p_start < b.end_min)
    from unnest(p_members) as u;
  return sid;
end $$;

create or replace function public.respond(sid uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  s shared_sessions;
  name text;
  was boolean;
begin
  select * into s from shared_sessions where id = sid;
  if not public.is_member(sid, me) then raise exception 'Invitation introuvable'; end if;
  was := s.confirmed_once;
  update session_members set status = case when p_accept then 'accepted' else 'declined' end where session_id = sid and user_id = me;
  select first_name into name from profiles where id = me;
  perform public.notify(m.user_id, sid, format(case when p_accept then '%s vient à « %s ».' else '%s ne vient pas à « %s ».' end, name, s.title))
    from session_members m where m.session_id = sid and m.status = 'accepted' and m.user_id <> me;
  perform public.settle(sid);
  select * into s from shared_sessions where id = sid;
  if not was and s.confirmed_once then
    perform public.notify(m.user_id, sid, format('« %s » a lieu : vous êtes au moins deux.', s.title))
      from session_members m where m.session_id = sid and m.status = 'accepted' and m.user_id <> me;
    -- Ceux qui ont refusé apprennent que la séance a lieu sans eux.
    perform public.notify(m.user_id, sid, format('« %s » a lieu sans toi.', s.title))
      from session_members m where m.session_id = sid and m.status = 'declined';
  elsif not p_accept and s.confirmed_once then
    perform public.notify(me, sid, format('« %s » a lieu sans toi.', s.title));
  end if;
end $$;

create or replace function public.leave(sid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  s shared_sessions;
  name text;
  remaining int;
begin
  select * into s from shared_sessions where id = sid;
  if not public.is_member(sid, me) then raise exception 'Séance introuvable'; end if;
  update session_members set status = 'left' where session_id = sid and user_id = me;
  delete from proposals where session_id = sid and by_id = me;
  select first_name into name from profiles where id = me;
  select count(*) into remaining from session_members where session_id = sid and status = 'accepted';
  perform public.notify(m.user_id, sid, format('%s s''est retiré de « %s » : vous restez %s.', name, s.title, remaining))
    from session_members m where m.session_id = sid and m.status = 'accepted';
  perform public.settle(sid);
end $$;

create or replace function public.close_session(sid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from session_members where session_id = sid and user_id = auth.uid() and status = 'accepted') then
    raise exception 'Séance introuvable';
  end if;
  if exists (select 1 from session_members where session_id = sid and user_id <> auth.uid() and status = 'accepted') then
    raise exception 'D''autres participants sont encore là';
  end if;
  update shared_sessions set closed = true, updated_at = now() where id = sid;
end $$;

create or replace function public.propose(sid uuid, p_date date, p_start int, p_end int, p_reply_to uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  pid uuid;
begin
  if not exists (select 1 from session_members where session_id = sid and user_id = me and status = 'accepted') then
    raise exception 'Seuls les participants peuvent modifier la séance';
  end if;
  delete from proposals where session_id = sid and by_id = me;
  if p_reply_to is not null then
    insert into proposal_votes (proposal_id, user_id, vote) values (p_reply_to, me, 'no')
      on conflict (proposal_id, user_id) do update set vote = 'no';
  end if;
  insert into proposals (session_id, by_id, date, start_min, end_min, reply_to)
    values (sid, me, p_date, p_start, p_end, p_reply_to) returning id into pid;
  perform public.settle(sid);
  return pid;
end $$;

create or replace function public.vote(pid uuid, p_yes boolean) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select session_id into sid from proposals where id = pid;
  if sid is null then return; end if;
  if not exists (select 1 from session_members where session_id = sid and user_id = auth.uid() and status = 'accepted') then
    raise exception 'Seuls les participants votent';
  end if;
  insert into proposal_votes (proposal_id, user_id, vote) values (pid, auth.uid(), case when p_yes then 'yes' else 'no' end)
    on conflict (proposal_id, user_id) do update set vote = excluded.vote;
  perform public.settle(sid);
end $$;

-- Supprime le compte et toutes ses données (les séances des autres continuent sans lui).
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  delete from auth.users where id = auth.uid();
end $$;

-- Aucune fonction n'est ouverte aux visiteurs non connectés ; les connectés n'ont que celles-ci.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.are_friends(uuid, uuid), public.shows_details(uuid, uuid), public.is_member(uuid, uuid) to authenticated;
grant execute on function public.friend_busy(uuid, date, date), public.add_by_code(text), public.answer_request(uuid, boolean),
  public.accept_link(text), public.remove_friend(uuid), public.invite(text, text, date, int, int, uuid[]),
  public.respond(uuid, boolean), public.leave(uuid), public.close_session(uuid),
  public.propose(uuid, date, int, int, uuid), public.vote(uuid, boolean), public.delete_account()
  to authenticated;

-- Temps réel : l'app est prévenue dès qu'une séance, une réponse ou une proposition change.
alter publication supabase_realtime add table public.shared_sessions, public.session_members, public.proposals,
  public.proposal_votes, public.notices, public.friend_access, public.friend_requests;
