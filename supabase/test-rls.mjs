// Teste la migration FeedMi sur un vrai Postgres (PGlite), avec un faux schéma auth comme celui de Supabase.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
const ok = (c, m) => {
  console.log(c ? 'ok  ' : 'ÉCHEC', m);
  if (!c) process.exitCode = 1;
};

await db.exec(`
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create role anon; create role authenticated;
create publication supabase_realtime;
grant usage on schema public to authenticated, anon;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated, anon;
`);
try {
  await db.exec(readFileSync(new URL('./migrations/0001_multi.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('./migrations/0002_durcissement.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('./migrations/0003_propositions_amis.sql', import.meta.url), 'utf8'));
} catch (e) {
  console.log('MIGRATION:', e.message, e.where ?? '', e.position ?? '');
  process.exit(1);
}
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated;`);

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const Cc = '00000000-0000-0000-0000-00000000000c';
const D = '00000000-0000-0000-0000-00000000000d';
for (const [id, name] of [[A, 'Mouche'], [B, 'Ludivine'], [Cc, 'Karim'], [D, 'Élodie']])
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, jsonb_build_object('first_name', $3::text))`, [id, `${name}@test.fr`, name]);

const codes = Object.fromEntries((await db.query('select id, friend_code from public.profiles')).rows.map((r) => [r.id, r.friend_code]));
ok(/^MOU-\d{4}$/.test(codes[A]) && /^ELO-\d{4}$/.test(codes[D]), `codes d'ami : ${codes[A]}, ${codes[D]}`);

/** Exécute en tant qu'utilisateur connecté, avec les règles d'accès actives. */
async function as(uid, sql, params = []) {
  await db.exec(`reset role; select set_config('test.uid', '${uid}', false); set role authenticated;`);
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec('reset role');
  }
}
async function fails(uid, sql, params = []) {
  try {
    await as(uid, sql, params);
    return null;
  } catch (e) {
    return e.message;
  }
}

// Amis par code, puis acceptation
ok((await as(A, 'select public.add_by_code($1) r', [codes[B]]))[0].r === 'sent', 'A envoie une demande à B par code');
ok((await as(B, 'select id from public.friend_requests')).length === 1, 'B voit la demande');
const rid = (await as(B, 'select id from public.friend_requests'))[0].id;
await as(B, 'select public.answer_request($1, true)', [rid]);
ok((await as(A, 'select * from public.friend_access')).length === 2, 'A et B sont amis (deux sens)');
ok(((await fails(A, 'select public.add_by_code($1)', ['ZZZ-0000'])) ?? '').includes('Aucun compte'), 'code inconnu refusé');

// Lien d'invitation : C devient ami de A
await as(A, 'insert into public.friend_links (owner) values (auth.uid())');
const token = (await as(A, 'select token from public.friend_links'))[0].token;
ok((await as(Cc, 'select public.accept_link($1) n', [token]))[0].n === 'Mouche', 'C accepte le lien de A');
ok((await fails(D, 'select token from public.friend_links')) === null && (await as(D, 'select token from public.friend_links')).length === 0, 'D ne voit pas les liens de A');

// Visibilité : A montre tout à B (ami proche), seulement libre/occupé à C
await as(A, `update public.friend_access set level = 'close' where friend = $1`, [B]);
await as(A, `insert into public.blocks (id, owner, date, start_min, end_min, kind, title) values ('b1', auth.uid(), '2027-01-09', 600, 720, 'session', 'Sport')`);
ok((await as(B, `select title from public.blocks where owner = $1`, [A]))[0]?.title === 'Sport', 'ami proche : B lit le détail de A');
ok((await as(Cc, `select title from public.blocks where owner = $1`, [A])).length === 0, 'ami simple : C ne lit pas le détail');
const busy = await as(Cc, `select * from public.friend_busy($1, '2027-01-01', '2027-01-31')`, [A]);
ok(busy.length === 1 && busy[0].start_min === 600 && !('title' in busy[0]), 'ami simple : C voit seulement occupé 10h–12h');
ok((await as(D, `select * from public.friend_busy($1, '2027-01-01', '2027-01-31')`, [A])).length === 0, 'non-ami : D ne voit rien');
ok((await fails(B, `update public.friend_access set level = 'close' where owner = $1`, [A])) === null && (await as(B, `select level from public.friend_access where owner = $1 and friend = $2`, [A, Cc]))[0] === undefined, 'B ne peut pas régler ce que A montre');

// Séance partagée : A invite B et C ; C est occupé sur ce créneau
await as(Cc, `insert into public.blocks (id, owner, date, start_min, end_min, kind) values ('c1', auth.uid(), '2027-01-09', 1140, 1260, 'off')`);
const sid = (await as(A, `select public.invite('Cinéma', 'Culture', '2027-01-09', 1200, 1320, array[$1, $2]::uuid[]) s`, [B, Cc]))[0].s;
const mem = await as(A, 'select user_id, status, busy_at_invite from public.session_members where session_id = $1', [sid]);
ok(mem.length === 3 && mem.find((m) => m.user_id === Cc).busy_at_invite && !mem.find((m) => m.user_id === B).busy_at_invite, 'C est signalé occupé dès l’invitation');
ok((await fails(D, `select public.invite('X', null, '2027-01-09', 600, 660, array[$1]::uuid[])`, [A])) !== null, 'on n’invite que ses amis');
ok((await as(D, 'select * from public.shared_sessions')).length === 0, 'D ne voit pas la séance');
ok((await as(A, 'select confirmed_once from public.shared_sessions where id = $1', [sid]))[0].confirmed_once === false, 'pas encore une séance : une seule acceptation');
await as(B, 'select public.respond($1, true)', [sid]);
ok((await as(A, 'select confirmed_once from public.shared_sessions where id = $1', [sid]))[0].confirmed_once === true, 'deux acceptations : la séance a lieu');
ok((await as(A, 'select text from public.notices')).some((n) => n.text.includes('Ludivine vient')), 'A est prévenu que B vient');
await as(Cc, 'select public.respond($1, false)', [sid]);
ok((await as(Cc, 'select text from public.notices')).some((n) => n.text.includes('a lieu sans toi')), 'C apprend que la séance a lieu sans lui');

