// État du multi sur le téléphone. Chaque action s'applique d'abord ici (l'écran répond tout de suite),
// part dans une file d'envoi, puis vers le serveur dès qu'il répond. Sans réseau, la file attend.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { Backend, NewBlockProposal, NewSession, Offline, Snapshot } from './backend';
import { getBackend } from './pick';
import { Access, BlockProposal, Friend, FriendRequest, MyShare, Notice, Profile, SharedSession } from './types';

type Op =
  | { k: 'respond'; sessionId: string; accept: boolean }
  | { k: 'leave'; sessionId: string }
  | { k: 'close'; sessionId: string }
  | { k: 'propose'; sessionId: string; date: string; start: number; end: number; replyTo?: string | null }
  | { k: 'vote'; sessionId: string; proposalId: string; yes: boolean }
  | { k: 'access'; friendId: string; level: Access }
  | { k: 'dismiss'; noticeId: string }
  | { k: 'answerAsk'; id: string; accept: boolean }
  | { k: 'withdrawAsk'; id: string };

type Queued = Op & { qid: string; tries: number };

type MultiState = {
  hydrated: boolean;
  profile: Profile | null;
  friends: Friend[];
  requests: FriendRequest[];
  sessions: SharedSession[];
  notices: Notice[];
  /** Propositions d'amis proches dans ma semaine (« ? »), et les miennes chez eux. */
  blockProposals: BlockProposal[];
  /** Mes choix privés par séance partagée : la jauge où elle compte. */
  shares: Record<string, MyShare>;
  outbox: Queued[];
  online: boolean;
  syncing: boolean;
  lastSync: string | null;
  error: string | null;

  refresh: () => Promise<void>;
  flush: () => Promise<void>;
  queue: (op: Op) => void;
  setShare: (sessionId: string, routineId: string | null) => void;
  setProfile: (p: Profile | null) => void;
};

const qid = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();

/** Ce qu'une action change tout de suite à l'écran, avant la réponse du serveur. */
function applyLocal(st: MultiState, op: Op): Partial<MultiState> {
  const me = st.profile?.id;
  if (!me) return {};
  const edit = (id: string, f: (s: SharedSession) => SharedSession | null) => ({
    sessions: st.sessions.flatMap((s) => (s.id === id ? (f(JSON.parse(JSON.stringify(s))) ?? []) : [s])),
  });
  switch (op.k) {
    case 'respond':
      return edit(op.sessionId, (s) => {
        const m = s.members.find((x) => x.userId === me);
        if (m) m.status = op.accept ? 'accepted' : 'declined';
        if (s.members.filter((x) => x.status === 'accepted').length >= 2) s.confirmedOnce = true;
        return s;
      });
    case 'leave':
      return edit(op.sessionId, (s) => {
        const m = s.members.find((x) => x.userId === me);
        if (m) m.status = 'left';
        s.proposals = s.proposals.filter((p) => p.byId !== me);
        return s;
      });
    case 'close':
      return edit(op.sessionId, () => null);
    case 'propose':
      return edit(op.sessionId, (s) => {
        s.proposals = s.proposals.filter((p) => p.byId !== me);
        if (op.replyTo) {
          const p = s.proposals.find((x) => x.id === op.replyTo);
          if (p) p.votes[me] = 'no';
        }
        s.proposals.push({
          id: 'local-' + qid(),
          byId: me,
          byName: st.profile!.firstName,
          date: op.date,
          start: op.start,
          end: op.end,
          votes: {},
          createdAt: now(),
          replyTo: op.replyTo ?? null,
        });
        return s;
      });
    case 'vote':
      return edit(op.sessionId, (s) => {
        const p = s.proposals.find((x) => x.id === op.proposalId);
        if (p) p.votes[me] = op.yes ? 'yes' : 'no';
        return s;
      });
    case 'access':
      return { friends: st.friends.map((f) => (f.id === op.friendId ? { ...f, iGive: op.level } : f)) };
    case 'dismiss':
      return { notices: st.notices.filter((n) => n.id !== op.noticeId) };
    case 'answerAsk':
      return { blockProposals: st.blockProposals.filter((p) => p.id !== op.id) };
    case 'withdrawAsk':
      return { blockProposals: st.blockProposals.filter((p) => p.id !== op.id) };
  }
}

