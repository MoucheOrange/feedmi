// Les séances partagées dans ma semaine : des blocs calculés à partir du serveur.
// Ils s'affichent, comptent dans la jauge choisie et sonnent comme les autres, sans être rangés
// dans la semaine perso : c'est le serveur qui fait foi.
import { Block } from '../model/types';
import { isConfirmed, myMember, MyShare, pendingFor, proposalSettled, SharedSession } from './types';

/** L'horaire que je vois : le mien si j'ai proposé ou accepté un changement en cours, sinon l'officiel. */
export function myTime(s: SharedSession, me: string) {
  const open = s.proposals.filter((p) => !proposalSettled(s, p));
  const mine = open.find((p) => p.byId === me) ?? open.find((p) => p.votes[me] === 'yes');
  return mine ? { date: mine.date, start: mine.start, end: mine.end, changed: true } : { date: s.date, start: s.start, end: s.end, changed: false };
}

export function sharedBlocks(sessions: SharedSession[], me: string | undefined, shares: Record<string, MyShare>): Block[] {
  if (!me) return [];
  const out: Block[] = [];
  for (const s of sessions) {
    if (s.closed) continue;
    const m = myMember(s, me);
    if (!m || m.status !== 'accepted') continue;
    const t = myTime(s, me);
    const routineId = shares[s.id]?.routineId ?? null;
    out.push({
      id: `sh:${s.id}`,
      date: t.date,
      start: t.start,
      end: t.end,
      kind: routineId ? 'session' : 'event',
      routineId,
      title: s.title,
      locked: true,
      shared: {
        sessionId: s.id,
        with: s.members.filter((x) => x.userId !== me && x.status === 'accepted').map((x) => x.firstName),
        pending: !isConfirmed(s),
        question: pendingFor(s, me).length > 0,
        official: t.changed ? { date: s.date, start: s.start, end: s.end } : null,
      },
    });
  }
  return out;
}

export const sessionIdOf = (b: Block) => b.shared?.sessionId ?? null;
