// Modèle de données de FeedMi (version 1, solo).
// Les heures sont stockées en heure locale « murale » : une date (AAAA-MM-JJ)
// et des minutes depuis minuit, comme le prévoit le cahier des charges.

export type ColorKey = 'blue' | 'teal' | 'orange' | 'violet' | 'pink' | 'green' | 'red';
export type AlertKind = 'none' | 'notification' | 'alarm';

/** Ce que représente un bloc dans la grille. */
export type BlockKind = 'session' | 'event' | 'off';

export type Goal =
  | { kind: 'hours'; min: number; max: number }
  | { kind: 'sessions'; count: number; minutes: number };

export interface Task {
  id: string;
  text: string;
  done: boolean;
}

export interface Routine {
  id: string;
  name: string;
  color: ColorKey;
  goal: Goal;
  alert: AlertKind;
  /** Délai d'alerte avant la séance, en minutes. */
  leadMin: number;
  tasks: Task[];
  archived?: boolean;
}

export interface Block {
  id: string;
  /** Jour, au format AAAA-MM-JJ, heure locale. */
  date: string;
  /** Minutes depuis minuit, multiples de 15. */
  start: number;
  end: number;
  kind: BlockKind;
  /** Routine d'une séance (ou d'un ponctuel qu'on range dans une routine). */
  routineId?: string | null;
  /** Titre d'un événement ponctuel. */
  title?: string;
  /** Non renseigné : verrouillé par défaut pour un événement ponctuel, libre sinon. Voir `isLocked`. */
  locked?: boolean;
  /** Séance passée marquée « Pas fait cette fois ». */
  skipped?: boolean;
  note?: string;
  /** Alerte propre au bloc ; null = celle de la routine ou du type. */
  alert?: AlertKind | null;
  /** Séance partagée (version 2) : bloc calculé à partir du serveur, jamais rangé dans la semaine perso. */
  shared?: SharedRef;
}

export interface SharedRef {
  sessionId: string;
  /** Les autres participants qui viennent. */
  with: string[];
  /** Pas encore deux acceptations : l'invitation attend des réponses. */
  pending: boolean;
  /** Une modification attend ma réponse : le bloc affiche un « ? ». */
  question: boolean;
  /** L'horaire officiel, quand j'ai proposé ou accepté un autre horaire pas encore adopté par tous. */
  official?: { date: string; start: number; end: number } | null;
}

/** Bloc d'un modèle : sans date. */
export type TemplateBlock = Omit<Block, 'id' | 'date' | 'skipped' | 'note'>;

export interface DayTemplate {
  id: string;
  name: string;
  blocks: TemplateBlock[];
}

export interface WeekTemplate {
  id: string;
  name: string;
  /** Sept listes, du lundi au dimanche. */
  days: TemplateBlock[][];
  includesOff: boolean;
  includesSessions: boolean;
}

export interface Settings {
  defaultWeekTemplateId: string | null;
  /** Semaines (lundi AAAA-MM-JJ) dont la proposition a été écartée. */
  dismissedProposals: string[];
  /** Semaines (lundi) pour lesquelles le point a été fait. */
  reviewedWeeks: string[];
  wakeup: { enabled: boolean; weekday: number; weekend: number };
  eventAlert: AlertKind;
  eventLeadMin: number;
  /** Dernière routine utilisée : celle du prochain bloc dessiné. */
  lastRoutineId?: string | null;
  /** Apparence : suit le téléphone, ou clair / sombre forcé. */
  appearance?: 'system' | 'light' | 'dark';
  /** Gestes déjà faits au moins une fois : l'aide correspondante ne s'affiche plus. */
  tips?: Partial<Record<TipKey, boolean>>;
  /** Jauges repliées dans la semaine. */
  gaugesFolded?: boolean;
}

export type TipKey = 'tap' | 'draw' | 'wheel' | 'move' | 'resize' | 'gauge' | 'firstBlock' | 'helpClosed';

export const LAYER_OF: Record<BlockKind, 'routine' | 'off'> = {
  session: 'routine',
  event: 'routine',
  off: 'off',
};
