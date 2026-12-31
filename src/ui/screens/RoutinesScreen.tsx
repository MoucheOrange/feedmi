// Onglet Routines : ce qu'on veut caser chaque semaine.
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { uid } from '../../model/rules';
import { useStore } from '../../model/store';
import { fmtDuration, fmtHours } from '../../model/time';
import { AlertKind, ColorKey, Routine } from '../../model/types';
import { Btn, Chip, Field, Label, Row, Sheet, Stepper, confirm } from '../common/kit';
import { C, COLOR_KEYS, HIT, ROUTINE_COLORS, themed } from '../theme';
import { closeSheet, openSheet, say } from '../uiStore';

export const goalText = (r: Routine) =>
  r.goal.kind === 'hours'
    ? r.goal.min === r.goal.max
      ? `${fmtHours(r.goal.min)} h par semaine`
      : `${fmtHours(r.goal.min)} à ${fmtHours(r.goal.max)} h par semaine`
    : `${r.goal.count} séance${r.goal.count > 1 ? 's' : ''} de ${r.goal.minutes} min`;

/** Modèles pour démarrer en un toucher : ils se modifient ensuite comme n'importe quelle routine. */
const STARTERS: { name: string; color: ColorKey; goal: Routine['goal']; alert: AlertKind; hint: string }[] = [
  { name: 'Sport', color: 'blue', goal: { kind: 'hours', min: 4, max: 6 }, alert: 'notification', hint: '4 à 6 h' },
  { name: 'Lecture', color: 'violet', goal: { kind: 'sessions', count: 6, minutes: 15 }, alert: 'none', hint: '6 × 15 min' },
  { name: 'Musique', color: 'orange', goal: { kind: 'hours', min: 3, max: 5 }, alert: 'notification', hint: '3 à 5 h' },
  { name: 'Écriture', color: 'teal', goal: { kind: 'sessions', count: 4, minutes: 45 }, alert: 'notification', hint: '4 × 45 min' },
];

function addStarter(i: number) {
  const st = useStore.getState();
  const m = STARTERS[i];
  const used = new Set(st.routines.map((r) => r.color));
  const color = used.has(m.color) ? COLOR_KEYS.find((c) => !used.has(c)) || m.color : m.color;
  const r: Routine = { id: uid(), name: m.name, color, goal: m.goal, alert: m.alert, leadMin: 60, tasks: [] };
  st.saveRoutine(r);
  if (!st.settings.lastRoutineId) st.setSettings({ lastRoutineId: r.id });
  say(`Routine ${m.name} créée, ${goalText(r)}`);
}

