// Ce que l'app demande au serveur. Deux réalisations : Supabase (le vrai serveur) et une
// simulation locale, avec des amis fictifs, pour essayer le multi sans compte.
import { Access, BlockProposal, FriendBlock, FriendLink, Friend, FriendRequest, Notice, Profile, SharedSession } from './types';

export type Snapshot = {
  friends: Friend[];
  requests: FriendRequest[];
  sessions: SharedSession[];
  notices: Notice[];
  /** Propositions d'amis proches dans ma semaine, et celles que j'ai faites chez eux. */
  blockProposals: BlockProposal[];
};

export type NewBlockProposal = { ownerId: string; targetBlock?: string | null; date: string; start: number; end: number; title?: string | null };

export type NewSession = {
  title: string;
  tag?: string | null;
  date: string;
  start: number;
  end: number;
  memberIds: string[];
};

export interface Backend {
  readonly kind: 'supabase' | 'sim';
  /** Profil connecté, ou null. */
  me(): Promise<Profile | null>;
  /** Envoie un code à usage unique par e-mail. Le prénom sert si le compte est créé à cette occasion. */
  sendCode(email: string, firstName: string): Promise<void>;
  /** Vérifie le code reçu par e-mail. */
  verifyCode(email: string, code: string): Promise<Profile>;
  signOut(): Promise<void>;
  /** Supprime le compte et toutes ses données, sur le serveur. */
  deleteAccount(): Promise<void>;
  setFirstName(name: string): Promise<void>;

  snapshot(): Promise<Snapshot>;
  dismissNotice(id: string): Promise<void>;

  addByCode(code: string): Promise<'sent' | 'friends'>;
  answerRequest(id: string, accept: boolean): Promise<void>;
  createLink(): Promise<FriendLink>;
  acceptLink(token: string): Promise<string>;
  removeFriend(friendId: string): Promise<void>;
  setAccess(friendId: string, level: Access): Promise<void>;
  friendWeek(friendId: string, from: string, to: string): Promise<FriendBlock[]>;
  /** Publie ma semaine pour mes amis (le serveur filtre ce que chacun peut voir). */
  publishBlocks(blocks: FriendBlock[]): Promise<void>;

  invite(s: NewSession): Promise<string>;
  respond(sessionId: string, accept: boolean): Promise<void>;
  leave(sessionId: string): Promise<void>;
  /** Dernier participant : garder le créneau pour soi (la séance se ferme) ou le supprimer. */
  closeSession(sessionId: string): Promise<void>;
  propose(sessionId: string, date: string, start: number, end: number, replyTo?: string | null): Promise<void>;
  vote(sessionId: string, proposalId: string, yes: boolean): Promise<void>;

  /** Proposer un créneau dans la semaine d'un ami qui me montre tout (ou de déplacer un de ses blocs). */
  proposeBlock(p: NewBlockProposal): Promise<string>;
  /** Répondre à une proposition faite dans ma semaine. L'app range le bloc elle-même si j'accepte. */
  answerBlockProposal(id: string, accept: boolean): Promise<void>;
  /** Retirer une proposition que j'ai faite. */
  withdrawBlockProposal(id: string): Promise<void>;

  /** Prévenu à chaque changement venu du serveur. Renvoie de quoi se désabonner. */
  subscribe(onChange: () => void): () => void;
}

/** Une erreur réseau : l'action reste dans la file et repartira plus tard. */
export class Offline extends Error {
  constructor() {
    super('Hors ligne');
  }
}
