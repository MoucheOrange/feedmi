// Version 2 : amis, invitations et séances partagées.
// Les heures restent en « heure murale » (date + minutes) comme dans la version 1.

export type Access = 'simple' | 'close';

export type Profile = {
  id: string;
  firstName: string;
  /** Code d'ami permanent, à donner de vive voix (ex. « MOU-4821 »). */
  friendCode: string;
  email?: string;
};

export type Friend = {
  id: string;
  firstName: string;
  /** Ce que je lui montre : seulement libre/occupé, ou toute ma semaine. Statut à sens unique. */
  iGive: Access;
  /** Ce qu'il ou elle me montre. */
  theyGive: Access;
  since: string;
};

/** Demande d'ami reçue ou envoyée par code. Un lien d'invitation, lui, crée l'amitié tout de suite. */
export type FriendRequest = {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  createdAt: string;
};

export type FriendLink = { token: string; url: string; expiresAt: string };

/** Ce qu'un ami voit de ma semaine : libre/occupé pour un ami simple, le détail pour un ami proche. */
export type FriendBlock = {
  id: string;
  date: string;
  start: number;
  end: number;
  /** Absent pour un ami simple : il ne voit qu'« occupé ». */
  title?: string;
  kind?: 'session' | 'event' | 'off';
  color?: string;
};

export type MemberStatus = 'invited' | 'accepted' | 'declined' | 'left';

export type Member = {
  userId: string;
  firstName: string;
  status: MemberStatus;
  /** La personne était occupée sur ce créneau au moment de l'invitation : elle en est prévenue. */
  busyAtInvite?: boolean;
};

/** Une modification proposée par un participant : chez les autres, le bloc affiche un « ? ». */
export type Proposal = {
  id: string;
  byId: string;
  byName: string;
  date: string;
  start: number;
  end: number;
  /** Réponses des autres participants (celui qui propose est d'accord). */
  votes: Record<string, 'yes' | 'no'>;
  createdAt: string;
  /** Contre-proposition : répond à une autre proposition. */
  replyTo?: string | null;
};

export type SharedSession = {
  id: string;
  organizerId: string;
  title: string;
  /** Étiquette partagée (ex. « Culture »), facultative. */
  tag?: string | null;
  date: string;
  start: number;
  end: number;
  members: Member[];
  proposals: Proposal[];
  updatedAt: string;
  /** La séance a déjà réuni deux personnes au moins. */
  confirmedOnce?: boolean;
  /** Fermée par le dernier participant (gardée pour lui seul ou supprimée). */
  closed?: boolean;
};

/** Un ami proche propose un créneau dans la semaine de quelqu'un, ou de déplacer un de ses blocs. */
export type BlockProposal = {
  id: string;
  ownerId: string;
  byId: string;
  byName: string;
  /** Bloc à déplacer ; absent pour un nouveau créneau. */
  targetBlock?: string | null;
  date: string;
  start: number;
  end: number;
  title?: string | null;
  createdAt: string;
};

/** Ce qui s'est passé pendant qu'on n'était pas là : « Karim s'est retiré, vous restez 2 ». */
export type Notice = { id: string; text: string; at: string; sessionId?: string | null };

/** Il ne reste que moi dans une séance qui avait réuni du monde : je choisis de la garder ou non. */
export const aloneIn = (s: SharedSession, me: string) =>
  !s.closed && !!s.confirmedOnce && s.members.filter((m) => m.status === 'accepted').every((m) => m.userId === me) && myMember(s, me)?.status === 'accepted';

/** Mes réglages à moi sur une séance partagée : la jauge où elle compte, ou aucune. Jamais partagés. */
export type MyShare = { routineId: string | null };

/** Une séance devient réelle dès que deux personnes ont accepté (l'organisateur compte). */
export const isConfirmed = (s: SharedSession) => s.members.filter((m) => m.status === 'accepted').length >= 2;

export const myMember = (s: SharedSession, me: string) => s.members.find((m) => m.userId === me);

/** Propositions en attente auxquelles je dois répondre (pas les miennes). */
export const pendingFor = (s: SharedSession, me: string) =>
  s.proposals.filter((p) => p.byId !== me && !p.votes[me] && !proposalSettled(s, p));

/** Une proposition est réglée quand tous les participants acceptés ont répondu. */
export function proposalSettled(s: SharedSession, p: Proposal) {
  const voters = s.members.filter((m) => m.status === 'accepted' && m.userId !== p.byId);
  return voters.every((m) => p.votes[m.userId]);
}

/** Adoptée si tous ceux qui ont répondu ont dit oui et que tout le monde a répondu. */
export function proposalAdopted(s: SharedSession, p: Proposal) {
  return proposalSettled(s, p) && Object.values(p.votes).every((v) => v === 'yes');
}