async function send(b: Backend, op: Op) {
  switch (op.k) {
    case 'respond':
      return b.respond(op.sessionId, op.accept);
    case 'leave':
      return b.leave(op.sessionId);
    case 'close':
      return b.closeSession(op.sessionId);
    case 'propose':
      return b.propose(op.sessionId, op.date, op.start, op.end, op.replyTo);
    case 'vote':
      if (op.proposalId.startsWith('local-')) return; // proposition pas encore arrivée : rien à voter côté serveur
      return b.vote(op.sessionId, op.proposalId, op.yes);
    case 'access':
      return b.setAccess(op.friendId, op.level);
    case 'dismiss':
      return b.dismissNotice(op.noticeId);
    case 'answerAsk':
      return b.answerBlockProposal(op.id, op.accept);
    case 'withdrawAsk':
      return b.withdrawBlockProposal(op.id);
  }
}

export const useMulti = create<MultiState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      profile: null,
      friends: [],
      requests: [],
      sessions: [],
      notices: [],
      blockProposals: [],
      shares: {},
      outbox: [],
      online: true,
      syncing: false,
      lastSync: null,
      error: null,

      setProfile: (p) => set(p ? { profile: p } : { profile: null, friends: [], requests: [], sessions: [], notices: [], blockProposals: [], outbox: [], shares: {} }),
      setShare: (sessionId, routineId) => set({ shares: { ...get().shares, [sessionId]: { routineId } } }),

      queue: (op) => {
        set({ ...applyLocal(get(), op), outbox: [...get().outbox, { ...op, qid: qid(), tries: 0 }] });
        get().flush();
      },

      flush: async () => {
        const b = getBackend();
        if (get().syncing || !get().profile) return;
        set({ syncing: true });
        try {
          while (get().outbox.length) {
            const [op] = get().outbox;
            try {
              await send(b, op);
              set({ outbox: get().outbox.slice(1), online: true, error: null });
            } catch (e) {
              if (e instanceof Offline) {
                set({ online: false });
                return;
              }
              // Refusée par le serveur (droits, séance disparue) : on l'écarte et on le dit.
              set({ outbox: get().outbox.slice(1), error: e instanceof Error ? e.message : String(e) });
            }
          }
        } finally {
          set({ syncing: false });
        }
        await get().refresh();
      },

      refresh: async () => {
        const b = getBackend();
        try {
          const me = await b.me();
          if (!me) {
            set({ profile: null });
            return;
          }
          const snap: Snapshot = await b.snapshot();
          // Ce qui attend encore dans la file reste appliqué par-dessus la réponse du serveur.
          let st: MultiState = { ...get(), profile: me, ...snap };
          for (const op of get().outbox) st = { ...st, ...applyLocal(st, op) };
          set({ profile: me, friends: st.friends, requests: st.requests, sessions: st.sessions, notices: st.notices, blockProposals: st.blockProposals ?? [], online: true, lastSync: now() });
        } catch (e) {
          if (e instanceof Offline) set({ online: false });
          else set({ error: e instanceof Error ? e.message : String(e) });
        }
      },
    }),
    {
      name: 'feedmi-multi-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        profile: s.profile,
        friends: s.friends,
        requests: s.requests,
        sessions: s.sessions,
        notices: s.notices,
        blockProposals: s.blockProposals,
        shares: s.shares,
        outbox: s.outbox,
        lastSync: s.lastSync,
      }),
      onRehydrateStorage: () => () => {
        setTimeout(() => useMulti.setState({ hydrated: true }), 0);
      },
    },
  ),
);

/** Actions qui demandent une réponse du serveur avant de changer l'écran (création, amis). */
export const multi = {
  async invite(n: NewSession, routineId: string | null) {
    const sid = await getBackend().invite(n);
    useMulti.getState().setShare(sid, routineId);
    await useMulti.getState().refresh();
    return sid;
  },
  async addByCode(code: string) {
    const r = await getBackend().addByCode(code);
    await useMulti.getState().refresh();
    return r;
  },
  async answerRequest(id: string, accept: boolean) {
    await getBackend().answerRequest(id, accept);
    await useMulti.getState().refresh();
  },
  async removeFriend(id: string) {
    await getBackend().removeFriend(id);
    await useMulti.getState().refresh();
  },
  createLink: () => getBackend().createLink(),
  async acceptLink(token: string) {
    const name = await getBackend().acceptLink(token);
    await useMulti.getState().refresh();
    return name;
  },
  friendWeek: (id: string, from: string, to: string) => getBackend().friendWeek(id, from, to),
  async proposeBlock(n: NewBlockProposal) {
    const id = await getBackend().proposeBlock(n);
    await useMulti.getState().refresh();
    return id;
  },
};
