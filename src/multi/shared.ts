// Les séances partagées dans ma semaine : des blocs calculés à partir du serveur.
// Ils s'affichent, comptent dans la jauge choisie et sonnent comme les autres, sans être rangés
// dans la semaine perso : c'est le serveur qui fait foi.
import { Block } from '../model/types';
import { BlockProposal, isConfirmed, myMember, MyShare, pendingFor, Proposal, proposalSettled, SharedSession } from './types';

/** L'horaire que je vois : le mien si j'ai proposé ou accepté un changement en cours, sinon l'officiel. */
export function myTime(s: SharedSession, me: string) {
  const open = s.proposals.filter((p) => !proposalSettled(s, p));
  const mine = open.find((p) => p.byId === me) ?? open.find((p) => p.votes[me] === 'yes');
  return mine ? { date: mine.date, start: mine.start, end: mine.end, changed: true } : { date: s.date, start: s.start, end: s.end, changed: false };
}

/** Le changement d'horaire à montrer à côté de la séance : le mien, celui que j'ai accepté, sinon le premier en attente. */
export function openChange(s: SharedSession, me: string): Proposal | null {
  const open = s.proposals.filter((p) => !proposalSettled(s, p));
  return open.find((p) => p.byId === me) ?? open.find((p) => p.votes[me] === 'yes') ?? pendingFor(s, me)[0] ?? open[0] ?? null;
}

const slot = (x: { date: string; start: number; end: number }) => ({ date: x.date, start: x.start, end: x.end });

export function sharedBlocks(sessions: SharedSession[], me: string | undefined, shares: Record<string, MyShare>): Block[] {
  if (!me) return [];
  const out: Block[] = [];
  for (const s of sessions) {
    if (s.closed) continue;
    const m = myMember(s, me);
    if (!m || m.status !== 'accepted') continue;
    const t = myTime(s, me);
    const change = openChange(s, me);
    const routineId = shares[s.id]?.routineId ?? null;
    const official = slot(s);
    // Tant que tout le monde n'a pas répondu, l'ancien et le nouvel horaire s'affichent tous les deux,
    // reliés, avec un « ? ». Le mien compte ; l'autre l'accompagne, estompé.
    const other = change ? (t.changed ? official : slot(change)) : null;
    const ref = {
      sessionId: s.id,
      with: s.members.filter((x) => x.userId !== me && x.status === 'accepted').map((x) => x.firstName),
      pending: !isConfirmed(s),
      question: pendingFor(s, me).length > 0,
      open: !!change,
      by: change ? (change.byId === me ? 'toi' : change.byName) : undefined,
    };
    const base = { kind: routineId ? ('session' as const) : ('event' as const), routineId, title: s.title, locked: true };
    const mineRole = t.changed ? ('proposed' as const) : ('current' as const);
    out.push({ id: `sh:${s.id}`, ...slot(t), ...base, shared: { ...ref, alt: other, role: change ? mineRole : undefined } });
    if (other)
      out.push({ id: `sh:${s.id}:autre`, ...other, ...base, shared: { ...ref, alt: slot(t), ghost: true, role: mineRole === 'proposed' ? 'current' : 'proposed' } });
  }
  return out;
}

/** Les propositions d'amis proches dans ma semaine : un bloc « ? » à l'horaire proposé. */
export function askBlocks(props: BlockProposal[], me: string | undefined, mine: Block[]): Block[] {
  if (!me) return [];
  return props
    .filter((p) => p.ownerId === me)
    .map((p): Block => {
      const target = p.targetBlock ? mine.find((b) => b.id === p.targetBlock) : null;
      return {
        id: `bp:${p.id}`,
        date: p.date,
        start: p.start,
        end: p.end,
        kind: target?.kind === 'session' ? 'session' : 'event',
        routineId: target?.routineId ?? null,
        title: p.title || target?.title || 'Proposition',
        locked: true,
        ask: { proposalId: p.id, by: p.byName, move: target ? { blockId: target.id, ...slot(target) } : null },
      };
    });
}

const proposedOnly = (b: Block) => !!b.ask || !!b.shared?.ghost;

/** Un horaire proposé qui chevauche un autre bloc s'affiche à côté, dans la moitié droite de la colonne,
 *  et le bloc chevauché dans la moitié gauche : les deux restent lisibles et touchables. */
export function lanes(blocks: Block[]): Record<string, 'l' | 'r'> {
  const out: Record<string, 'l' | 'r'> = {};
  for (const o of blocks.filter(proposedOnly))
    for (const b of blocks)
      if (b !== o && !proposedOnly(b) && b.kind !== 'off' && b.date === o.date && b.start < o.end && o.start < b.end) {
        out[o.id] = 'r';
        out[b.id] ??= 'l';
      }
  return out;
}

export const sessionIdOf = (b: Block) => b.shared?.sessionId ?? null;
