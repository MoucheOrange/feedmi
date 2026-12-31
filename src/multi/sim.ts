// Serveur simulé : tout se passe sur le téléphone, avec trois amis fictifs qui répondent seuls.
// Il suit les mêmes règles que le vrai serveur, pour essayer le multi sans compte Supabase.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { addDays, mondayOf, today } from '../model/time';
import { Backend, NewBlockProposal, NewSession, Snapshot } from './backend';
import { Access, BlockProposal, FriendBlock, FriendLink, Notice, Profile, SharedSession, proposalAdopted, proposalSettled } from './types';

type User = { id: string; firstName: string; friendCode: string; email?: string };
type World = {
  v: 1;
  users: Record<string, User>;
  meId: string | null;
  friendships: { a: string; b: string; since: string }[];
  /** `${propriétaire}>${ami}` → ce que le propriétaire montre à cet ami. */
  access: Record<string, Access>;
  requests: { id: string; fromId: string; toId: string; createdAt: string }[];
  links: { token: string; owner: string; expiresAt: string }[];
  sessions: SharedSession[];
  blocks: Record<string, (FriendBlock & { kind: 'session' | 'event' | 'off'; title: string })[]>;
  notices: Record<string, Notice[]>;
  /** Propositions d'amis proches (ajouté après coup : absent d'un monde déjà enregistré). */
  bprops?: BlockProposal[];
};

const KEY = 'feedmi-sim-v1';
const id = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();

/** Les amis fictifs et leur façon de répondre. */
const BOTS: Record<string, { name: string; code: string; invite: 'yes' | 'no'; vote: 'yes' | 'no'; delay: number }> = {
  ludivine: { name: 'Ludivine', code: 'LUD-1203', invite: 'yes', vote: 'yes', delay: 2500 },
  karim: { name: 'Karim', code: 'KAR-5531', invite: 'no', vote: 'no', delay: 4000 },
  ines: { name: 'Inès', code: 'INE-2042', invite: 'yes', vote: 'yes', delay: 3000 },
};

function botWeek(userId: string): World['blocks'][string] {
  const mon = mondayOf(today());
  const out: World['blocks'][string] = [];
  for (let w = 0; w < 2; w++) {
    for (let d = 0; d < 5; d++) {
      const date = addDays(mon, w * 7 + d);
      if (userId === 'ludivine') {
        out.push({ id: id(), date, start: 540, end: 1020, kind: 'off', title: 'Travail' });
        if (d === 1 || d === 3) out.push({ id: id(), date, start: 1080, end: 1170, kind: 'session', title: 'Sport', color: 'blue' });
      }
      if (userId === 'karim') out.push({ id: id(), date, start: 480, end: 1080, kind: 'off', title: 'Travail' });
      if (userId === 'ines') {
        out.push({ id: id(), date, start: 600, end: 1140, kind: 'off', title: 'Travail' });
        out.push({ id: id(), date, start: 1170, end: 1260, kind: 'session', title: 'Piano', color: 'violet' });
      }
    }
    const sat = addDays(mon, w * 7 + 5);
    if (userId === 'ludivine') out.push({ id: id(), date: sat, start: 600, end: 720, kind: 'session', title: 'Marché', color: 'green' });
  }
  return out;
}

function freshWorld(): World {
  const users: World['users'] = {};
  for (const [k, b] of Object.entries(BOTS)) users[k] = { id: k, firstName: b.name, friendCode: b.code };
  return {
    v: 1,
    users,
    meId: null,
    friendships: [],
    access: {},
    requests: [],
    links: [],
    sessions: [],
    blocks: { ludivine: botWeek('ludivine'), karim: botWeek('karim'), ines: botWeek('ines') },
    notices: {},
    bprops: [],
  };
}

const overlaps = (a: { date: string; start: number; end: number }, b: { date: string; start: number; end: number }) =>
  a.date === b.date && a.start < b.end && b.start < a.end;

export class SimBackend implements Backend {
  readonly kind = 'sim' as const;
  private w: World | null = null;
  private listeners = new Set<() => void>();

