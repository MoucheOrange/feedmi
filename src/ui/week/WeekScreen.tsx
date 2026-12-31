// L'écran Semaine : la grille de minuit à minuit et tous ses gestes.
//
// Gestes sur la grille (un seul détecteur, pour ne pas se battre avec le défilement) :
//  - toucher une case vide : pose un bloc de la durée de séance ;
//  - toucher un bloc : ouvre sa fiche ;
//  - appuyer puis glisser sur une case vide : dessine un bloc ;
//  - appuyer puis glisser un bloc : le déplace (rognage provisoire tant qu'on tient) ;
//  - tirer le bord haut ou bas d'un bloc : l'étire ;
//  - garder le doigt immobile sur un bloc : ouvre la roue ;
//  - pincer : semaine, 3 jours, jour (aussi avec les boutons 7 · 3 · 1).
// Un glissement rapide fait défiler la journée.
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { screenReaderOn } from '../common/kit';
import { Directions, Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import { defaultDuration, gauges, isLocked, placeBlock, placeReport, uid } from '../../model/rules';
import { useStore } from '../../model/store';
import {
  addDays,
  dayLabel,
  dayNum,
  dayShort,
  daysBetween,
  fmtRange,
  isPast,
  isoWeek,
  mondayOf,
  nowMinutes,
  rangeLabel,
  snap,
  today,
  weekDays,
  fmtHM,
} from '../../model/time';
import { Block, TipKey, countsInWeek } from '../../model/types';
import { C, HIT, ROUTINE_COLORS, themed } from '../theme';
import { openSheet, say, useUI } from '../uiStore';
import { Gauges } from './Gauges';
import { GridBlock, blockName } from './GridBlock';
import { useSharedBlocks } from '../../multi/hooks';
import { lanes } from '../../multi/shared';
import { InviteSheet, openShared } from '../multi/SessionSheets';
import { DayList } from './DayList';
import { AddChoice, BlockSheet, CopySheet, DayMenu, Review, RoutinePicker, WeekMenu, proposalFor } from './sheets';
import { HOLD_MS, WheelKey, hitItem, itemsFor, useWheel, wheelLayout } from './wheel';

const GUTTER = 40;
// Doigt immobile 0,8 s au total sur un bloc pour ouvrir la roue (170 ms d'activation + ce délai).
const WHEEL_DELAY = 630;
const HOUR_PX: Record<number, number> = { 7: 44, 3: 56, 1: 72 };
type Span = 1 | 3 | 7;

const tick = (kind: 'light' | 'medium' | 'select') => {
  if (kind === 'select') Haptics.selectionAsync().catch(() => {});
  else Haptics.impactAsync(kind === 'light' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
};

/** Retient qu'un geste a été fait une fois : son aide ne s'affiche plus. */
function learn(k: TipKey) {
  const { settings, setSettings } = useStore.getState();
  if (!settings.tips?.[k]) setSettings({ tips: { ...settings.tips, [k]: true } });
}

/** Au tout premier bloc posé, une bulle apprend à l'étirer et à le déplacer. */
function firstBlockTip() {
  if (useStore.getState().settings.tips?.firstBlock) return;
  learn('firstBlock');
  setTimeout(() => say('Astuce : tire le haut ou le bas d’un bloc pour changer sa durée, glisse-le pour le déplacer.'), 1400);
}

/** L'aide suit la couche choisie : on pose des séances ou des indisponibilités. */
const helpFor = (off: boolean): { k: TipKey; text: string }[] => [
  { k: 'tap', text: off ? 'Touche une case vide pour bloquer une heure' : 'Touche une case vide pour poser une séance' },
  { k: 'draw', text: off ? 'Glisse pour dessiner toute la plage' : 'Glisse sur une case vide pour la dessiner' },
  { k: 'wheel', text: 'Garde le doigt sur un bloc pour ses actions' },
  ...(off ? [] : [{ k: 'gauge' as TipKey, text: 'Touche une jauge pour choisir la routine posée' }]),
];

export function WeekScreen() {
  const blocks = useStore((s) => s.blocks);
  const routines = useStore((s) => s.routines);
  const settings = useStore((s) => s.settings);
  useStore((s) => s.weekTemplates);
  const [start, setStart] = useState(() => mondayOf(today()));
  const [span, setSpan] = useState<Span>(7);
  // Vue liste du jour : une seule journée (span 1), ligne par ligne.
  const [list, setList] = useState(false);
  const [layer, setLayer] = useState<'routine' | 'off'>('routine');
  const lastRoutineId = useStore((s) => s.settings.lastRoutineId);
  const [copyFrom, setCopyFrom] = useState<Block | null>(null);
  const [preview, setPreview] = useState<Block | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  // Jauges repliées : le choix est gardé d'une ouverture à l'autre, pour laisser la place à la grille.
  const gCollapsed = !!settings.gaugesFolded;
  const setGCollapsed = (v: boolean) => useStore.getState().setSettings({ gaugesFolded: v });
  const [gridW, setGridW] = useState(0);
  const [nowMin, setNowMin] = useState(nowMinutes());
  const wheelOpen = useWheel((w) => !!w.block);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  const viewportRef = useRef<React.ComponentRef<typeof View>>(null);

  const dates = useMemo(
    () => (span === 7 ? weekDays(mondayOf(start)) : Array.from({ length: span }, (_, i) => addDays(start, i))),
    [start, span],
  );
  const monday = mondayOf(dates[0]);
  const hourPx = HOUR_PX[span];
  const colW = Math.max(1, (gridW - GUTTER - 6) / span);
  const activeRoutines = routines.filter((r) => !r.archived);
  const drawRoutine = activeRoutines.find((r) => r.id === lastRoutineId) || activeRoutines[0] || null;
  const setSelR = (id: string) => useStore.getState().setSettings({ lastRoutineId: id });

  // Blocs tels qu'ils seraient si on lâchait maintenant : la grille et les jauges suivent le doigt.
  const live = useMemo(() => (preview ? placeBlock(blocks, preview) : blocks), [blocks, preview]);
  // Séances partagées (version 2) : calculées depuis le serveur, affichées par-dessus la semaine perso.
  const sharedB = useSharedBlocks();
  const withShared = useMemo(() => (sharedB.length ? [...live, ...sharedB] : live), [live, sharedB]);
  const shown = useMemo(() => {
    const ds = new Set(dates);
    // Ordre stable (couche, puis identifiant) : un bloc qu'on déplace garde sa place
    // dans l'arbre de vues, ce qui évite d'interrompre le geste en cours.
    return withShared
      .filter((b) => ds.has(b.date))
      .sort((a, b) => (a.kind === 'off' ? 0 : 1) - (b.kind === 'off' ? 0 : 1) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }, [withShared, dates]);
  const lane = useMemo(() => lanes(shown), [shown]);
  const gaugeValues = useMemo(() => gauges(routines, withShared.filter(countsInWeek), weekDays(monday)), [routines, withShared, monday]);

  // Semaine suivante pré-remplie depuis la semaine type, en proposition.
  const diff = daysBetween(mondayOf(today()), monday);
  const weekSet = new Set(weekDays(monday));
  const proposal =
    span === 7 && (diff === 7 || diff === 14) && !blocks.some((b) => weekSet.has(b.date)) && !settings.dismissedProposals.includes(monday)
      ? proposalFor(monday)
      : null;
  const prevMon = addDays(monday, -7);
  const needReview =
    !!proposal &&
    !settings.reviewedWeeks.includes(prevMon) &&
    blocks.some((b) => weekDays(prevMon).includes(b.date) && b.kind !== 'off' && isPast(b.date, b.end));

  useEffect(() => {
    if (!wheelOpen) setSelId(null);
  }, [wheelOpen]);

  // Avec le lecteur d'écran, la semaine s'ouvre en vue liste du jour : tout s'y fait sans geste.
  useEffect(() => {
    const toList = (on: boolean) => {
      if (!on) return;
      setList(true);
      setSpan(1);
      setStart((st0) => (weekDays(mondayOf(st0)).includes(today()) ? today() : st0));
    };
    screenReaderOn().then(toList);
    if (Platform.OS === 'web') return;
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', toList);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNowMin(nowMinutes()), 30000);
    return () => clearInterval(t);
  }, []);

  // Ouvre la journée à l'heure actuelle (ou à 7 h), une fois la grille mesurée.
  useEffect(() => {
    if (!gridW) return;
    const y = dates.includes(today()) ? Math.max(0, (nowMin / 60 - 1.5) * hourPx) : 7 * hourPx;
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y, animated: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridW, span, dates[0]]);

  /* ----- Actions (roue, accessibilité) ----- */

  const act = (k: WheelKey, id: string) => {
    const { blocks: all, commit } = useStore.getState();
    const b = all.find((x) => x.id === id);
    const W = useWheel.getState();
    if (!b) return W.close();
    const keepOpen = W.tapMode && (k === 'm15' || k === 'p15');
    if (!keepOpen) {
      W.close();
      setSelId(null);
    }
    const replace = (nb: Block) => commit(placeBlock(all.filter((x) => x.id !== b.id), nb));
    switch (k) {
      case 'm15':
      case 'p15': {
        if (isLocked(b)) return say('Verrouillé : déverrouille-le d’abord');
        const end = b.end + (k === 'p15' ? 15 : -15);
        if (end - b.start < 15) return say('Durée minimale : 15 min');
        if (end > 1440) return say('La journée s\'arrête à minuit');
        replace({ ...b, end });
        if (keepOpen) useWheel.setState({ block: { ...W.block!, end } });
        return say(`${k === 'p15' ? '+' : '−'} 15 min · ${fmtRange(b.start, end)}`);
      }
      case 'edit':
        return openSheet(<BlockSheet blockId={b.id} />);
      case 'dup':
        if (list) return openSheet(<CopySheet blockId={b.id} />);
        setCopyFrom(b);
        return say('Touche les jours où copier, puis OK');
      case 'proj':
        return openSheet(<RoutinePicker blockId={b.id} />);
      case 'inv':
        return openSheet(<InviteSheet blockId={b.id} />);
      case 'lock':
        commit(all.map((x) => (x.id === b.id ? { ...x, locked: !isLocked(x) } : x)));
        return say(isLocked(b) ? 'Déverrouillé' : 'Verrouillé');
      case 'del':
        if (isLocked(b)) return say('Verrouillé : déverrouille-le pour le supprimer');
        commit(all.filter((x) => x.id !== b.id));
        return say('Bloc supprimé · Annuler pour le récupérer');
      case 'done':
        commit(all.map((x) => (x.id === b.id ? { ...x, skipped: false } : x)));
        return say('Fait');
      case 'skip':
        commit(all.map((x) => (x.id === b.id ? { ...x, skipped: true } : x)));
        return say('Pas fait cette fois · sorti de la jauge');
    }
  };

  const a11yAction = (b: Block, name: string) => {
    if (b.shared || b.ask) return openShared(b);
    const { blocks: all, commit } = useStore.getState();
    const move = (ds: number, de: number) => {
      if (isLocked(b)) return say('Verrouillé : déverrouille-le d’abord');
      const nb = { ...b, start: b.start + ds, end: b.end + de };
      if (nb.start < 0 || nb.end > 1440 || nb.end - nb.start < 15) return;
      commit(placeBlock(all.filter((x) => x.id !== b.id), nb));
      say(`${blockName(nb, routines)}, ${fmtRange(nb.start, nb.end)}`);
    };
    if (name === 'activate') openSheet(<BlockSheet blockId={b.id} />);
    else if (name === 'later') move(15, 15);
    else if (name === 'earlier') move(-15, -15);
    else if (name === 'longer') move(0, 15);
    else if (name === 'shorter') move(0, -15);
    else if (name === 'dup') openSheet(<CopySheet blockId={b.id} />);
    else if (name === 'done') act('done', b.id);
    else if (name === 'skip') act('skip', b.id);
    else if (name === 'lock') act('lock', b.id);
    else if (name === 'delete') act('del', b.id);
  };

  /* ----- Gestes ----- */

  // Déclarés avant les gestes : leurs rappels capturent ces références.
  const zoomRef = useRef<(dir: number) => void>(() => {});
  const goRef = useRef<(dir: number) => void>(() => {});

  const st = useRef({ dates, hourPx, colW, layer, drawRoutine, copyFrom, routines, act, sharedB, lane });
  st.current = { dates, hourPx, colW, layer, drawRoutine, copyFrom, routines, act, sharedB, lane };

  const gs = useRef<{
    mode: 'none' | 'pending' | 'move' | 'draw' | 'rtop' | 'rbot' | 'wheel';
    target: Block | null;
    cur: Block | null;
    x0: number;
    y0: number;
    grab: number;
    timer: ReturnType<typeof setTimeout> | null;
    origin: { x: number; y: number };
    holdTimer: ReturnType<typeof setInterval> | null;
    fired: boolean;
  }>({ mode: 'none', target: null, cur: null, x0: 0, y0: 0, grab: 0, timer: null, origin: { x: 0, y: 0 }, holdTimer: null, fired: false });

  const gesture = useMemo(() => {
    // État partagé par les rappels du geste : un objet (et non des variables),
    // car chaque rappel peut recevoir sa propre copie des variables capturées.
    const v = gs.current;

    const S = () => st.current;
    const minuteAt = (y: number) => (y / S().hourPx) * 60;
    const colAt = (x: number) => Math.max(0, Math.min(S().dates.length - 1, Math.floor((x - GUTTER) / S().colW)));
    const hit = (x: number, y: number): Block | null => {
      if (x < GUTTER) return null;
      const c = Math.floor((x - GUTTER) / S().colW);
      if (c < 0 || c >= S().dates.length) return null;
      const date = S().dates[c];
      const m = minuteAt(y);
      // Seule la couche choisie répond : les indisponibilités se gèrent dans l'onglet Indispo.,
      // les séances et les ponctuels dans l'onglet Routines.
      const off = S().layer === 'off';
      const list = [...useStore.getState().blocks, ...(off ? [] : S().sharedB)].filter(
        (b) => b.date === date && b.start <= m && b.end > m && (b.kind === 'off') === off,
      );
      if (list.length > 1) {
        // Deux blocs côte à côte (un horaire proposé et ce qu'il chevauche) : la moitié touchée décide.
        const right = x - GUTTER - c * S().colW > S().colW / 2;
        const side = list.filter((b) => S().lane[b.id] === (right ? 'r' : 'l'));
        if (side.length) return side[side.length - 1];
      }
      return list.length ? list[list.length - 1] : null;
    };
    // La routine du dernier bloc posé devient celle du prochain.
    const remember = (b: Block) => {
      if (b.routineId && b.kind === 'session') useStore.getState().setSettings({ lastRoutineId: b.routineId });
      firstBlockTip();
    };
    const clearHold = () => {
      if (v.holdTimer) clearInterval(v.holdTimer);
      v.holdTimer = null;
      useWheel.setState({ ring: 0 });
    };
    const setCur = (b: Block | null) => {
      v.cur = b;
      setPreview(b);
    };

    const openWheel = (b: Block, ax: number, ay: number) => {
      v.mode = 'wheel';
      v.origin = { x: ax, y: ay };
      setSelId(b.id);
      tick('medium');
      const items = itemsFor(b, isPast(b.date, b.end));
      useWheel.getState().open({ ...b, title: blockName(b, S().routines) }, items, (k, bb) => S().act(k, bb.id));
      learn('wheel');
      // Le bloc reste visible au-dessus de la roue : la grille défile si besoin.
      viewportRef.current?.measureInWindow((_x, vy) => {
        const { root } = useUI.getState();
        const bottom = vy + (b.end / 60) * S().hourPx - scrollY.current;
        const wheelTop = root.y + wheelLayout(items.length).top;
        if (bottom > wheelTop - 12) scrollRef.current?.scrollTo({ y: scrollY.current + bottom - wheelTop + 24, animated: true });
      });
    };

    const endWheel = (ax: number, ay: number) => {
      const w = useWheel.getState();
      v.mode = 'none';
      if (v.fired) return;
      clearHold();
      const moved = Math.hypot(ax - v.origin.x, ay - v.origin.y);
      const item = w.items.find((i) => i.key === w.hover);
      if (item && !item.hold && v.target) S().act(item.key, v.target.id);
      else if (moved < 14) useWheel.setState({ tapMode: true, hover: null, finger: null });
      else {
        w.close();
        setSelId(null);
      }
    };

    const tapAt = (x: number, y: number) => {
      const s = S();
      if (x < GUTTER) return;
      const { blocks: all, commit } = useStore.getState();
      const date = s.dates[colAt(x)];
      const b = hit(x, y);
      if (s.copyFrom) {
        const src = s.copyFrom;
        if (b && b.id === src.id) return;
        const nb: Block = { ...src, id: uid(), date, locked: undefined, skipped: false };
        commit(placeBlock(all, nb));
        tick('light');
        return say(`Copié sur ${dayLabel(date)}`);
      }
      if (b?.shared || b?.ask) return openShared(b);
      if (b) return openSheet(<BlockSheet blockId={b.id} />);
      const m = Math.floor(minuteAt(y) / 15) * 15;
      const r = s.layer === 'off' ? null : s.drawRoutine;
      const dur = s.layer === 'off' ? 60 : defaultDuration(r);
      const nb: Block = {
        id: uid(),
        date,
        start: Math.min(m, 1440 - 15),
        end: Math.min(1440, m + dur),
        kind: s.layer === 'off' ? 'off' : r ? 'session' : 'event',
        routineId: r?.id ?? null,
        title: !r && s.layer !== 'off' ? 'Événement' : undefined,
      };
      const rep = placeReport(all, nb);
      if (rep === 'none') return say('Pas de place : un ponctuel occupe ce créneau');
      commit(placeBlock(all, nb));
      learn('tap');
      remember(nb);
      tick('light');
      say(rep === 'cut' ? `${blockName(nb, s.routines)} posé autour du ponctuel` : `${blockName(nb, s.routines)} · ${fmtRange(nb.start, nb.end)}`);
    };

    const pan = Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      .activateAfterLongPress(170)
      .onStart((e) => {
        v.fired = false;
        v.x0 = e.x;
        v.y0 = e.y;
        v.target = hit(e.x, e.y);
        v.cur = null;
        const s = S();
        if (s.copyFrom) {
          v.mode = 'none';
          return;
        }
        if (v.target?.shared) {
          // Une séance partagée se modifie depuis sa fiche : le changement devient une proposition.
          v.mode = 'none';
          return say('Séance partagée : touche-la pour proposer un autre horaire');
        }
        if (v.target?.ask) {
          v.mode = 'none';
          return say('Proposition d’un ami : touche-la pour l’accepter ou la refuser');
        }
        if (v.target) {
          const top = (v.target.start / 60) * s.hourPx;
          const bot = (v.target.end / 60) * s.hourPx;
          const h = bot - top;
          const edge = Math.min(20, h / 4); // la bande tactile des poignées
          if (!isLocked(v.target) && h >= 24 && e.y - top < edge) v.mode = 'rtop';
          else if (!isLocked(v.target) && h >= 16 && bot - e.y < edge + 2) v.mode = 'rbot';
          else {
            v.mode = 'pending';
            v.grab = minuteAt(e.y) - v.target.start;
            const t = v.target;
            const ax = e.absoluteX;
            const ay = e.absoluteY;
            v.timer = setTimeout(() => v.mode === 'pending' && openWheel(t, ax, ay), WHEEL_DELAY);
          }
          if (v.mode === 'rtop' || v.mode === 'rbot') {
            setSelId(v.target.id);
            tick('light');
          }
        } else v.mode = 'pending';
      })
      .onUpdate((e) => {
        const s = S();
        if (v.mode === 'wheel') {
          const { root } = useUI.getState();
          const fx = e.absoluteX - root.x;
          const fy = e.absoluteY - root.y;
          const w = useWheel.getState();
          const k = hitItem(w.items, fx, fy);
          if (k !== w.hover) {
            clearHold();
            useWheel.setState({ hover: k });
            if (k) {
              tick('select');
              const it = w.items.find((i) => i.key === k);
              if (it?.hold) {
                const t0 = Date.now();
                v.holdTimer = setInterval(() => {
                  const p = (Date.now() - t0) / HOLD_MS;
                  if (p >= 1) {
                    clearHold();
                    v.fired = true;
                    v.mode = 'none';
                    tick('medium');
                    if (v.target) S().act(k, v.target.id);
                  } else useWheel.setState({ ring: p });
                }, 30);
              }
            }
          }
          useWheel.setState({ finger: { x: fx, y: fy } });
          return;
        }
        if (v.mode === 'pending' && Math.hypot(e.x - v.x0, e.y - v.y0) > 8) {
          if (v.timer) clearTimeout(v.timer);
          if (v.target) {
            if (isLocked(v.target)) {
              v.mode = 'none';
              return say(v.target.kind === 'event' ? 'Ponctuel verrouillé : déverrouille-le pour le déplacer' : 'Plage verrouillée : déverrouille-la pour la déplacer');
            }
            v.mode = 'move';
            setSelId(v.target.id);
          } else v.mode = 'draw';
        }
        if (v.mode === 'move' && v.target) {
          const dur = v.target.end - v.target.start;
          const st0 = Math.max(0, Math.min(1440 - dur, snap(minuteAt(e.y) - v.grab)));
          setCur({ ...v.target, date: s.dates[colAt(e.x)], start: st0, end: st0 + dur });
        } else if (v.mode === 'draw') {
          const a = Math.floor(minuteAt(v.y0) / 15) * 15;
          const m = minuteAt(e.y);
          const startM = m >= a ? a : Math.max(0, Math.floor(m / 15) * 15);
          const endM = m >= a ? Math.min(1440, Math.max(a + 15, Math.ceil(m / 15) * 15)) : a + 15;
          const r = s.layer === 'off' ? null : s.drawRoutine;
          setCur({
            id: v.cur?.id || uid(),
            date: s.dates[colAt(v.x0)],
            start: startM,
            end: endM,
            kind: s.layer === 'off' ? 'off' : r ? 'session' : 'event',
            routineId: r?.id ?? null,
            title: !r && s.layer !== 'off' ? 'Événement' : undefined,
          });
        } else if (v.mode === 'rtop' && v.target) {
          setCur({ ...v.target, start: Math.max(0, Math.min(v.target.end - 15, snap(minuteAt(e.y)))) });
        } else if (v.mode === 'rbot' && v.target) {
          setCur({ ...v.target, end: Math.min(1440, Math.max(v.target.start + 15, snap(minuteAt(e.y)))) });
        }
      })
      .onEnd((e) => {
        if (v.timer) clearTimeout(v.timer);
        const s = S();
        if (v.mode === 'wheel') return endWheel(e.absoluteX, e.absoluteY);
        if (v.mode === 'pending') {
          v.mode = 'none';
          return tapAt(v.x0, v.y0);
        }
        const c = v.cur;
        const t = v.target;
        setCur(null);
        setSelId(null);
        const { blocks: all, commit } = useStore.getState();
        if (!c) return;
        if (v.mode === 'draw') {
          const rep = placeReport(all, c);
          if (rep === 'none') say('Pas de place : un ponctuel occupe ce créneau');
          else {
            commit(placeBlock(all, { ...c, id: uid() }));
            learn('draw');
            remember(c);
            tick('light');
            say(rep === 'cut' ? `${blockName(c, s.routines)} posé autour du ponctuel` : `${blockName(c, s.routines)} · ${fmtRange(c.start, c.end)}`);
          }
        } else if (t && (c.date !== t.date || c.start !== t.start || c.end !== t.end)) {
          const rest = all.filter((x) => x.id !== t.id);
          const rep = placeReport(rest, c);
          if (rep === 'none') say('Pas de place : un ponctuel occupe ce créneau');
          else {
            commit(placeBlock(rest, c));
            learn(v.mode === 'move' ? 'move' : 'resize');
            tick('light');
            say(
              rep === 'cut'
                ? 'Coupé autour du ponctuel'
                : v.mode === 'move'
                  ? `Déplacé : ${dayShort(c.date).toLowerCase()}. ${fmtRange(c.start, c.end)}`
                  : fmtRange(c.start, c.end),
            );
          }
        }
        v.mode = 'none';
      })
      .onFinalize((e) => {
        if (v.timer) clearTimeout(v.timer);
        // Selon la plateforme, le lâcher peut n'arriver qu'ici.
        if (v.mode === 'wheel') endWheel(e.absoluteX, e.absoluteY);
        else if (v.cur) setCur(null);
      });

    const tap = Gesture.Tap()
      .runOnJS(true)
      .maxDuration(260)
      .onEnd((e, ok) => {
        if (ok) tapAt(e.x, e.y);
      });

    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onEnd((e) => {
        if (e.scale > 1.2) zoomRef.current(1);
        else if (e.scale < 0.83) zoomRef.current(-1);
      });

    return Gesture.Simultaneous(pinch, Gesture.Race(pan, tap));
  }, []);

  /* ----- Zoom et navigation ----- */

  const setZoom = (n: Span | 'list') => {
    if (n === 'list' ? list : n === span && !list) return;
    useWheel.getState().close();
    setCopyFrom(null);
    // On garde le jour affiché si on en regarde déjà un seul ; sinon aujourd'hui, ou le premier jour.
    const day = span === 1 ? dates[0] : dates.includes(today()) ? today() : dates[0];
    setStart(n === 7 ? mondayOf(dates[0]) : day);
    setList(n === 'list');
    setSpan(n === 'list' ? 1 : n);
    say(n === 'list' ? `Vue liste, ${dayLabel(day)}` : n === 7 ? 'Vue semaine' : n === 3 ? 'Vue 3 jours' : 'Vue jour');
  };
  zoomRef.current = (dir: number) => setZoom(dir > 0 ? (span === 7 ? 3 : 1) : span === 1 ? 3 : 7);

  const go = (dir: number) => {
    const nx = addDays(span === 7 ? monday : start, dir * span);
    setStart(nx);
    if (list) say(dayLabel(nx));
  };
  const fling = useMemo(
    () =>
      Gesture.Race(
        Gesture.Fling().runOnJS(true).direction(Directions.LEFT).onEnd(() => goRef.current(1)),
        Gesture.Fling().runOnJS(true).direction(Directions.RIGHT).onEnd(() => goRef.current(-1)),
      ),
    [],
  );
  goRef.current = go;

  const undo = () => say(useStore.getState().undo() ? 'Annulé' : 'Rien à annuler');
  const redo = () => say(useStore.getState().redo() ? 'Rétabli' : 'Rien à rétablir');

  // Pose un bloc et ouvre sa fiche. Une séance prend la routine donnée, un ponctuel naît verrouillé.
  const create = (date: string, from: number, to: number, kind: Block['kind'], routineId: string | null) => {
    const r = kind === 'session' ? routines.find((x) => x.id === routineId) ?? null : null;
    const dur = kind === 'off' ? 60 : kind === 'event' ? 60 : defaultDuration(r);
    const nb: Block = {
      id: uid(),
      date,
      start: from,
      end: Math.min(to, from + dur),
      kind,
      routineId: r?.id ?? null,
      title: kind === 'event' ? 'Événement' : undefined,
    };
    const { blocks: all, commit } = useStore.getState();
    const rep = placeReport(all, nb);
    if (rep === 'none') return say('Pas de place : un ponctuel occupe ce créneau');
    commit(placeBlock(all, nb));
    if (r) useStore.getState().setSettings({ lastRoutineId: r.id });
    say(`${blockName(nb, routines)} ajouté, ${fmtRange(nb.start, nb.end)}`);
    openSheet(<BlockSheet blockId={nb.id} fresh />);
  };

  // Ajouter dans la couche choisie : directement une indisponibilité dans l'onglet Indispo. ;
  // dans l'onglet Routines, le choix entre une séance et un ponctuel.
  const addWhere = (date: string, from: number, to: number) => {
    if (layer === 'off') return create(date, from, to, 'off', null);
    openSheet(
      <AddChoice
        when={`${dayLabel(date)}, ${fmtHM(from)}`}
        routines={routines.filter((r) => !r.archived)}
        current={drawRoutine?.id ?? null}
        onSession={(id) => create(date, from, to, 'session', id)}
        onEvent={() => create(date, from, to, 'event', null)}
      />,
    );
  };

  const addAccessible = () => {
    // Ajout sans geste : à l'heure suivante, puis la fiche pour régler le reste.
    const date = dates.includes(today()) ? today() : dates[0];
    const startM = Math.min(23 * 60, (Math.floor(nowMinutes() / 60) + 1) * 60);
    addWhere(date, startM, 1440);
  };

  // Vue liste : ajouter dans un créneau libre, ou ouvrir la roue en mode « toucher ».
  const addInSlot = (from: number, to: number) => addWhere(dates[0], from, to);
  // Vue liste : toucher un bloc d'une autre couche fait passer sur son onglet.
  const toLayerOf = (b: Block) => {
    const want = b.kind === 'off' ? 'off' : 'routine';
    if (want !== layer) {
      setLayer(want);
      say(want === 'off' ? 'Onglet Indispo.' : 'Onglet Routines');
    }
  };
  const moreFor = (b: Block) => {
    if (b.shared || b.ask) return openShared(b);
    toLayerOf(b);
    useWheel.getState().open({ ...b, title: blockName(b, routines) }, itemsFor(b, isPast(b.date, b.end)), (k, bb) => st.current.act(k, bb.id));
    useWheel.setState({ tapMode: true });
  };

  const title = span === 7 ? `Semaine ${isoWeek(monday)}` : span === 3 ? '3 jours' : dayLabel(dates[0]).replace(/^./, (c) => c.toUpperCase());
  const isThisWeek = dates.includes(today());
  const tday = today();

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <GestureDetector gesture={fling}>
        <View style={s.header}>
          <Pressable onPress={() => go(-1)} style={s.navBtn} accessibilityRole="button" accessibilityLabel="Période précédente" hitSlop={4}>
            <Text style={s.navText}>‹</Text>
          </Pressable>
          <Pressable
            style={{ flex: 1 }}
            accessibilityRole="button"
            accessibilityLabel={`${title}, ${rangeLabel(dates[0], dates[dates.length - 1]).replace(/\.$/, '')}. Ouvrir le menu de la semaine`}
            onPress={() => openSheet(<WeekMenu monday={monday} onReview={() => openSheet(<Review monday={monday} />)} />)}
          >
            <Text style={s.title} numberOfLines={1}>
              {title} ▾
            </Text>
            <Text style={s.sub}>
              {rangeLabel(dates[0], dates[dates.length - 1])}
              {!isThisWeek ? '' : ' · cette semaine'}
            </Text>
          </Pressable>
          <Pressable onPress={() => go(1)} style={s.navBtn} accessibilityRole="button" accessibilityLabel="Période suivante" hitSlop={4}>
            <Text style={s.navText}>›</Text>
          </Pressable>
          {!isThisWeek ? (
            <Pressable onPress={() => setStart(span === 7 ? mondayOf(tday) : tday)} style={s.todayBtn} accessibilityRole="button" accessibilityLabel="Revenir à aujourd'hui">
              <Text style={s.todayText}>Auj.</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={undo} style={s.navBtn} accessibilityRole="button" accessibilityLabel="Annuler" hitSlop={4}>
            <Text style={s.undoText}>↶</Text>
          </Pressable>
          <Pressable onPress={redo} style={s.navBtn} accessibilityRole="button" accessibilityLabel="Rétablir" hitSlop={4}>
            <Text style={s.undoText}>↷</Text>
          </Pressable>
        </View>
      </GestureDetector>

      <View style={s.bar}>
        {copyFrom ? (
          <View style={s.banner}>
            <Text style={s.bannerText}>Touche les jours où copier « {blockName(copyFrom, routines)} »</Text>
            <Pressable style={s.bannerBtn} onPress={() => setCopyFrom(null)} accessibilityRole="button" accessibilityLabel="Terminer la copie">
              <Text style={s.bannerBtnText}>OK</Text>
            </Pressable>
          </View>
        ) : proposal ? (
          <View style={s.banner}>
            <Text style={s.bannerText} numberOfLines={2}>
              Proposée depuis « {proposal.name} »
            </Text>
            {needReview ? (
              <Pressable style={[s.bannerBtn, { backgroundColor: C.bannerAlt }]} onPress={() => openSheet(<Review monday={prevMon} />)} accessibilityRole="button" accessibilityLabel="Faire le point sur la semaine passée">
                <Text style={[s.bannerBtnText, { color: C.bannerInk }]}>Point</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={[s.bannerBtn, { backgroundColor: C.bannerAlt }]}
              onPress={() => useStore.getState().setSettings({ dismissedProposals: [...settings.dismissedProposals, monday] })}
              accessibilityRole="button"
              accessibilityLabel="Ne pas pré-remplir cette semaine"
            >
              <Text style={[s.bannerBtnText, { color: C.bannerInk }]}>Non</Text>
            </Pressable>
            <Pressable
              style={s.bannerBtn}
              accessibilityRole="button"
              accessibilityLabel="Valider la semaine proposée"
              onPress={() => {
                const { blocks: all, commit } = useStore.getState();
                let next = all;
                for (const g of proposal.ghosts) next = placeBlock(next, { ...g, id: uid() });
                commit(next);
                say(`Semaine ${isoWeek(monday)} validée`);
              }}
            >
              <Text style={s.bannerBtnText}>Valider</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <View style={s.seg} accessibilityRole="tablist">
              {(['routine', 'off'] as const).map((l) => (
                <Pressable
                  key={l}
                  onPress={() => setLayer(l)}
                  style={[s.segItem, layer === l && s.segOn]}
                  accessibilityRole="tab"
                  accessibilityLabel={l === 'routine' ? 'Couche routines' : 'Couche indisponibilités'}
                  accessibilityState={{ selected: layer === l }}
                >
                  <Text style={[s.segText, layer === l && { color: C.ink }]}>{l === 'routine' ? 'Routines' : 'Indispo.'}</Text>
                </Pressable>
              ))}
            </View>
            <View style={s.zoomSeg}>
              {([7, 3, 1, 'list'] as const).map((n) => {
                const on = n === 'list' ? list : !list && span === n;
                return (
                  <Pressable
                    key={n}
                    onPress={() => setZoom(n)}
                    style={[s.segItem, { paddingHorizontal: 2 }, on && s.segOn]}
                    accessibilityRole="button"
                    accessibilityLabel={n === 7 ? 'Vue semaine' : n === 3 ? 'Vue 3 jours' : n === 1 ? 'Vue jour' : 'Vue liste du jour'}
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[s.segText, on && { color: C.ink }]}>{n === 7 ? '7 j' : n === 3 ? '3 j' : n === 1 ? '1 j' : 'Liste'}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              onPress={addAccessible}
              style={s.addBtn}
              accessibilityRole="button"
              accessibilityLabel={layer === 'off' ? 'Ajouter une indisponibilité et ouvrir sa fiche' : `Ajouter une séance ${drawRoutine?.name ?? ''} et ouvrir sa fiche`}
            >
              <Text style={s.addText}>+</Text>
              {layer === 'routine' && drawRoutine ? (
                <View style={[s.addBadge, { backgroundColor: ROUTINE_COLORS[drawRoutine.color].main }]}>
                  <Text style={s.addBadgeText}>{drawRoutine.name.slice(0, 1).toUpperCase()}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        )}
      </View>

      {layer === 'routine' || copyFrom || proposal ? (
        <View style={s.gauges}>
          <Gauges
            values={gaugeValues}
            selected={drawRoutine?.id ?? null}
            onSelect={(id) => {
              setSelR(id);
              setLayer('routine');
              learn('gauge');
              const r = routines.find((x) => x.id === id);
              if (r) say(`Pose : ${r.name}`);
            }}
            collapsed={gCollapsed}
            onToggle={() => setGCollapsed(!gCollapsed)}
          />
        </View>
      ) : (
        <Text style={s.layerHint}>Indisponibilités : elles ne comptent dans aucune jauge. Repasse sur Routines pour poser séances et ponctuels.</Text>
      )}

      {!list && !copyFrom && !proposal && !settings.tips?.helpClosed && routines.length > 0 && helpFor(layer === 'off').some((h) => !settings.tips?.[h.k]) ? (
        <View style={s.help}>
          <View style={{ flex: 1 }} accessible accessibilityLabel={`Aide. ${helpFor(layer === 'off').filter((h) => !settings.tips?.[h.k]).map((h) => h.text).join('. ')}`}>
            {helpFor(layer === 'off')
              .filter((h) => !settings.tips?.[h.k])
              .map((h) => (
                <Text key={h.k} style={s.helpLine} numberOfLines={1}>
                  • {h.text}
                </Text>
              ))}
          </View>
          <Pressable onPress={() => learn('helpClosed')} hitSlop={6} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel="Fermer l’aide">
            <Text style={{ fontSize: 15, fontWeight: '800', color: C.ink3 }}>✕</Text>
          </Pressable>
        </View>
      ) : null}

      {list ? (
        <DayList
          date={dates[0]}
          blocks={withShared}
          routines={routines}
          isToday={dates[0] === tday}
          nowMin={nowMin}
          onOpen={(b) => {
            if (b.shared || b.ask) return openShared(b);
            toLayerOf(b);
            openSheet(<BlockSheet blockId={b.id} />);
          }}
          onMore={moreFor}
          onAdd={addInSlot}
          onA11yAction={a11yAction}
        />
      ) : (
        <>
        <View style={[s.dayHeads, { paddingLeft: GUTTER }]}>
          {dates.map((iso) => (
            <Pressable
              key={iso}
              style={{ width: colW, alignItems: 'center', paddingVertical: 4 }}
              onPress={() => openSheet(<DayMenu date={iso} />)}
              accessibilityRole="button"
              accessibilityLabel={`${dayLabel(iso)}, menu du jour`}
            >
              <Text style={[s.dayName, iso === tday && { color: C.now }]}>
                {dayShort(iso)} <Text style={s.dayCaret}>▾</Text>
              </Text>
              <View style={[s.dayNumWrap, iso === tday && { backgroundColor: C.now }]}>
                <Text style={[s.dayNum, iso === tday && { color: C.onNow }]}>{dayNum(iso)}</Text>
              </View>
            </Pressable>
          ))}
        </View>

        <View style={{ flex: 1 }} ref={viewportRef} collapsable={false} onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
          <ScrollView
            ref={scrollRef}
            scrollEnabled={!preview && !wheelOpen}
            onScroll={(e) => (scrollY.current = e.nativeEvent.contentOffset.y)}
            scrollEventThrottle={16}
          >
            <GestureDetector gesture={gesture}>
              <View style={{ height: 24 * hourPx + 8 }} collapsable={false}>
                {Array.from({ length: 25 }, (_, h) => (
                  <View key={h} pointerEvents="none" style={[s.hourLine, { top: h * hourPx }]}>
                    {h < 24 ? <Text style={s.hourText}>{h}h</Text> : null}
                  </View>
                ))}
                {dates.map((iso, i) => (
                  <View
                    key={iso}
                    pointerEvents="none"
                    style={[s.col, { left: GUTTER + i * colW, width: colW, height: 24 * hourPx }, iso === tday && { backgroundColor: C.todayTint }]}
                  />
                ))}
                {proposal
                  ? proposal.ghosts
                      .filter((g) => dates.includes(g.date))
                      .map((g) => (
                        <GridBlock
                          key={g.id}
                          b={g}
                          routines={routines}
                          ghost
                          left={GUTTER + dates.indexOf(g.date) * colW}
                          top={(g.start / 60) * hourPx}
                          width={colW}
                          height={((g.end - g.start) / 60) * hourPx}
                        />
                      ))
                  : null}
                {shown.map((b) => (
                  <GridBlock
                    key={b.id}
                    b={b}
                    routines={routines}
                    selected={b.id === selId || b.id === preview?.id}
                    inactive={(b.kind === 'off') !== (layer === 'off')}
                    left={GUTTER + dates.indexOf(b.date) * colW + (lane[b.id] === 'r' ? colW / 2 : 0)}
                    top={(b.start / 60) * hourPx}
                    width={lane[b.id] ? colW / 2 : colW}
                    height={((b.end - b.start) / 60) * hourPx}
                    onA11yAction={a11yAction}
                  />
                ))}
                {dates.includes(tday) ? (
                  <View
                    pointerEvents="none"
                    style={[s.now, { top: (nowMin / 60) * hourPx, left: GUTTER + dates.indexOf(tday) * colW - 4, width: colW + 4 }]}
                    accessible
                    accessibilityLabel={`Maintenant, ${fmtRange(nowMin - (nowMin % 15), nowMin - (nowMin % 15) + 15).split(' – ')[0]}`}
                  >
                    <View style={s.nowDot} />
                  </View>
                ) : null}
              </View>
            </GestureDetector>
          </ScrollView>
        </View>
        </>
      )}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingTop: 6, gap: 2 },
  navBtn: { width: 40, height: HIT, alignItems: 'center', justifyContent: 'center' },
  navText: { fontSize: 28, color: C.ink, fontWeight: '500', marginTop: -4 },
  undoText: { fontSize: 22, color: C.ink, fontWeight: '700' },
  todayBtn: { height: 34, paddingHorizontal: 10, borderRadius: 10, backgroundColor: C.soft, justifyContent: 'center' },
  todayText: { fontSize: 13, fontWeight: '800', color: C.ink },
  title: { fontSize: 21, fontWeight: '800', color: C.ink },
  sub: { fontSize: 13, color: C.ink2 },
  bar: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 6 },
  seg: { flex: 1, flexDirection: 'row', backgroundColor: C.seg, borderRadius: 11, padding: 3 },
  zoomSeg: { width: 156, flexDirection: 'row', backgroundColor: C.seg, borderRadius: 11, padding: 3 },
  segItem: { flex: 1, minHeight: 38, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.segOn },
  segText: { fontSize: 13, fontWeight: '800', color: C.ink2 },
  addBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  addBadge: {
    position: 'absolute',
    right: -4,
    top: -4,
    width: 18,
    height: 18,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBadgeText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  dayCaret: { fontSize: 10, color: C.ink3 },
  help: { marginHorizontal: 12, marginBottom: 4, backgroundColor: C.card, borderRadius: 12, paddingVertical: 5, paddingLeft: 12, paddingRight: 4, flexDirection: 'row', alignItems: 'flex-start', borderWidth: 1, borderColor: C.line },
  helpLine: { fontSize: 12.5, color: C.ink2, fontWeight: '600', lineHeight: 18 },
  addText: { color: C.onInk, fontSize: 24, fontWeight: '700', marginTop: -2 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.banner, borderRadius: 12, paddingLeft: 12, padding: 4, minHeight: 44 },
  bannerText: { flex: 1, color: C.bannerInk, fontWeight: '700', fontSize: 13 },
  bannerBtn: { backgroundColor: C.accent, borderRadius: 9, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  bannerBtnText: { color: C.onAccent, fontWeight: '900', fontSize: 13 },
  gauges: { paddingHorizontal: 8, paddingBottom: 4 },
  layerHint: { fontSize: 13, color: C.ink2, paddingHorizontal: 14, paddingBottom: 6 },
  dayHeads: { flexDirection: 'row', borderBottomWidth: 1, borderColor: C.line },
  dayName: { fontSize: 11, fontWeight: '800', color: C.ink2 },
  dayNumWrap: { minWidth: 24, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  dayNum: { fontSize: 13, fontWeight: '800', color: C.ink },
  hourLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: C.line },
  hourText: { position: 'absolute', left: 6, top: -1, fontSize: 11, color: C.ink3, fontWeight: '600' },
  col: { position: 'absolute', top: 0, borderLeftWidth: StyleSheet.hairlineWidth, borderColor: C.hourLine },
  now: { position: 'absolute', height: 2, backgroundColor: C.now },
  nowDot: { position: 'absolute', left: 0, top: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: C.now },
}));
