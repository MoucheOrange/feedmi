-- Un ami proche peut proposer un bloc, ou un changement d'un de mes blocs. La proposition s'affiche
-- chez moi avec un « ? » jusqu'à ce que je l'accepte ou la refuse. Ma semaine reste sur mon téléphone :
-- c'est l'app qui ajoute le bloc quand j'accepte ; le serveur garde la proposition et prévient.

create table public.block_proposals (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  by_id uuid not null references public.profiles (id) on delete cascade,
  -- Bloc existant à changer ; vide pour un nouveau bloc.
  target_block text,
  date date not null,
  start_min int not null check (start_min between 0 and 1440),
  end_min int not null check (end_min between 0 and 1440 and end_min > start_min),
  title text check (length(title) <= 80),
  created_at timestamptz not null default now(),
  check (owner <> by_id)
);
create index block_proposals_owner on public.block_proposals (owner);

alter table public.block_proposals enable row level security;
create policy block_proposals_read on public.block_proposals for select to authenticated
  using (owner = auth.uid() or by_id = auth.uid());
-- Celui qui propose peut retirer sa proposition ; le propriétaire répond par answer_block_proposal().
create policy block_proposals_delete on public.block_proposals for delete to authenticated using (by_id = auth.uid());

-- Proposer : seulement à quelqu'un qui me montre toute sa semaine (je suis son ami proche).
create or replace function public.propose_block(p_owner uuid, p_target text, p_date date, p_start int, p_end int, p_title text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  pid uuid;
  name text;
begin
  if not exists (select 1 from friend_access where owner = p_owner and friend = me and level = 'close') then
    raise exception 'Seul un ami proche peut proposer un créneau';
  end if;
  insert into block_proposals (owner, by_id, target_block, date, start_min, end_min, title)
    values (p_owner, me, nullif(p_target, ''), p_date, p_start, p_end, nullif(trim(p_title), '')) returning id into pid;
  select first_name into name from profiles where id = me;
  perform public.notify(p_owner, null, format(case when p_target is null or p_target = '' then '%s te propose un créneau : « %s ».' else '%s propose de déplacer « %s ».' end, name, coalesce(nullif(trim(p_title), ''), 'Séance')));
  return pid;
end $$;

create or replace function public.answer_block_proposal(pid uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  p block_proposals;
  name text;
begin
  select * into p from block_proposals where id = pid and owner = auth.uid();
  if p.id is null then raise exception 'Proposition introuvable'; end if;
  select first_name into name from profiles where id = p.owner;
  perform public.notify(p.by_id, null, format(case when p_accept then '%s a accepté ta proposition « %s ».' else '%s a refusé ta proposition « %s ».' end, name, coalesce(p.title, 'Séance')));
  delete from block_proposals where id = pid;
end $$;

revoke execute on function public.propose_block(uuid, text, date, int, int, text), public.answer_block_proposal(uuid, boolean) from public, anon;
grant execute on function public.propose_block(uuid, text, date, int, int, text), public.answer_block_proposal(uuid, boolean) to authenticated;

alter publication supabase_realtime add table public.block_proposals;
