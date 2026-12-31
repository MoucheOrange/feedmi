// Direction artistique « Briques », en clair et en sombre, avec des contrastes vérifiés (WCAG AA).
// Le thème suit le réglage du téléphone, ou le choix fait dans l'onglet Avertisseur.
import { StyleSheet } from 'react-native';
import { ColorKey } from '../model/types';

export type Scheme = 'light' | 'dark';

const LIGHT = {
  bg: '#F6F5F2',
  card: '#FFFFFF',
  ink: '#16181D',
  ink2: '#454951', // texte secondaire, 8:1 sur le fond
  ink3: '#5F636B', // texte discret, 5,6:1
  onInk: '#FFFFFF', // texte posé sur un fond `ink`
  line: '#DEDCD6',
  hourLine: '#CFCDC6',
  divider: '#EEEDE9',
  offBorder: '#86847D', // bordure des indisponibilités, 3,4:1
  offBg: '#ECEBE6',
  soft: '#ECEAE4',
  input: '#F2F1ED',
  seg: '#E5E3DD',
  segOn: '#FFFFFF',
  track: '#E1DFD8',
  grab: '#DAD8D2',
  scrim: 'rgba(22,24,29,0.35)',
  accent: '#F5B54A',
  onAccent: '#16181D',
  danger: '#B42318',
  dangerSoft: '#FBE0DA',
  now: '#C62A1E',
  onNow: '#FFFFFF',
  todayTint: 'rgba(217,45,32,0.04)',
  ok: '#0E7A3E',
  okSoft: '#E3F4EC',
  okInk: '#0B5A3B',
  badSoft: '#FDECEA',
  banner: '#16181D',
  bannerAlt: '#3A3D45',
  bannerInk: '#FFFFFF',
  skippedBg: '#E4E3DE',
  skippedInk: '#4C4F57',
  skippedBar: '#C9C7C0',
  eventBg: '#FFFFFF',
};

export type Palette = typeof LIGHT;

const DARK: Palette = {
  bg: '#121317',
  card: '#1C1E24',
  ink: '#ECEDEF',
  ink2: '#BDC0C7', // 9,8:1 sur le fond
  ink3: '#9DA0A8', // 6,4:1 sur le fond, 5,6:1 sur une carte
  onInk: '#16181D',
  line: '#2C2F36',
  hourLine: '#383B43',
  divider: '#2A2D34',
  offBorder: '#7D8089', // 3,6:1 sur le fond
  offBg: '#23252B',
  soft: '#272A31',
  input: '#25282F',
  seg: '#25282F',
  segOn: '#3A3E47',
  track: '#30333B',
  grab: '#4A4D55',
  scrim: 'rgba(0,0,0,0.55)',
  accent: '#F5B54A',
  onAccent: '#16181D',
  danger: '#FF8F80', // texte rouge lisible sur fond sombre
  dangerSoft: '#3D1D19',
  now: '#FF6B5E',
  onNow: '#16181D',
  todayTint: 'rgba(255,107,94,0.05)',
  ok: '#5FD08F',
  okSoft: '#15301F',
  okInk: '#8BE3B0',
  badSoft: '#3D1D19',
  banner: '#2E323B',
  bannerAlt: '#474C58',
  bannerInk: '#FFFFFF',
  skippedBg: '#2A2C31',
  skippedInk: '#A9ACB3',
  skippedBar: '#55585F',
  eventBg: '#262930',
};

type RC = { main: string; bg: string; ink: string; label: string };

/**
 * Couleurs des routines. `main` sert au liseré, aux barres et aux initiales (texte blanc),
 * `bg` au fond du bloc, `ink` au texte (contraste ≥ 7:1 sur `bg`).
 * Chaque routine affiche aussi son initiale : la couleur n'est jamais seule.
 */
const RC_LIGHT: Record<ColorKey, RC> = {
  blue: { main: '#2F6FEB', bg: '#DCE7FD', ink: '#163A85', label: 'Bleu' },
  teal: { main: '#13897C', bg: '#D3F0EC', ink: '#0B4E47', label: "Vert d'eau" },
  orange: { main: '#D9731F', bg: '#FBE3CD', ink: '#7A3A06', label: 'Orange' },
  violet: { main: '#7A5AF8', bg: '#E6E0FE', ink: '#3D2394', label: 'Violet' },
  pink: { main: '#DB2777', bg: '#FCE7F3', ink: '#831843', label: 'Rose' },
  green: { main: '#3F8F29', bg: '#DFF1D6', ink: '#24521A', label: 'Vert' },
  red: { main: '#C8402B', bg: '#FBE0DA', ink: '#7A2215', label: 'Rouge' },
};

const RC_DARK: Record<ColorKey, RC> = {
  blue: { ...RC_LIGHT.blue, bg: '#1A2A4A', ink: '#C9DAFF' },
  teal: { ...RC_LIGHT.teal, bg: '#0F302C', ink: '#B5EDE5' },
  orange: { ...RC_LIGHT.orange, bg: '#3A2410', ink: '#FFD4AE' },
  violet: { ...RC_LIGHT.violet, bg: '#2A2050', ink: '#DCD3FF' },
  pink: { ...RC_LIGHT.pink, bg: '#3D1529', ink: '#FFC9E2' },
  green: { ...RC_LIGHT.green, bg: '#1A3214', ink: '#C8EDB8' },
  red: { ...RC_LIGHT.red, bg: '#3E1A14', ink: '#FFCBC1' },
};

const EV_LIGHT = { main: '#5B5F68', bg: '#E9E8E4', ink: '#16181D' };
const EV_DARK = { main: '#9A9EA8', bg: '#2A2C32', ink: '#ECEDEF' };

export const PALETTES = { light: LIGHT, dark: DARK };
export const ROUTINE_PALETTES = { light: RC_LIGHT, dark: RC_DARK };

let current: Scheme = 'light';
export const getScheme = () => current;
/** Appelé par la racine avant de dessiner ses enfants. */
export function setScheme(s: Scheme) {
  current = s;
}

// Ces trois objets lisent toujours le thème courant : `C.ink` vaut l'encre claire ou sombre.
export const C: Palette = new Proxy({} as Palette, { get: (_, k) => PALETTES[current][k as keyof Palette] });

export const ROUTINE_COLORS: Record<ColorKey, RC> = new Proxy({} as Record<ColorKey, RC>, {
  get: (_, k) => ROUTINE_PALETTES[current][k as ColorKey],
});

export const EVENT_COLOR: typeof EV_LIGHT = new Proxy({} as typeof EV_LIGHT, {
  get: (_, k) => (current === 'dark' ? EV_DARK : EV_LIGHT)[k as keyof typeof EV_LIGHT],
});

export const COLOR_KEYS = Object.keys(RC_LIGHT) as ColorKey[];

/** Feuille de styles recréée une fois par thème, puis gardée en cache. */
export function themed<T extends Parameters<typeof StyleSheet.create>[0]>(make: () => T): T {
  const cache: Partial<Record<Scheme, T>> = {};
  return new Proxy({} as T, {
    get: (_, k) => (cache[current] ??= StyleSheet.create(make()) as T)[k as keyof T],
  });
}

export const R = { s: 8, m: 12, l: 16, xl: 22 };

/** Zone tactile minimale (Android : 48 dp). */
export const HIT = 48;
