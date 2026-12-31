// Un bloc de la grille : séance, événement ponctuel ou indisponibilité.
import { isLocked } from '../../model/rules';
import React, { memo } from 'react';
import { ImageBackground, StyleSheet, Text, View } from 'react-native';
import { dayLabel, fmtHM, fmtRange, isPast } from '../../model/time';
import { Block, Routine } from '../../model/types';
import { C, EVENT_COLOR, ROUTINE_COLORS, getScheme, themed } from '../theme';

const HATCH = { light: require('../../../assets/hatch.png'), dark: require('../../../assets/hatch-dark.png') };

export function blockName(b: Block, routines: Routine[]): string {
  if (b.kind === 'off') return 'Indisponible';
  if (b.shared) return b.title || 'Séance partagée';
  if (b.ask) return b.title || 'Proposition';
  const r = routines.find((x) => x.id === b.routineId);
  if (b.kind === 'event') return b.title || r?.name || 'Événement';
  return r?.name || b.title || 'Séance';
}

/** Heure dite par le lecteur d'écran : « 18 h 45 », « 9 h », « minuit ». */
export function spokenTime(min: number): string {
  if (min <= 0 || min >= 1440) return 'minuit';
  if (min === 720) return 'midi';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** « de 18 h à 19 h 45 » */
export const spokenRange = (start: number, end: number) => `de ${spokenTime(start)} à ${spokenTime(end)}`;

export function blockA11y(b: Block, routines: Routine[]): string {
  const parts = [blockName(b, routines), dayLabel(b.date), spokenRange(b.start, b.end)];
  if (b.kind === 'event') parts.push('événement ponctuel');
  if (b.shared) {
    parts.push(b.shared.with.length ? `séance partagée avec ${b.shared.with.join(', ')}` : 'séance partagée');
    if (b.shared.pending) parts.push('en attente de réponses');
    if (b.shared.question) parts.push('une modification attend ta réponse');
    if (b.shared.open && b.shared.alt) {
      const other = `${dayLabel(b.shared.alt.date)} ${spokenRange(b.shared.alt.start, b.shared.alt.end)}`;
      parts.push(
        b.shared.role === 'proposed'
          ? `horaire proposé par ${b.shared.by}, pas encore adopté par tous ; horaire actuel : ${other}`
          : `horaire actuel ; ${b.shared.by === 'toi' ? 'tu proposes' : `${b.shared.by} propose`} ${other}`,
      );
    }
  } else if (b.ask) {
    parts.push(b.ask.move ? `${b.ask.by} propose de déplacer ce bloc ici, au lieu de ${dayLabel(b.ask.move.date)} ${spokenRange(b.ask.move.start, b.ask.move.end)}` : `proposé par ${b.ask.by}, à accepter ou refuser`);
  } else if (isLocked(b)) parts.push('verrouillé');
  if (b.skipped) parts.push('pas fait cette fois');
  return parts.join(', ');
}

export const A11Y_ACTIONS = [
  { name: 'activate', label: 'Ouvrir la fiche' },
  { name: 'later', label: 'Décaler de 15 minutes plus tard' },
  { name: 'earlier', label: 'Décaler de 15 minutes plus tôt' },
  { name: 'longer', label: 'Allonger de 15 minutes' },
  { name: 'shorter', label: 'Raccourcir de 15 minutes' },
  { name: 'dup', label: 'Dupliquer' },
  { name: 'lock', label: 'Verrouiller ou déverrouiller' },
  { name: 'delete', label: 'Supprimer' },
];

interface Props {
  b: Block;
  routines: Routine[];
  left: number;
  top: number;
  width: number;
  height: number;
  selected?: boolean;
  ghost?: boolean;
  /** Bloc de l'autre couche : visible mais estompé, il ne répond pas aux gestes. */
  inactive?: boolean;
  onA11yAction?: (b: Block, action: string) => void;
}

function GridBlockImpl({ b, routines, left, top, width, height, selected, ghost: dragGhost, inactive, onA11yAction }: Props) {
  // Horaire proposé, pas encore adopté (séance partagée en cours de changement, ou proposition d'un ami) :
  // estompé et en pointillés, comme un aperçu, mais il s'ouvre au toucher.
  const proposed = !!b.ask || !!b.shared?.ghost;
  const ghost = dragGhost || proposed;
  const r = routines.find((x) => x.id === b.routineId);
  const col = r ? ROUTINE_COLORS[r.color] : EVENT_COLOR;
  const past = isPast(b.date, b.end);
  const name = blockName(b, routines);
  const small = height < 16;
  const a11y = {
    accessible: true,
    accessibilityLabel: blockA11y(b, routines),
    accessibilityActions: dragGhost ? [] : proposed || b.shared ? [A11Y_ACTIONS[0]] : A11Y_ACTIONS,
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => onA11yAction?.(b, e.nativeEvent.actionName),
  };
  const frame = {
    left: left + 1.5,
    top,
    width: width - 3,
    height: Math.max(height - 1, 7),
    ...(inactive ? { opacity: 0.45 } : null),
    // Invitation pas encore acceptée par quelqu'un d'autre : bloc estompé.
    ...(b.shared?.pending ? { opacity: 0.6 } : null),
  };
  const sel = selected ? { borderWidth: 2.5, borderColor: b.kind === 'off' ? C.ink : col.main } : null;

  // Une séance partagée ne s'étire pas au doigt : sa fiche propose l'horaire aux autres.
  const locked = isLocked(b) || !!b.shared || !!b.ask;
  // Poignées d'étirement : une barre en haut et en bas, plus marquée quand le bloc est sélectionné.
  // Pas de poignée sur un bloc verrouillé (il ne s'étire pas) ni sur un bloc trop petit.
  const grips = !locked && !ghost && !inactive && height >= 32 && width >= 24;
  const gripW = selected ? 26 : 18;
  const grip = (color: string, edge: 'top' | 'bottom', strong?: boolean) => (
    <View
      pointerEvents="none"
      style={[
        s.grip,
        edge === 'top' ? { top: 0 } : { bottom: 3 },
        { width: gripW, marginLeft: -gripW / 2, backgroundColor: color, opacity: selected || strong ? 1 : 0.7 },
      ]}
    />
  );
  // Coin bas droit : ⚿ si verrouillé, ✓ si la séance passée compte comme faite, ○ si « pas fait cette fois ».
  const asked = !!b.ask || !!b.shared?.question || !!b.shared?.open;
  const marks = `${asked ? '? ' : ''}${b.shared ? '⇄' : b.ask ? '' : locked ? '⚿' : ''}${past && b.kind !== 'off' && !ghost ? (b.skipped ? '○' : '✓') : ''}`.trim();
  const corner = (color: string) =>
    marks && width >= 18 && height >= 12 ? (
      <Text pointerEvents="none" style={[s.corner, { color }, height < 22 && { bottom: 0, fontSize: 9 }]}>
        {marks}
      </Text>
    ) : null;

  if (b.kind === 'off') {
    return (
      <View style={[s.base, frame, s.off, ghost && s.ghost, sel]} {...a11y}>
        <ImageBackground source={HATCH[getScheme()]} resizeMode="repeat" style={StyleSheet.absoluteFill} imageStyle={{ borderRadius: 5 }} />
        {grips ? grip(C.offBorder, 'top') : null}
        {grips ? grip(C.offBorder, 'bottom') : null}
        {corner(C.ink)}
      </View>
    );
  }

  if (b.skipped) {
    return (
      <View style={[s.base, frame, { backgroundColor: C.skippedBg }, sel]} {...a11y}>
        {!small ? (
          <Text style={[s.name, { color: C.skippedInk }]} numberOfLines={1}>
            {name}
          </Text>
        ) : null}
        {height >= 30 ? <Text style={[s.sub, { color: C.skippedInk }]}>pas fait</Text> : null}
        {grips ? grip(C.skippedBar, 'top', true) : null}
        {grips ? grip(C.skippedBar, 'bottom', true) : null}
        {corner(C.skippedInk)}
      </View>
    );
  }

  const isEvent = b.kind === 'event';
  return (
    <View
      style={[
        s.base,
        frame,
        small
          ? { backgroundColor: col.main }
          : { backgroundColor: isEvent ? C.eventBg : col.bg, borderTopWidth: 3, borderTopColor: col.main },
        isEvent && !small && { borderWidth: 1.5, borderColor: col.main },
        past && !selected && !inactive && { opacity: 0.82 },
        ghost && s.ghost,
        sel,
      ]}
      {...a11y}
    >
      {!small ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          {r && width > 64 ? (
            <View style={[s.initial, { backgroundColor: col.main }]}>
              <Text style={s.initialText}>{r.name.slice(0, 1).toUpperCase()}</Text>
            </View>
          ) : null}
          <Text style={[s.name, { color: col.ink, flexShrink: 1 }]} numberOfLines={1}>
            {name}
          </Text>
        </View>
      ) : null}
      {height >= 40 ? (
        <Text style={[s.sub, { color: col.ink }]} numberOfLines={1}>
          {proposed ? '? ' : ''}
          {width > 70 ? fmtRange(b.start, b.end) : fmtHM(b.start)}
        </Text>
      ) : null}
      {grips ? grip(small ? '#fff' : 'rgba(255,255,255,0.9)', 'top') : null}
      {grips ? grip(col.main, 'bottom') : null}
      {corner(small ? '#fff' : col.ink)}
    </View>
  );
}

export const GridBlock = memo(GridBlockImpl);

const s = themed(() => StyleSheet.create({
  base: { position: 'absolute', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 3, paddingTop: 2 },
  off: { backgroundColor: C.offBg, borderWidth: 1.5, borderColor: C.offBorder },
  ghost: { opacity: 0.45, borderStyle: 'dashed', borderWidth: 1.5, borderColor: C.ink3 },
  name: { fontSize: 11, fontWeight: '800', letterSpacing: -0.2 },
  sub: { fontSize: 10, fontWeight: '600', marginTop: 1 },
  initial: { width: 14, height: 14, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  initialText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  corner: { position: 'absolute', right: 3, bottom: 2, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  grip: { position: 'absolute', left: '50%', height: 3, borderRadius: 2 },
}));