// Proposition de B : A répond oui, la séance bouge
const pid = (await as(B, `select public.propose($1, '2027-01-09', 1260, 1380, null) p`, [sid]))[0].p;
ok((await as(A, 'select id from public.proposals where session_id = $1', [sid])).length === 1, 'A voit la proposition (le « ? »)');
ok((await fails(Cc, `select public.propose($1, '2027-01-10', 600, 700, null)`, [sid])) !== null, 'C, qui a refusé, ne peut pas proposer');
await as(A, 'select public.vote($1, true)', [pid]);
const moved = (await as(A, 'select start_min from public.shared_sessions where id = $1', [sid]))[0];
ok(moved.start_min === 1260, 'tout le monde d’accord : la séance passe à 21h');
ok((await as(A, 'select id from public.proposals where session_id = $1', [sid])).length === 0, 'la proposition est réglée');

// Contre-proposition refusée
const p2 = (await as(A, `select public.propose($1, '2027-01-10', 900, 1020, null) p`, [sid]))[0].p;
await as(B, `select public.propose($1, '2027-01-10', 960, 1080, $2)`, [sid, p2]);
const after = (await as(A, 'select start_min, date::text d from public.shared_sessions where id = $1', [sid]))[0];
ok(after.start_min === 1260 && after.d === '2027-01-09', 'contre-proposition : celle de A est refusée, l’horaire ne change pas');
const p3 = (await as(A, 'select id, by_id from public.proposals where session_id = $1', [sid]))[0];
ok(p3?.by_id === B, 'la contre-proposition de B attend la réponse de A');

// A se retire : B reste seul, puis garde le créneau pour lui
await as(A, 'select public.leave($1)', [sid]);
ok((await as(B, 'select text from public.notices')).some((n) => n.text.includes('vous restez 1')), 'B apprend qu’il reste seul');
ok((await fails(A, 'select public.close_session($1)', [sid])) !== null, 'A, retiré, ne peut pas fermer la séance');
await as(B, 'select public.close_session($1)', [sid]);
ok((await as(B, 'select closed from public.shared_sessions where id = $1', [sid]))[0].closed === true, 'B ferme la séance');

// Propositions d'un ami proche dans ma semaine : B est ami proche de A (A lui montre tout)
const bp = (await as(B, `select public.propose_block($1, null, '2027-01-09', 600, 660, 'Footing') p`, [A]))[0].p;
ok(!!bp, 'B (ami proche de A) propose un créneau à A');
ok((await as(A, 'select title from public.block_proposals'))[0]?.title === 'Footing', 'A voit la proposition (« ? »)');
ok((await as(A, 'select text from public.notices')).some((n) => n.text.includes('te propose un créneau')), 'A est prévenu');
ok((await fails(Cc, `select public.propose_block($1, null, '2027-01-09', 600, 660, 'X')`, [A])) !== null, 'C (ami simple) ne peut pas proposer');
ok((await as(D, 'select * from public.block_proposals')).length === 0, 'D ne voit pas les propositions');
ok((await fails(B, 'select public.answer_block_proposal($1, true)', [bp])) !== null, 'B ne peut pas répondre à sa propre proposition');
await as(A, 'select public.answer_block_proposal($1, true)', [bp]);
ok((await as(B, 'select text from public.notices')).some((n) => n.text.includes('a accepté ta proposition')), 'B apprend que A a accepté');
ok((await as(A, 'select * from public.block_proposals')).length === 0, 'la proposition est réglée');

// Les fonctions de contrôle ne disent rien sur les autres
ok((await as(D, 'select public.are_friends($1, $2) r', [A, B]))[0].r === false, 'D ne peut pas savoir si A et B sont amis');
ok((await as(D, 'select public.is_member($1, $2) r', [sid, B]))[0].r === false, 'D ne peut pas savoir qui participe à une séance');
ok((await fails(A, 'select public.make_friend_code($1)', ['x'])) !== null, 'fonction interne fermée à l’app');

// Retirer un ami, supprimer son compte
await as(A, 'select public.remove_friend($1)', [Cc]);
ok((await as(Cc, `select * from public.friend_busy($1, '2027-01-01', '2027-01-31')`, [A])).length === 0, 'après retrait, C ne voit plus rien de A');
await as(A, 'select public.delete_account()');
ok((await db.query('select count(*)::int n from public.profiles where id = $1', [A])).rows[0].n === 0, 'compte de A supprimé avec ses données');
ok((await db.query('select count(*)::int n from public.blocks where owner = $1', [A])).rows[0].n === 0, 'blocs de A supprimés');
console.log(process.exitCode ? 'Des tests échouent' : 'Tous les tests passent');
