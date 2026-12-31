// Vue liste du jour : la même journée que la grille, ligne par ligne, dans l'ordre des heures.
// Elle sert à tout le monde, et surtout au lecteur d'écran : chaque bloc est une ligne
// avec ses actions, et chaque créneau libre propose d'ajouter un bloc, sans aucun geste.
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { isLocked } from '../../model/rules';
import { dayLabel, fmtDuration, fmtHM, isPast } from '../../model/time';
import { Block, Routine, countsInWeek } from '../../model/types';
import { C, EVENT_COLOR, HIT, ROUTINE_COLORS, themed } from '../theme';
import { A11Y_ACTIONS, blockName, spokenRange, spokenTime } from './GridBlock';

type Item =
  | { kind: 'block'; b: Block; at: number }
  | { kind: 'free'; start: number; end: number; at: number }
  | { kind: 'now'; at: number };

/** Créneaux de la journée qu'aucun bloc ne couvre, de minuit à minuit (15 min au moins). */
export function freeSlots(blocks: Block[]): { start: number; end: number }[] {
  const iv = blocks.map((b) => [b.start, b.end] as const).sort((a, b) => a[0] - b[0]);
  const out: { start: number; end: number }[] = [];
  let t = 0;
  for (const [s, e] of iv) {
    if (s - t >= 15) out.push({ start: t, end: s });
    t = Math.max(t, e);
  }
  if (1440 - t >= 15) out.push({ start: t, end: 1440 });
  return out;
}

const PAST_ACTIONS = [
  { name: 'done', label: 'Marquer comme fait' },
  { name: 'skip', label: 'Pas fait cette fois' },
];

