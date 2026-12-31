// Le vrai serveur : Supabase. Les droits sont vérifiés par la base (voir supabase/migrations).
// L'adresse et la clé publique du projet viennent du fichier .env (EXPO_PUBLIC_SUPABASE_URL et
// EXPO_PUBLIC_SUPABASE_KEY) : cette clé est faite pour être dans l'app, les règles d'accès protègent les données.
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { addDays, today } from '../model/time';
import { Backend, NewBlockProposal, NewSession, Offline, Snapshot } from './backend';
import { Access, FriendBlock, FriendLink, Profile, SharedSession } from './types';

type Row = Record<string, any>;

/** Une panne de réseau devient `Offline` : l'action reste dans la file. Le reste est une vraie erreur. */
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) {
    const m = r.error.message || '';
    if (/fetch|network|timeout|Failed to|ECONN|offline/i.test(m)) throw new Offline();
    throw new Error(m.replace(/^.*?: /, ''));
  }
  return r.data;
}

const day = (d: string) => d.slice(0, 10);

export class SupabaseBackend implements Backend {
  readonly kind = 'supabase' as const;
  private sb: SupabaseClient;

  constructor(url: string, key: string) {
    this.sb = createClient(url, key, {
      auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    });
  }

  private async uid(): Promise<string> {
    const { data } = await this.sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new Error('Connecte-toi d’abord');
    return id;
  }
  private rpc<T = unknown>(fn: string, args: Row = {}) {
    return this.sb.rpc(fn, args).then((r) => check<T>(r as any));
  }

