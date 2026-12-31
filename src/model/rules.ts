// Règles de la grille : rognage, couches, verrou, modèles, jauges.
import { Block, LAYER_OF, Routine, TemplateBlock } from './types';
import { STEP, isPast } from './time';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/**
 * Un événement ponctuel est verrouillé par essence : il faut le déverrouiller pour le déplacer,
 * changer son heure ou le supprimer. Les autres blocs ne le sont que si on les verrouille.
 */
export const isLocked = (b: Pick<Block, 'kind' | 'locked'>) => b.locked ?? b.kind === 'event';

/** Un bloc que rien ne rogne : verrouillé, ou ponctuel (même déverrouillé). */
const untouchable = (b: Block) => isLocked(b) || b.kind === 'event';

/** Retire de [start, end] les créneaux pris par des événements ponctuels du même jour. */
function cutAroundEvents(blocks: Block[], mover: Block): Block[] {
  if (mover.kind !== 'session') return [mover];
  const evs = blocks
    .filter((b) => b.id !== mover.id && b.kind === 'event' && b.date === mover.date && overlaps(b, mover))
    .sort((a, b) => a.start - b.start);
  if (!evs.length) return [mover];
  const pieces: { start: number; end: number }[] = [];
  let t = mover.start;
  for (const e of evs) {
    if (e.start - t >= STEP) pieces.push({ start: t, end: Math.min(e.start, mover.end) });
    t = Math.max(t, e.end);
  }
  if (mover.end - t >= STEP) pieces.push({ start: t, end: mover.end });
  return pieces.map((p, i) => ({ ...mover, id: i === 0 ? mover.id : uid(), ...p }));
}

/** Ce que la pose a donné : rognée autour d'un ponctuel, ou sans place du tout. */
export function placeReport(blocks: Block[], mover: Block): 'ok' | 'cut' | 'none' {
  const p = cutAroundEvents(blocks, mover);
  if (!p.length) return 'none';
  return p.length === 1 && p[0].start === mover.start && p[0].end === mover.end ? 'ok' : 'cut';
}

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start < b.end && b.start < a.end;

/**
 * Pose `mover` dans `blocks` : les blocs de la même couche qu'il recouvre
 * sont rognés (ou retirés s'ils sont couverts en entier). Les indisponibilités
 * et les routines sont deux couches qui ne se rognent pas. Une plage
 * verrouillée n'est jamais rognée, un événement ponctuel non plus : une séance
 * posée sur un ponctuel s'organise autour (elle est coupée, ou ne se pose pas).
 * Un ponctuel posé sur des séances, lui, les rogne.
 *
 * La fonction est pure : appelée à chaque mouvement du doigt sur la liste
 * d'origine, le rognage reste provisoire tant qu'on n'a pas lâché.
 */
export function placeBlock(blocks: Block[], mover: Block): Block[] {
  let out = blocks;
  for (const piece of cutAroundEvents(blocks, mover)) out = placeOne(out, piece);
  if (out === blocks) return blocks.filter((b) => b.id !== mover.id);
  return out;
}

function placeOne(blocks: Block[], mover: Block): Block[] {
  const layer = LAYER_OF[mover.kind];
  const out: Block[] = [];
  for (const b of blocks) {
    if (b.id === mover.id) continue;
    if (b.date !== mover.date || LAYER_OF[b.kind] !== layer || untouchable(b) || !overlaps(b, mover)) {
      out.push(b);
      continue;
    }
    // Partie au-dessus du bloc posé
    if (b.start < mover.start && mover.start - b.start >= STEP) out.push({ ...b, end: mover.start });
    // Partie en dessous
    if (b.end > mover.end && b.end - mover.end >= STEP) {
      const keepsId = !(b.start < mover.start && mover.start - b.start >= STEP);
      out.push({ ...b, id: keepsId ? b.id : uid(), start: mover.end });
    }
  }
  out.push(mover);
  return out;
}

/** Combien de blocs `mover` rognerait. */
export function countTrimmed(blocks: Block[], mover: Block): number {
  const layer = LAYER_OF[mover.kind];
  return blocks.filter(
    (b) => b.id !== mover.id && b.date === mover.date && LAYER_OF[b.kind] === layer && !untouchable(b) && overlaps(b, mover),
  ).length;
}

/** Remplace le contenu de certains jours par des blocs de modèle. */
export function pasteBlocks(
  blocks: Block[],
  targets: { date: string; items: TemplateBlock[] }[],
  layers: ('routine' | 'off')[],
): { next: Block[]; replaced: number; keptLocked: number } {
  const dates = new Set(targets.map((t) => t.date));
  let replaced = 0;
  let keptLocked = 0;
  let next = blocks.filter((b) => {
    if (!dates.has(b.date) || !layers.includes(LAYER_OF[b.kind])) return true;
    if (untouchable(b)) {
      keptLocked++;
      return true;
    }
    replaced++;
    return false;
  });
  for (const t of targets) {
    for (const it of t.items) {
      if (!layers.includes(LAYER_OF[it.kind])) continue;
      const nb: Block = { ...it, id: uid(), date: t.date };
      next = placeBlock(next, nb);
    }
  }
  return { next, replaced, keptLocked };
}

export const toTemplateBlock = (b: Block): TemplateBlock => ({
  start: b.start,
  end: b.end,
  kind: b.kind,
  routineId: b.routineId ?? null,
  title: b.title,
  locked: b.locked,
  alert: b.alert ?? null,
});

export interface GaugeValue {
  routine: Routine;
  planned: number; // heures ou séances posées
  done: number; // heures ou séances passées
  target: number; // minimum
  max: number;
  reached: boolean;
  label: string;
  a11y: string;
}

export function gauges(routines: Routine[], blocks: Block[], weekDates: string[]): GaugeValue[] {
  const inWeek = new Set(weekDates);
  return routines
    .filter((r) => !r.archived)
    .map((r) => {
      const mine = blocks.filter((b) => inWeek.has(b.date) && b.routineId === r.id && b.kind !== 'off' && !b.skipped);
      if (r.goal.kind === 'hours') {
        const planned = mine.reduce((s, b) => s + (b.end - b.start) / 60, 0);
        const done = mine.filter((b) => isPast(b.date, b.end)).reduce((s, b) => s + (b.end - b.start) / 60, 0);
        const { min, max } = r.goal;
        const range = min === max ? `${fmt(min)}` : `${fmt(min)}–${fmt(max)}`;
        return {
          routine: r,
          planned,
          done,
          target: min,
          max,
          reached: planned >= min,
          label: `${fmt(planned)} / ${range} h`,
          a11y: `${r.name}, ${fmt(planned)} heures posées sur ${range}, ${planned >= min ? 'objectif atteint' : 'objectif non atteint'}${planned > max ? ', au-delà du maximum' : ''}`,
        };
      }
      const planned = mine.length;
      const done = mine.filter((b) => isPast(b.date, b.end)).length;
      const { count } = r.goal;
      return {
        routine: r,
        planned,
        done,
        target: count,
        max: count,
        reached: planned >= count,
        label: `${planned} / ${count} × ${r.goal.minutes} min`,
        a11y: `${r.name}, ${planned} séances posées sur ${count}, ${planned >= count ? 'objectif atteint' : 'objectif non atteint'}`,
      };
    });
}

const fmt = (h: number) => String(Math.round(h * 100) / 100).replace('.', ',');

/** Durée de séance par défaut pour un toucher simple. */
export const defaultDuration = (r?: Routine | null) =>
  r ? (r.goal.kind === 'sessions' ? r.goal.minutes : 60) : 60;