export function DayList({
  date,
  blocks,
  routines,
  isToday,
  nowMin,
  onOpen,
  onMore,
  onAdd,
  onA11yAction,
}: {
  date: string;
  blocks: Block[];
  routines: Routine[];
  isToday: boolean;
  nowMin: number;
  onOpen: (b: Block) => void;
  onMore: (b: Block) => void;
  onAdd: (start: number, end: number) => void;
  onA11yAction: (b: Block, action: string) => void;
}) {
  const items = useMemo(() => {
    const day = blocks.filter((b) => b.date === date);
    const list: Item[] = [
      ...day.map((b) => ({ kind: 'block' as const, b, at: b.start })),
      // Aujourd'hui, le créneau libre qui contient l'heure actuelle est coupé en deux autour du repère.
      ...freeSlots(day.filter(countsInWeek)).flatMap((f) => {
        const cut = Math.ceil(nowMin / 15) * 15;
        const parts = isToday && f.start < cut && cut < f.end ? [{ start: f.start, end: cut }, { start: cut, end: f.end }] : [f];
        return parts.filter((p) => p.end - p.start >= 15).map((p) => ({ kind: 'free' as const, ...p, at: p.start }));
      }),
    ];
    if (isToday) list.push({ kind: 'now', at: nowMin });
    // À heure égale : le repère « maintenant » d'abord, puis les indisponibilités, puis les séances.
    const rank = (i: Item) => (i.kind === 'now' ? 0 : i.kind === 'free' ? 1 : i.b.kind === 'off' ? 2 : 3);
    return list.sort((a, b) => a.at - b.at || rank(a) - rank(b));
  }, [blocks, date, isToday, nowMin]);

  const count = items.filter((i) => i.kind === 'block').length;

  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Text style={s.summary} accessibilityRole="header">
        {count === 0 ? 'Rien de prévu ce jour-là' : count === 1 ? '1 bloc ce jour-là' : `${count} blocs ce jour-là`}
      </Text>
      {items.map((it) => {
        if (it.kind === 'now') {
          return (
            <View key="now" style={s.nowRow} accessible accessibilityLabel={`Maintenant, ${spokenTime(it.at)}`}>
              <View style={s.nowDot} />
              <Text style={s.nowText}>Maintenant · {fmtHM(it.at - (it.at % 5))}</Text>
              <View style={s.nowLine} />
            </View>
          );
        }
        if (it.kind === 'free') {
          return (
            <Pressable
              key={`free-${it.start}`}
              onPress={() => onAdd(it.start, it.end)}
              style={({ pressed }) => [s.free, pressed && { backgroundColor: C.soft }]}
              accessibilityRole="button"
              accessibilityLabel={`Libre ${spokenRange(it.start, it.end)}, ${fmtDuration(it.end - it.start)}. Ajouter un bloc ici`}
            >
              <Text style={s.time}>{fmtHM(it.start)}</Text>
              <Text style={s.freeText}>
                Libre jusqu’à {it.end >= 1440 ? 'minuit' : fmtHM(it.end)} · {fmtDuration(it.end - it.start)}
              </Text>
              <Text style={s.freeAdd}>+ Ajouter</Text>
            </Pressable>
          );
        }
        const b = it.b;
        const r = routines.find((x) => x.id === b.routineId);
        const col = b.kind === 'off' ? null : r ? ROUTINE_COLORS[r.color] : EVENT_COLOR;
        const past = isPast(b.date, b.end);
        const name = blockName(b, routines);
        const tags: string[] = [fmtDuration(b.end - b.start)];
        if (b.shared) {
          tags.push(b.shared.with.length ? `partagée avec ${b.shared.with.join(', ')}` : 'partagée');
          if (b.shared.pending) tags.push('en attente de réponses');
          if (b.shared.question) tags.push('? modification à valider');
          if (b.shared.open && b.shared.alt)
            tags.push(
              `${b.shared.role === 'proposed' ? `? proposé par ${b.shared.by}, actuel` : `? actuel, ${b.shared.by === 'toi' ? 'tu proposes' : `${b.shared.by} propose`}`} : ${dayLabel(b.shared.alt.date)} ${fmtHM(b.shared.alt.start)}–${fmtHM(b.shared.alt.end)}`,
            );
        } else if (b.ask) {
          tags.push(b.ask.move ? `? ${b.ask.by} propose de le déplacer ici (avant : ${dayLabel(b.ask.move.date)} ${fmtHM(b.ask.move.start)})` : `? proposé par ${b.ask.by}`);
        } else if (b.kind === 'event') tags.push('ponctuel');
        if (b.kind === 'off') tags.push('ne compte dans aucune jauge');
        if (b.kind !== 'off' && past) tags.push(b.skipped ? 'pas fait cette fois' : 'fait');
        if (isLocked(b) && !b.shared && !b.ask) tags.push('verrouillé');
        if (b.note) tags.push(`note : ${b.note}`);
        const sessionPast = past && b.kind !== 'off';
        return (
          <View key={b.id} style={[s.row, b.kind === 'off' && s.rowOff, b.skipped && { backgroundColor: C.skippedBg }, (b.ask || b.shared?.ghost) && s.rowAsk]}>
            <Pressable
              style={s.rowMain}
              onPress={() => onOpen(b)}
              accessibilityRole="button"
              accessibilityLabel={`${spokenRange(b.start, b.end)}, ${name}, ${tags.join(', ')}`}
              accessibilityHint="Ouvre la fiche. Autres actions dans le menu des actions."
              accessibilityActions={b.shared || b.ask ? [A11Y_ACTIONS[0]] : [...A11Y_ACTIONS, ...(sessionPast ? PAST_ACTIONS : [])]}
              onAccessibilityAction={(e) => onA11yAction(b, e.nativeEvent.actionName)}
            >
              <View style={s.times}>
                <Text style={s.time}>{fmtHM(b.start)}</Text>
                <Text style={s.timeEnd}>{fmtHM(b.end)}</Text>
              </View>
              <View style={[s.bar, { backgroundColor: b.skipped ? C.skippedBar : col ? col.main : C.offBorder }]} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {r ? (
                    <View style={[s.initial, { backgroundColor: col!.main }]}>
                      <Text style={s.initialText}>{r.name.slice(0, 1).toUpperCase()}</Text>
                    </View>
                  ) : null}
                  <Text style={[s.name, b.skipped && { color: C.skippedInk }]} numberOfLines={1}>
                    {name}
                    {b.ask || b.shared?.ghost ? '  ?' : b.shared ? '  ⇄' : isLocked(b) ? '  ⚿' : ''}
                  </Text>
                </View>
                <Text style={s.tags} numberOfLines={2}>
                  {tags.join(' · ')}
                </Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => onMore(b)}
              style={s.more}
              accessibilityRole="button"
              accessibilityLabel={`Actions pour ${name}, ${spokenRange(b.start, b.end)}`}
              hitSlop={4}
            >
              <Text style={s.moreText}>⋯</Text>
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    wrap: { padding: 12, gap: 8, paddingBottom: 32 },
    summary: { fontSize: 13, fontWeight: '800', color: C.ink2, paddingHorizontal: 4, paddingBottom: 2 },
    row: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 14, minHeight: 64 },
    rowOff: { backgroundColor: C.offBg, borderWidth: 1.5, borderColor: C.offBorder },
    rowAsk: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.ink3, opacity: 0.8 },
    rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingLeft: 12, minHeight: 64 },
    times: { width: 54 },
    time: { width: 54, fontSize: 15, fontWeight: '800', color: C.ink },
    timeEnd: { fontSize: 13, fontWeight: '600', color: C.ink3 },
    bar: { width: 5, alignSelf: 'stretch', borderRadius: 3 },
    initial: { width: 18, height: 18, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
    initialText: { color: '#fff', fontSize: 11, fontWeight: '900' },
    name: { flexShrink: 1, fontSize: 16, fontWeight: '800', color: C.ink },
    tags: { fontSize: 13, color: C.ink2, marginTop: 2 },
    more: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
    moreText: { fontSize: 24, fontWeight: '900', color: C.ink2, marginTop: -8 },
    free: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: HIT,
      paddingHorizontal: 12,
      borderRadius: 14,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: C.hourLine,
    },
    freeText: { flex: 1, fontSize: 14, color: C.ink2, fontWeight: '600' },
    freeAdd: { fontSize: 14, fontWeight: '800', color: C.ink },
    nowRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, minHeight: 28 },
    nowDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.now },
    nowText: { fontSize: 13, fontWeight: '800', color: C.now },
    nowLine: { flex: 1, height: 2, backgroundColor: C.now },
  }),
);