  private async world(): Promise<World> {
    if (this.w) return this.w;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      this.w = raw ? (JSON.parse(raw) as World) : freshWorld();
    } catch {
      this.w = freshWorld();
    }
    return this.w;
  }
  private async save(notify = true) {
    if (this.w) await AsyncStorage.setItem(KEY, JSON.stringify(this.w)).catch(() => {});
    if (notify) this.listeners.forEach((f) => f());
  }
  private async meId() {
    const w = await this.world();
    if (!w.meId) throw new Error('Connecte-toi d’abord');
    return w.meId;
  }
  private notify(w: World, userId: string, text: string, sessionId?: string) {
    (w.notices[userId] ??= []).unshift({ id: id(), text, at: now(), sessionId: sessionId ?? null });
  }
  private friends(w: World, a: string, b: string) {
    return w.friendships.some((f) => (f.a === a && f.b === b) || (f.a === b && f.b === a));
  }
  private befriend(w: World, a: string, b: string, level: Access = 'simple') {
    if (this.friends(w, a, b)) return;
    w.friendships.push({ a, b, since: now() });
    w.access[`${a}>${b}`] ??= level;
    w.access[`${b}>${a}`] ??= level;
  }
  /** Les amis fictifs répondent après un petit délai, comme de vraies personnes. */
  private later(ms: number, f: (w: World) => void) {
    setTimeout(async () => {
      const w = await this.world();
      f(w);
      await this.save();
    }, ms);
  }
  private settle(w: World, s: SharedSession) {
    for (const p of [...s.proposals]) {
      if (!proposalSettled(s, p)) continue;
      const ok = proposalAdopted(s, p);
      if (ok) {
        s.date = p.date;
        s.start = p.start;
        s.end = p.end;
      }
      s.proposals = s.proposals.filter((x) => x.id !== p.id);
      const others = s.members.filter((m) => m.status === 'accepted');
      for (const m of others)
        this.notify(w, m.userId, ok ? `« ${s.title} » déplacée : tout le monde est d’accord.` : `« ${s.title} » : la modification proposée par ${p.byName} est refusée, l’horaire ne change pas.`, s.id);
    }
    if (s.members.filter((m) => m.status === 'accepted').length >= 2) s.confirmedOnce = true;
    s.updatedAt = now();
  }

  async me(): Promise<Profile | null> {
    const w = await this.world();
    const u = w.meId ? w.users[w.meId] : null;
    return u ? { id: u.id, firstName: u.firstName, friendCode: u.friendCode, email: u.email } : null;
  }
  private pendingName: Record<string, string> = {};
  async sendCode(email: string, firstName: string) {
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Adresse e-mail invalide');
    this.pendingName[email] = firstName;
  }
  async verifyCode(email: string, code: string): Promise<Profile> {
    if (!/^\d{6}$/.test(code)) throw new Error('Le code fait 6 chiffres');
    const firstName = this.pendingName[email] ?? '';
    const w = await this.world();
    let u = Object.values(w.users).find((x) => x.email === email);
    if (!u) {
      const name = firstName.trim() || 'Moi';
      u = { id: 'me-' + id(), firstName: name, email, friendCode: `${name.slice(0, 3).toUpperCase().normalize('NFD').replace(/[^A-Z]/g, 'X')}-${Math.floor(1000 + Math.random() * 9000)}` };
      w.users[u.id] = u;
      w.meId = u.id;
      // Pour essayer tout de suite : Ludivine est une amie proche, Karim un ami simple,
      // et Ludivine t'invite déjà au cinéma samedi soir. Inès s'ajoute avec son code INE-2042.
      this.befriend(w, u.id, 'ludivine', 'close');
      this.befriend(w, u.id, 'karim', 'simple');
      const sat = addDays(mondayOf(today()), today() >= addDays(mondayOf(today()), 5) ? 12 : 5);
      w.sessions.push({
        id: id(),
        organizerId: 'ludivine',
        title: 'Cinéma',
        tag: 'Culture',
        date: sat,
        start: 1200,
        end: 1320,
        members: [
          { userId: 'ludivine', firstName: 'Ludivine', status: 'accepted' },
          { userId: u.id, firstName: u.firstName, status: 'invited' },
          { userId: 'karim', firstName: 'Karim', status: 'invited' },
        ],
        proposals: [],
        updatedAt: now(),
      });
      // Et, en amie proche, elle propose un footing dimanche matin dans ta semaine (« ? » à valider).
      (w.bprops ??= []).push({ id: id(), ownerId: u.id, byId: 'ludivine', byName: 'Ludivine', targetBlock: null, date: addDays(sat, 1), start: 600, end: 660, title: 'Footing', createdAt: now() });
      this.notify(w, u.id, 'Ludivine te propose un créneau : « Footing ».');
    }
    w.meId = u.id;
    await this.save();
    // Karim répond à l'invitation de Ludivine un peu plus tard : il ne vient pas.
    this.later(6000, (ww) => {
      for (const s of ww.sessions) {
        const k = s.members.find((m) => m.userId === 'karim' && m.status === 'invited');
        if (k && s.organizerId === 'ludivine') {
          k.status = 'declined';
          this.settle(ww, s);
          if (s.members.some((m) => m.userId === u!.id && m.status === 'accepted')) this.notify(ww, u!.id, `Karim ne vient pas à « ${s.title} ».`, s.id);
        }
      }
    });
    return { id: u.id, firstName: u.firstName, friendCode: u.friendCode, email: u.email };
  }
  async signOut() {
    const w = await this.world();
    w.meId = null;
    await this.save();
  }
  async deleteAccount() {
    // Tout disparaît : le monde simulé repart de zéro.
    this.w = freshWorld();
    await this.save();
  }
  async setFirstName(name: string) {
    const w = await this.world();
    const me = await this.meId();
    w.users[me].firstName = name.trim() || w.users[me].firstName;
    for (const s of w.sessions) for (const m of s.members) if (m.userId === me) m.firstName = w.users[me].firstName;
    await this.save();
  }

  async snapshot(): Promise<Snapshot> {
    const w = await this.world();
    const me = w.meId;
    if (!me) return { friends: [], requests: [], sessions: [], notices: [], blockProposals: [] };
    const friends = w.friendships
      .filter((f) => f.a === me || f.b === me)
      .map((f) => {
        const other = f.a === me ? f.b : f.a;
        return {
          id: other,
          firstName: w.users[other]?.firstName ?? '?',
          iGive: w.access[`${me}>${other}`] ?? 'simple',
          theyGive: w.access[`${other}>${me}`] ?? 'simple',
          since: f.since,
        };
      });
    const requests = w.requests
      .filter((r) => r.toId === me || r.fromId === me)
      .map((r) => ({ ...r, fromName: w.users[r.fromId]?.firstName ?? '?', toName: w.users[r.toId]?.firstName ?? '?' }));
    const sessions = w.sessions.filter((s) => s.members.some((m) => m.userId === me) && !s.closed);
    const blockProposals = (w.bprops ?? []).filter((p) => p.ownerId === me || p.byId === me).map((p) => ({ ...p }));
    return { friends, requests, sessions: JSON.parse(JSON.stringify(sessions)), notices: [...(w.notices[me] ?? [])], blockProposals };
  }
  async dismissNotice(nid: string) {
    const w = await this.world();
    const me = await this.meId();
    w.notices[me] = (w.notices[me] ?? []).filter((n) => n.id !== nid);
    await this.save(false);
  }

  async addByCode(code: string) {
    const w = await this.world();
    const me = await this.meId();
    const c = code.trim().toUpperCase();
    const u = Object.values(w.users).find((x) => x.friendCode === c);
    if (!u) throw new Error('Aucun compte avec ce code');
    if (u.id === me) throw new Error('C’est ton propre code');
    if (this.friends(w, me, u.id)) return 'friends' as const;
    const rid = id();
    w.requests.push({ id: rid, fromId: me, toId: u.id, createdAt: now() });
    await this.save();
    if (BOTS[u.id])
      this.later(BOTS[u.id].delay, (ww) => {
        ww.requests = ww.requests.filter((r) => r.id !== rid);
        this.befriend(ww, me, u.id);
        this.notify(ww, me, `${u.firstName} a accepté ta demande d’ami.`);
      });
    return 'sent' as const;
  }
  async answerRequest(rid: string, accept: boolean) {
    const w = await this.world();
    const r = w.requests.find((x) => x.id === rid);
    if (!r) return;
    w.requests = w.requests.filter((x) => x.id !== rid);
    if (accept) this.befriend(w, r.fromId, r.toId);
    await this.save();
  }
  async createLink(): Promise<FriendLink> {
    const w = await this.world();
    const me = await this.meId();
    const token = id() + id();
    const expiresAt = new Date(Date.now() + 7 * 864e5).toISOString();
    w.links.push({ token, owner: me, expiresAt });
    await this.save(false);
    return { token, url: `https://feedmi.app/ami/${token}`, expiresAt };
  }
  async acceptLink(token: string) {
    const w = await this.world();
    const me = await this.meId();
    const t = token.trim().split('/').pop() ?? '';
    const l = w.links.find((x) => x.token === t);
    if (!l || l.expiresAt < now()) throw new Error('Lien inconnu ou expiré (un lien vaut 7 jours)');
    if (l.owner === me) throw new Error('C’est ton propre lien');
    this.befriend(w, me, l.owner);
    await this.save();
    return w.users[l.owner]?.firstName ?? '?';
  }
  async removeFriend(fid: string) {
    const w = await this.world();
    const me = await this.meId();
    w.friendships = w.friendships.filter((f) => !((f.a === me && f.b === fid) || (f.b === me && f.a === fid)));
    delete w.access[`${me}>${fid}`];
    delete w.access[`${fid}>${me}`];
    await this.save();
  }
  async setAccess(fid: string, level: Access) {
    const w = await this.world();
    const me = await this.meId();
    w.access[`${me}>${fid}`] = level;
    await this.save();
  }
  async friendWeek(fid: string, from: string, to: string): Promise<FriendBlock[]> {
    const w = await this.world();
    const me = await this.meId();
    if (!this.friends(w, me, fid)) return [];
    const close = (w.access[`${fid}>${me}`] ?? 'simple') === 'close';
    return (w.blocks[fid] ?? [])
      .filter((b) => b.date >= from && b.date <= to)
      .map((b) => (close ? { ...b } : { id: b.id, date: b.date, start: b.start, end: b.end }));
  }
  async publishBlocks(blocks: FriendBlock[]) {
    const w = await this.world();
    const me = await this.meId();
    w.blocks[me] = blocks.map((b) => ({ ...b, kind: b.kind ?? 'session', title: b.title ?? '' }));
    await this.save(false);
  }

  async invite(n: NewSession) {
    const w = await this.world();
    const me = await this.meId();
    const sid = id();
    const s: SharedSession = {
      id: sid,
      organizerId: me,
      title: n.title,
      tag: n.tag ?? null,
      date: n.date,
      start: n.start,
      end: n.end,
      members: [
        { userId: me, firstName: w.users[me].firstName, status: 'accepted' },
        ...n.memberIds.map((uid) => ({
          userId: uid,
          firstName: w.users[uid]?.firstName ?? '?',
          status: 'invited' as const,
          busyAtInvite: (w.blocks[uid] ?? []).some((b) => overlaps(b, n)),
        })),
      ],
      proposals: [],
      updatedAt: now(),
    };
    w.sessions.push(s);
    await this.save();
    for (const uid of n.memberIds) {
      const bot = BOTS[uid];
      if (!bot) continue;
      this.later(bot.delay, (ww) => {
        const ss = ww.sessions.find((x) => x.id === sid);
        const m = ss?.members.find((x) => x.userId === uid);
        if (!ss || !m || m.status !== 'invited') return;
        m.status = bot.invite === 'yes' ? 'accepted' : 'declined';
        const was = ss.confirmedOnce;
        this.settle(ww, ss);
        this.notify(ww, me, bot.invite === 'yes' ? `${bot.name} vient à « ${ss.title} ».` : `${bot.name} ne vient pas à « ${ss.title} ».`, sid);
        if (!was && ss.confirmedOnce) this.notify(ww, me, `« ${ss.title} » a lieu : vous êtes au moins deux.`, sid);
      });
    }
    return sid;
  }
  async respond(sid: string, accept: boolean) {
    const w = await this.world();
    const me = await this.meId();
    const s = w.sessions.find((x) => x.id === sid);
    const m = s?.members.find((x) => x.userId === me);
    if (!s || !m) return;
    m.status = accept ? 'accepted' : 'declined';
    this.settle(w, s);
    if (!accept && s.confirmedOnce) this.notify(w, me, `« ${s.title} » a lieu sans toi.`, sid);
    await this.save();
  }
  async leave(sid: string) {
    const w = await this.world();
    const me = await this.meId();
    const s = w.sessions.find((x) => x.id === sid);
    const m = s?.members.find((x) => x.userId === me);
    if (!s || !m) return;
    m.status = 'left';
    s.proposals = s.proposals.filter((p) => p.byId !== me);
    const left = s.members.filter((x) => x.status === 'accepted');
    for (const x of left) this.notify(w, x.userId, `${m.firstName} s’est retiré de « ${s.title} » : vous restez ${left.length}.`, sid);
    this.settle(w, s);
    await this.save();
  }
  async closeSession(sid: string) {
    const w = await this.world();
    const s = w.sessions.find((x) => x.id === sid);
    if (s) s.closed = true;
    await this.save();
  }
  async propose(sid: string, date: string, start: number, end: number, replyTo?: string | null) {
    const w = await this.world();
    const me = await this.meId();
    const s = w.sessions.find((x) => x.id === sid);
    if (!s) return;
    // Une nouvelle proposition remplace la mienne en cours, et une contre-proposition vaut refus de l'autre.
    s.proposals = s.proposals.filter((p) => p.byId !== me);
    if (replyTo) {
      const p = s.proposals.find((x) => x.id === replyTo);
      if (p) p.votes[me] = 'no';
    }
    const pid = id();
    s.proposals.push({ id: pid, byId: me, byName: w.users[me].firstName, date, start, end, votes: {}, createdAt: now(), replyTo: replyTo ?? null });
    this.settle(w, s);
    await this.save();
    for (const m of s.members) {
      const bot = BOTS[m.userId];
      if (!bot || m.status !== 'accepted') continue;
      this.later(bot.delay, (ww) => {
        const ss = ww.sessions.find((x) => x.id === sid);
        const p = ss?.proposals.find((x) => x.id === pid);
        if (!ss || !p) return;
        p.votes[m.userId] = bot.vote;
        this.settle(ww, ss);
      });
    }
  }
  async vote(sid: string, pid: string, yes: boolean) {
    const w = await this.world();
    const me = await this.meId();
    const s = w.sessions.find((x) => x.id === sid);
    const p = s?.proposals.find((x) => x.id === pid);
    if (!s || !p) return;
    p.votes[me] = yes ? 'yes' : 'no';
    this.settle(w, s);
    await this.save();
  }

  async proposeBlock(n: NewBlockProposal) {
    const w = await this.world();
    const me = await this.meId();
    // Comme sur le serveur : seulement chez quelqu'un qui me montre toute sa semaine.
    if (!this.friends(w, me, n.ownerId) || w.access[`${n.ownerId}>${me}`] !== 'close') throw new Error('Seul un ami proche peut proposer un créneau');
    if (n.end <= n.start) throw new Error('Horaire impossible');
    const pid = id();
    const title = n.title?.trim() || null;
    (w.bprops ??= []).push({ id: pid, ownerId: n.ownerId, byId: me, byName: w.users[me].firstName, targetBlock: n.targetBlock || null, date: n.date, start: n.start, end: n.end, title, createdAt: now() });
    const name = w.users[me].firstName;
    this.notify(w, n.ownerId, n.targetBlock ? `${name} propose de déplacer « ${title ?? 'Séance'} ».` : `${name} te propose un créneau : « ${title ?? 'Séance'} ».`);
    await this.save();
    const bot = BOTS[n.ownerId];
    if (bot)
      this.later(bot.delay, (ww) => {
        const p = (ww.bprops ?? []).find((x) => x.id === pid);
        if (!p) return;
        const yes = bot.vote === 'yes';
        if (yes) {
          const list = (ww.blocks[p.ownerId] ??= []);
          const old = p.targetBlock ? list.find((b) => b.id === p.targetBlock) : null;
          if (old) Object.assign(old, { date: p.date, start: p.start, end: p.end });
          else list.push({ id: id(), date: p.date, start: p.start, end: p.end, kind: 'session', title: p.title ?? 'Séance', color: 'teal' });
        }
        ww.bprops = (ww.bprops ?? []).filter((x) => x.id !== pid);
        this.notify(ww, me, `${bot.name} a ${yes ? 'accepté' : 'refusé'} ta proposition « ${p.title ?? 'Séance'} ».`);
      });
    return pid;
  }
  async answerBlockProposal(pid: string, accept: boolean) {
    const w = await this.world();
    const me = await this.meId();
    const p = (w.bprops ?? []).find((x) => x.id === pid && x.ownerId === me);
    if (!p) throw new Error('Proposition introuvable');
    w.bprops = (w.bprops ?? []).filter((x) => x.id !== pid);
    this.notify(w, p.byId, `${w.users[me].firstName} a ${accept ? 'accepté' : 'refusé'} ta proposition « ${p.title ?? 'Séance'} ».`);
    await this.save();
  }
  async withdrawBlockProposal(pid: string) {
    const w = await this.world();
    const me = await this.meId();
    w.bprops = (w.bprops ?? []).filter((x) => !(x.id === pid && x.byId === me));
    await this.save();
  }

  subscribe(onChange: () => void) {
    this.listeners.add(onChange);
    return () => {
      this.listeners.delete(onChange);
    };
  }
}