  async me(): Promise<Profile | null> {
    try {
      const { data } = await this.sb.auth.getSession();
      const u = data.session?.user;
      if (!u) return null;
      const p = check(await this.sb.from('profiles').select('id, first_name, friend_code').eq('id', u.id).maybeSingle()) as Row | null;
      return p ? { id: p.id, firstName: p.first_name, friendCode: p.friend_code, email: u.email ?? undefined } : null;
    } catch (e) {
      if (e instanceof Offline) throw e;
      return null;
    }
  }
  async sendCode(email: string, firstName: string) {
    check(await this.sb.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, data: { first_name: firstName.trim() } } }));
  }
  async verifyCode(email: string, code: string): Promise<Profile> {
    check(await this.sb.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' }));
    const me = await this.me();
    if (!me) throw new Error('Compte introuvable après connexion');
    return me;
  }
  async signOut() {
    await this.sb.auth.signOut();
  }
  async deleteAccount() {
    await this.rpc('delete_account');
    await this.sb.auth.signOut();
  }
  async setFirstName(name: string) {
    const me = await this.uid();
    check(await this.sb.from('profiles').update({ first_name: name.trim() }).eq('id', me));
  }

  async snapshot(): Promise<Snapshot> {
    const me = await this.uid();
    const [access, requests, sessions, notices, bprops] = await Promise.all([
      this.sb.from('friend_access').select('owner, friend, level, since').then(check),
      this.sb.from('friend_requests').select('id, from_id, to_id, created_at').then(check),
      this.sb
        .from('shared_sessions')
        .select(
          'id, organizer, title, tag, date, start_min, end_min, confirmed_once, closed, updated_at, session_members(user_id, status, busy_at_invite, profiles(first_name)), proposals(id, by_id, date, start_min, end_min, reply_to, created_at, profiles(first_name), proposal_votes(user_id, vote))',
        )
        .eq('closed', false)
        .then(check),
      this.sb.from('notices').select('id, text, at, session_id').order('at', { ascending: false }).limit(50).then(check),
      // Table ajoutée par la migration 0003 : si elle n'est pas encore installée, le reste marche quand même.
      this.sb
        .from('block_proposals')
        .select('id, owner, by_id, target_block, date, start_min, end_min, title, created_at')
        .then(check)
        .then(
          (r) => r,
          (e) => {
            if (e instanceof Offline) throw e;
            return [];
          },
        ),
    ]);
    const ids = new Set<string>();
    for (const a of access as Row[]) ids.add(a.owner === me ? a.friend : a.owner);
    for (const r of requests as Row[]) ids.add(r.from_id === me ? r.to_id : r.from_id);
    const names: Record<string, string> = {};
    if (ids.size) {
      const ps = check(await this.sb.from('profiles').select('id, first_name').in('id', [...ids])) as Row[];
      for (const p of ps) names[p.id] = p.first_name;
    }
    const mine = new Map((access as Row[]).filter((a) => a.owner === me).map((a) => [a.friend, a]));
    const theirs = new Map((access as Row[]).filter((a) => a.friend === me).map((a) => [a.owner, a]));
    const friends = [...mine.keys()]
      .filter((id) => theirs.has(id))
      .map((id) => ({
        id,
        firstName: names[id] ?? '?',
        iGive: mine.get(id)!.level as Access,
        theyGive: theirs.get(id)!.level as Access,
        since: mine.get(id)!.since,
      }));
    return {
      friends,
      requests: (requests as Row[]).map((r) => ({
        id: r.id,
        fromId: r.from_id,
        toId: r.to_id,
        fromName: names[r.from_id] ?? (r.from_id === me ? 'Moi' : '?'),
        toName: names[r.to_id] ?? (r.to_id === me ? 'Moi' : '?'),
        createdAt: r.created_at,
      })),
      sessions: (sessions as Row[]).map(
        (s): SharedSession => ({
          id: s.id,
          organizerId: s.organizer,
          title: s.title,
          tag: s.tag,
          date: day(s.date),
          start: s.start_min,
          end: s.end_min,
          confirmedOnce: s.confirmed_once,
          closed: s.closed,
          updatedAt: s.updated_at,
          members: (s.session_members ?? []).map((m: Row) => ({
            userId: m.user_id,
            firstName: m.profiles?.first_name ?? '?',
            status: m.status,
            busyAtInvite: m.busy_at_invite,
          })),
          proposals: (s.proposals ?? []).map((p: Row) => ({
            id: p.id,
            byId: p.by_id,
            byName: p.profiles?.first_name ?? '?',
            date: day(p.date),
            start: p.start_min,
            end: p.end_min,
            replyTo: p.reply_to,
            createdAt: p.created_at,
            votes: Object.fromEntries((p.proposal_votes ?? []).map((v: Row) => [v.user_id, v.vote])),
          })),
        }),
      ),
      notices: (notices as Row[]).map((n) => ({ id: n.id, text: n.text, at: n.at, sessionId: n.session_id })),
      blockProposals: (bprops as Row[]).map((p) => ({
        id: p.id,
        ownerId: p.owner,
        byId: p.by_id,
        byName: names[p.by_id] ?? '?',
        targetBlock: p.target_block,
        date: day(p.date),
        start: p.start_min,
        end: p.end_min,
        title: p.title,
        createdAt: p.created_at,
      })),
    };
  }
  async dismissNotice(id: string) {
    check(await this.sb.from('notices').delete().eq('id', id));
  }

  async addByCode(code: string) {
    return (await this.rpc<string>('add_by_code', { code })) as 'sent' | 'friends';
  }
  async answerRequest(id: string, accept: boolean) {
    await this.rpc('answer_request', { request_id: id, p_accept: accept });
  }
  async createLink(): Promise<FriendLink> {
    const me = await this.uid();
    const r = check(await this.sb.from('friend_links').insert({ owner: me }).select('token, expires_at').single()) as Row;
    return { token: r.token, url: `https://feedmi.app/ami/${r.token}`, expiresAt: r.expires_at };
  }
  async acceptLink(token: string) {
    return this.rpc<string>('accept_link', { link_token: token.trim().split('/').pop() ?? '' });
  }
  async removeFriend(id: string) {
    await this.rpc('remove_friend', { friend_id: id });
  }
  async setAccess(friendId: string, level: Access) {
    const me = await this.uid();
    check(await this.sb.from('friend_access').update({ level }).eq('owner', me).eq('friend', friendId));
  }
  async friendWeek(friendId: string, from: string, to: string): Promise<FriendBlock[]> {
    // Un ami proche me montre le détail (lecture directe, permise par la base) ; sinon libre/occupé.
    const detail = check(
      await this.sb.from('blocks').select('id, date, start_min, end_min, kind, title, color').eq('owner', friendId).gte('date', from).lte('date', to),
    ) as Row[];
    if (detail.length) return detail.map((b) => ({ id: b.id, date: day(b.date), start: b.start_min, end: b.end_min, kind: b.kind, title: b.title ?? undefined, color: b.color ?? undefined }));
    const busy = (await this.rpc<Row[]>('friend_busy', { friend_id: friendId, from_date: from, to_date: to })) ?? [];
    return busy.map((b) => ({ id: b.id, date: day(b.date), start: b.start_min, end: b.end_min }));
  }
  async publishBlocks(blocks: FriendBlock[]) {
    const me = await this.uid();
    const from = addDays(today(), -7);
    const to = addDays(today(), 28);
    check(await this.sb.from('blocks').delete().eq('owner', me).gte('date', from).lte('date', to));
    const rows = blocks
      .filter((b) => b.date >= from && b.date <= to)
      .map((b) => ({ id: b.id, owner: me, date: b.date, start_min: b.start, end_min: b.end, kind: b.kind ?? 'session', title: b.title ?? null, color: b.color ?? null }));
    if (rows.length) check(await this.sb.from('blocks').insert(rows));
  }

  async invite(n: NewSession) {
    return this.rpc<string>('invite', { p_title: n.title, p_tag: n.tag ?? '', p_date: n.date, p_start: n.start, p_end: n.end, p_members: n.memberIds });
  }
  async respond(sid: string, accept: boolean) {
    await this.rpc('respond', { sid, p_accept: accept });
  }
  async leave(sid: string) {
    await this.rpc('leave', { sid });
  }
  async closeSession(sid: string) {
    await this.rpc('close_session', { sid });
  }
  async propose(sid: string, date: string, start: number, end: number, replyTo?: string | null) {
    await this.rpc('propose', { sid, p_date: date, p_start: start, p_end: end, p_reply_to: replyTo ?? null });
  }
  async vote(_sid: string, pid: string, yes: boolean) {
    await this.rpc('vote', { pid, p_yes: yes });
  }

  async proposeBlock(n: NewBlockProposal) {
    return this.rpc<string>('propose_block', { p_owner: n.ownerId, p_target: n.targetBlock ?? '', p_date: n.date, p_start: n.start, p_end: n.end, p_title: n.title ?? '' });
  }
  async answerBlockProposal(id: string, accept: boolean) {
    await this.rpc('answer_block_proposal', { pid: id, p_accept: accept });
  }
  async withdrawBlockProposal(id: string) {
    check(await this.sb.from('block_proposals').delete().eq('id', id));
  }

  subscribe(onChange: () => void) {
    let t: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (t) clearTimeout(t);
      t = setTimeout(onChange, 400);
    };
    const ch = this.sb.channel('feedmi');
    for (const table of ['shared_sessions', 'session_members', 'proposals', 'proposal_votes', 'notices', 'friend_access', 'friend_requests', 'block_proposals'])
      ch.on('postgres_changes' as any, { event: '*', schema: 'public', table }, bump);
    ch.subscribe();
    return () => {
      if (t) clearTimeout(t);
      this.sb.removeChannel(ch);
    };
  }
}
