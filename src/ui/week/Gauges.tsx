// Jauges de la semaine affichée. Toucher une jauge choisit la routine à dessiner.
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GaugeValue } from '../../model/rules';
import { RoutineStarters } from '../screens/RoutinesScreen';
import { C, ROUTINE_COLORS, themed } from '../theme';

export function Gauges({
  values,
  selected,
  onSelect,
  collapsed,
  onToggle,
}: {
  values: GaugeValue[];
  selected: string | null;
  onSelect: (id: string) => void;
  collapsed: boolean;
  onToggle: () => void;
}) {
  if (!values.length) {
    return (
      <RoutineStarters title="Pour commencer, crée ta première routine" />
    );
  }
  if (collapsed) {
    return (
      <Pressable onPress={onToggle} style={s.thin} accessibilityRole="button" accessibilityLabel={`Jauges repliées. ${values.map((g) => g.a11y).join('. ')}. Déplier`}>
        {values.map((g) => {
          const col = ROUTINE_COLORS[g.routine.color];
          return (
            <View key={g.routine.id} style={s.thinTrack} accessible accessibilityLabel={g.a11y}>
              <View style={{ width: `${Math.min(1, g.planned / Math.max(g.target, 0.01)) * 100}%`, height: '100%', backgroundColor: col.main }} />
            </View>
          );
        })}
        <Text style={s.chev}>▾</Text>
      </Pressable>
    );
  }
  return (
    <View style={{ gap: 2 }}>
      {values.map((g) => {
        const col = ROUTINE_COLORS[g.routine.color];
        const on = selected === g.routine.id;
        const denom = Math.max(g.max, g.target, 0.01);
        return (
          <Pressable
            key={g.routine.id}
            onPress={() => onSelect(g.routine.id)}
            hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${g.a11y}${on ? ', routine choisie pour dessiner' : ', toucher pour dessiner avec cette routine'}`}
            style={[s.row, on && { backgroundColor: C.card, borderColor: col.main }]}
          >
            <View style={[s.initial, { backgroundColor: col.main }]}>
              <Text style={s.initialText}>{g.routine.name.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={s.nameCol}>
              <Text style={s.name} numberOfLines={1}>
                {g.routine.name}
              </Text>
              {on ? <Text style={[s.pose, { color: col.ink }]}>✎ pose</Text> : null}
            </View>
            <View style={s.track}>
              <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(1, g.planned / denom) * 100}%`, backgroundColor: col.main, opacity: 0.4 }} />
              <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(1, g.done / denom) * 100}%`, backgroundColor: col.main }} />
              {g.max > g.target ? <View style={[s.minMark, { left: `${(g.target / denom) * 100}%` }]} /> : null}
            </View>
            <Text style={[s.count, g.reached && { color: col.ink }]}>
              {g.label}
              {g.reached ? ' ✓' : ''}
            </Text>
          </Pressable>
        );
      })}
      <View style={s.foot}>
        {/* Légende des barres : foncé = fait, clair = prévu, trait = minimum. */}
        <View style={s.legend} accessible accessibilityLabel="Barre foncée : fait. Barre claire : prévu. Trait : minimum.">
          <View style={[s.sw, { backgroundColor: C.ink2 }]} />
          <Text style={s.legendText}>fait</Text>
          <View style={[s.sw, { backgroundColor: C.ink2, opacity: 0.35 }]} />
          <Text style={s.legendText}>prévu</Text>
          <View style={s.swMin} />
          <Text style={s.legendText}>minimum</Text>
        </View>
        <Pressable onPress={onToggle} hitSlop={10} accessibilityRole="button" accessibilityLabel="Replier les jauges" style={s.fold}>
          <Text style={s.foldText}>Replier ▴</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  empty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.hourLine, borderRadius: 12, padding: 10 },
  emptyText: { color: C.ink2, fontSize: 13, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34, paddingHorizontal: 8, borderRadius: 10, borderWidth: 2, borderColor: 'transparent' },
  initial: { width: 18, height: 18, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  initialText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  nameCol: { width: 68 },
  name: { fontSize: 13, fontWeight: '800', color: C.ink },
  pose: { fontSize: 10, fontWeight: '800', marginTop: -1 },
  foot: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, marginTop: 2 },
  legend: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  legendText: { fontSize: 11, color: C.ink3, fontWeight: '600', marginRight: 4 },
  sw: { width: 12, height: 6, borderRadius: 3 },
  swMin: { width: 2, height: 10, backgroundColor: C.ink },
  track: { flex: 1, height: 9, borderRadius: 5, backgroundColor: C.track, overflow: 'hidden' },
  minMark: { position: 'absolute', top: -2, bottom: -2, width: 2, backgroundColor: C.ink },
  count: { minWidth: 92, textAlign: 'right', fontSize: 12, fontWeight: '800', color: C.ink2 },
  fold: { alignSelf: 'flex-end', paddingHorizontal: 6 },
  foldText: { fontSize: 12, fontWeight: '700', color: C.ink3 },
  thin: { flexDirection: 'row', gap: 4, alignItems: 'center', minHeight: 28 },
  thinTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: C.track, overflow: 'hidden' },
  chev: { fontSize: 14, color: C.ink3, paddingHorizontal: 6 },
}));