/** Démarrage : « Créer ma première routine » et les modèles qui ne sont pas encore pris. */
export function RoutineStarters({ title }: { title?: string }) {
  const routines = useStore((s) => s.routines);
  const names = routines.map((r) => r.name.toLowerCase());
  const left = STARTERS.map((m, i) => ({ m, i })).filter(({ m }) => !names.includes(m.name.toLowerCase()));
  return (
    <View style={s.starters}>
      {title ? (
        <Text style={s.startTitle} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {left.length ? (
        <>
          <Text style={s.startLead}>Un modèle en un toucher, à ajuster ensuite :</Text>
          <Row wrap gap={6}>
            {left.map(({ m, i }) => (
              <Chip key={m.name} label={`+ ${m.name} · ${m.hint}`} a11y={`Ajouter la routine ${m.name}, ${m.hint}`} onPress={() => addStarter(i)} />
            ))}
          </Row>
        </>
      ) : null}
      <Btn label="Créer ma propre routine" kind="dark" onPress={() => openSheet(<RoutineEditor />)} />
    </View>
  );
}

/** Semaines et journées types : voir celles qui existent, choisir la semaine proposée, supprimer. */
function TemplatesSection() {
  const weeks = useStore((s) => s.weekTemplates);
  const days = useStore((s) => s.dayTemplates);
  const def = useStore((s) => s.settings.defaultWeekTemplateId);
  if (!weeks.length && !days.length) {
    return (
      <View style={{ gap: 6 }}>
        <Text style={s.section} accessibilityRole="header">
          Semaines et journées types
        </Text>
        <Text style={s.lead}>Aucune pour l’instant. Dans la semaine, touche le titre ▾ ou un jour ▾ pour en enregistrer une.</Text>
      </View>
    );
  }
  const del = (id: string, name: string) =>
    confirm(`Supprimer « ${name} » ?`, 'Les semaines déjà posées ne changent pas.', () => {
      useStore.getState().deleteTemplate(id);
      say(`${name} supprimée`);
    });
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.section} accessibilityRole="header">
        Semaines et journées types
      </Text>
      {weeks.length ? <Text style={s.lead}>La semaine par défaut est proposée pour les deux semaines à venir.</Text> : null}
      {weeks.map((t) => (
        <View key={t.id} style={s.tplRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.tplName}>{t.name}</Text>
            <Text style={s.tplSub}>
              Semaine · {t.days.reduce((n, d) => n + d.length, 0)} blocs{t.includesOff ? ', indisponibilités comprises' : ''}
            </Text>
          </View>
          <Chip
            label={def === t.id ? '★ Par défaut' : 'Par défaut'}
            a11y={def === t.id ? `${t.name}, semaine proposée par défaut` : `Proposer ${t.name} par défaut`}
            on={def === t.id}
            onPress={() => {
              useStore.getState().setSettings({ defaultWeekTemplateId: def === t.id ? null : t.id });
              say(def === t.id ? 'Plus de semaine proposée' : `${t.name} sera proposée`);
            }}
          />
          <Pressable onPress={() => del(t.id, t.name)} style={s.tplDel} accessibilityRole="button" accessibilityLabel={`Supprimer ${t.name}`}>
            <Text style={{ color: C.danger, fontSize: 18, fontWeight: '800' }}>✕</Text>
          </Pressable>
        </View>
      ))}
      {days.map((t) => (
        <View key={t.id} style={s.tplRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.tplName}>{t.name}</Text>
            <Text style={s.tplSub}>Journée · {t.blocks.length} blocs</Text>
          </View>
          <Pressable onPress={() => del(t.id, t.name)} style={s.tplDel} accessibilityRole="button" accessibilityLabel={`Supprimer ${t.name}`}>
            <Text style={{ color: C.danger, fontSize: 18, fontWeight: '800' }}>✕</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const ALERT_LABEL: Record<AlertKind, string> = { none: 'Aucune alerte', notification: 'Notification', alarm: 'Alarme' };

export function RoutinesScreen() {
  const routines = useStore((s) => s.routines);
  const active = routines.filter((r) => !r.archived);
  const archived = routines.filter((r) => r.archived);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 120 }}>
        <Text style={s.h1} accessibilityRole="header">
          Routines
        </Text>
        <Text style={s.lead}>Ce que tu veux caser chaque semaine, en heures ou en séances.</Text>
        {!active.length ? (
          <RoutineStarters title="Aucune routine pour l'instant" />
        ) : (
          <>
            {active.map((r) => (
              <RoutineCard key={r.id} r={r} />
            ))}
            <RoutineStarters title="Ajouter une routine" />
          </>
        )}
        {archived.length ? <Text style={[s.section, { marginTop: 12 }]}>Archivées</Text> : null}
        {archived.map((r) => (
          <RoutineCard key={r.id} r={r} />
        ))}
        <View style={{ height: 12 }} />
        <TemplatesSection />
      </ScrollView>
    </View>
  );
}

function RoutineCard({ r }: { r: Routine }) {
  const col = ROUTINE_COLORS[r.color];
  return (
    <Pressable
      onPress={() => openSheet(<RoutineEditor routine={r} />)}
      style={[s.card, r.archived && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={`${r.name}, ${goalText(r)}, ${ALERT_LABEL[r.alert]}. Modifier`}
    >
      <View style={[s.swatch, { backgroundColor: col.main }]}>
        <Text style={s.swatchText}>{r.name.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.cardTitle}>{r.name}</Text>
        <Text style={s.cardSub}>
          {goalText(r)} · {ALERT_LABEL[r.alert]}
          {r.tasks.length ? ` · ${r.tasks.length} tâche${r.tasks.length > 1 ? 's' : ''}` : ''}
        </Text>
      </View>
      <Text style={s.chev}>›</Text>
    </Pressable>
  );
}

export function RoutineEditor({ routine }: { routine?: Routine }) {
  const st = useStore.getState();
  const used = new Set(st.routines.map((r) => r.color));
  const [r, setR] = useState<Routine>(
    routine
      ? { ...routine, tasks: [...routine.tasks] }
      : {
          id: uid(),
          name: '',
          color: COLOR_KEYS.find((c) => !used.has(c)) || 'blue',
          goal: { kind: 'hours', min: 4, max: 6 },
          alert: 'notification',
          leadMin: 60,
          tasks: [],
        },
  );
  const [task, setTask] = useState('');
  const set = (p: Partial<Routine>) => setR({ ...r, ...p });
  const g = r.goal;

  const save = () => {
    if (!r.name.trim()) return say('Donne un nom à la routine');
    st.saveRoutine({ ...r, name: r.name.trim() });
    closeSheet();
    say(routine ? `${r.name} enregistrée` : `Routine ${r.name.trim()} créée`);
  };

  return (
    <Sheet
      title={routine ? 'Modifier la routine' : 'Nouvelle routine'}
      footer={
        <>
          <Btn label={routine ? 'Enregistrer' : 'Créer la routine'} onPress={save} />
          {routine ? (
            <Row>
              <Btn
                label={r.archived ? 'Réactiver' : 'Archiver'}
                kind="soft"
                style={{ flex: 1 }}
                onPress={() => {
                  st.saveRoutine({ ...r, archived: !r.archived });
                  closeSheet();
                  say(r.archived ? 'Routine réactivée' : 'Routine archivée : sa jauge disparaît, ses séances restent');
                }}
              />
              <Btn
                label="Supprimer"
                kind="danger"
                style={{ flex: 1 }}
                onPress={() =>
                  confirm('Supprimer la routine ?', 'Ses séances restent dans la grille, comme événements ponctuels.', () => {
                    st.deleteRoutine(r.id);
                    closeSheet();
                    say('Routine supprimée');
                  })
                }
              />
            </Row>
          ) : null}
        </>
      }
    >
      <Field label="Nom" value={r.name} onChange={(t) => set({ name: t })} placeholder="Ex. Sport" />
      <Label>Objectif</Label>
      <Row>
        <Chip label="Heures / semaine" on={g.kind === 'hours'} onPress={() => set({ goal: { kind: 'hours', min: 4, max: 6 } })} />
        <Chip label="Séances" on={g.kind === 'sessions'} onPress={() => set({ goal: { kind: 'sessions', count: 3, minutes: 60 } })} />
      </Row>
      {g.kind === 'hours' ? (
        <>
          <Stepper
            label="Minimum"
            value={`${fmtHours(g.min)} h`}
            a11yUnit="une demi-heure sur le minimum"
            onMinus={() => set({ goal: { ...g, min: Math.max(0.5, g.min - 0.5) } })}
            onPlus={() => set({ goal: { ...g, min: g.min + 0.5, max: Math.max(g.max, g.min + 0.5) } })}
          />
          <Stepper
            label="Maximum"
            value={`${fmtHours(g.max)} h`}
            a11yUnit="une demi-heure sur le maximum"
            onMinus={() => set({ goal: { ...g, max: Math.max(g.min, g.max - 0.5) } })}
            onPlus={() => set({ goal: { ...g, max: g.max + 0.5 } })}
          />
        </>
      ) : (
        <>
          <Stepper
            label="Nombre de séances"
            value={`${g.count}`}
            a11yUnit="une séance"
            onMinus={() => set({ goal: { ...g, count: Math.max(1, g.count - 1) } })}
            onPlus={() => set({ goal: { ...g, count: g.count + 1 } })}
          />
          <Label>Durée d’une séance</Label>
          <Row wrap>
            {[15, 30, 45, 60, 90, 120].map((m) => (
              <Chip key={m} label={fmtDuration(m)} on={g.minutes === m} onPress={() => set({ goal: { ...g, minutes: m } })} />
            ))}
          </Row>
        </>
      )}
      <Label>Couleur</Label>
      <Row wrap gap={10}>
        {COLOR_KEYS.map((c: ColorKey) => (
          <Pressable
            key={c}
            onPress={() => set({ color: c })}
            accessibilityRole="radio"
            accessibilityState={{ selected: r.color === c }}
            accessibilityLabel={ROUTINE_COLORS[c].label}
            style={[s.dot, { backgroundColor: ROUTINE_COLORS[c].main }, r.color === c && s.dotOn]}
          />
        ))}
      </Row>
      <Label>Alerte avant chaque séance</Label>
      <Row wrap>
        {(['none', 'notification', 'alarm'] as AlertKind[]).map((k) => (
          <Chip key={k} label={k === 'none' ? 'Aucune' : ALERT_LABEL[k]} on={r.alert === k} onPress={() => set({ alert: k })} />
        ))}
      </Row>
      {r.alert !== 'none' ? (
        <Row wrap>
          {[0, 15, 30, 60, 120].map((m) => (
            <Chip key={m} label={m === 0 ? 'À l\'heure' : m < 60 ? `${m} min avant` : `${m / 60} h avant`} on={r.leadMin === m} onPress={() => set({ leadMin: m })} />
          ))}
        </Row>
      ) : null}
      <Label>Tâches (visibles dans chaque séance)</Label>
      {r.tasks.map((t) => (
        <View key={t.id} style={s.taskRow}>
          <Text style={{ flex: 1, fontSize: 15, color: C.ink }}>{t.text}</Text>
          <Pressable
            hitSlop={10}
            onPress={() => set({ tasks: r.tasks.filter((x) => x.id !== t.id) })}
            accessibilityRole="button"
            accessibilityLabel={`Retirer la tâche ${t.text}`}
            style={s.taskDel}
          >
            <Text style={{ color: C.danger, fontWeight: '900' }}>✕</Text>
          </Pressable>
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          value={task}
          onChangeText={setTask}
          placeholder="Nouvelle tâche"
          placeholderTextColor={C.ink3}
          accessibilityLabel="Nouvelle tâche"
          style={s.taskInput}
          onSubmitEditing={() => {
            if (!task.trim()) return;
            set({ tasks: [...r.tasks, { id: uid(), text: task.trim(), done: false }] });
            setTask('');
          }}
        />
        <Btn
          label="Ajouter"
          kind="soft"
          onPress={() => {
            if (!task.trim()) return;
            set({ tasks: [...r.tasks, { id: uid(), text: task.trim(), done: false }] });
            setTask('');
          }}
        />
      </View>
    </Sheet>
  );
}

const s = themed(() => StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '800', color: C.ink, marginTop: 8 },
  lead: { fontSize: 14, color: C.ink2 },
  starters: { gap: 10, backgroundColor: C.card, borderRadius: 16, padding: 16 },
  startTitle: { fontSize: 17, fontWeight: '800', color: C.ink },
  startLead: { fontSize: 14, color: C.ink2 },
  section: { fontSize: 13, fontWeight: '800', color: C.ink2, textTransform: 'uppercase', letterSpacing: 0.5 },
  tplRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card, borderRadius: 14, paddingLeft: 14, minHeight: 60 },
  tplName: { fontSize: 15, fontWeight: '800', color: C.ink },
  tplSub: { fontSize: 13, color: C.ink2 },
  tplDel: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  empty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.hourLine, borderRadius: 16, padding: 30, alignItems: 'center' },
  emptyText: { color: C.ink2, fontSize: 15 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.card, borderRadius: 16, padding: 14, minHeight: 70 },
  swatch: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  swatchText: { color: '#fff', fontWeight: '900', fontSize: 16 },
  cardTitle: { fontSize: 17, fontWeight: '800', color: C.ink },
  cardSub: { fontSize: 13, color: C.ink2, marginTop: 2 },
  chev: { fontSize: 26, color: C.ink3 },
  dot: { width: 36, height: 36, borderRadius: 18 },
  dotOn: { borderWidth: 4, borderColor: C.card, outlineWidth: 2, outlineColor: C.ink, outlineStyle: 'solid' },
  taskRow: { flexDirection: 'row', alignItems: 'center', minHeight: HIT, borderTopWidth: 1, borderColor: C.divider },
  taskDel: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  taskInput: { flex: 1, minHeight: HIT, borderRadius: 12, backgroundColor: C.input, paddingHorizontal: 14, fontSize: 16, color: C.ink },
}));
