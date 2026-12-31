// Onglet Avertisseur : état de santé, prochaines alertes, essai, réveil.
import * as Notifications from 'expo-notifications';
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Health, computeAlerts, health, testAlarm } from '../../model/alerts';
import { useStore } from '../../model/store';
import { fmtHM } from '../../model/time';
import { Btn, Chip, Label, Row, Sheet, Stepper } from '../common/kit';
import { C, themed } from '../theme';
import { closeSheet, openSheet, say } from '../uiStore';

export function AlertsScreen() {
  const blocks = useStore((s) => s.blocks);
  const routines = useStore((s) => s.routines);
  const settings = useStore((s) => s.settings);
  const [h, setH] = useState<Health | null>(null);
  const planned = computeAlerts(blocks, routines, settings);
  const next24 = planned.filter((a) => a.at.getTime() - Date.now() < 24 * 3600e3);

  const refresh = useCallback(() => {
    health(planned.length)
      .then(setH)
      .catch(() => setH({ notifications: false, canAsk: false, scheduled: 0, expected: planned.length }));
  }, [planned.length]);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);

  const ok = !!h && h.notifications && h.scheduled >= Math.min(h.expected, 60);
  const fmt = (d: Date) => `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
  const dayWord = (d: Date) => {
    const t = new Date();
    return d.toDateString() === t.toDateString() ? 'Aujourd\'hui' : 'Demain';
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <Text style={s.h1} accessibilityRole="header">
        Avertisseur
      </Text>
      <View style={[s.health, { backgroundColor: ok ? C.okSoft : C.badSoft }]} accessible accessibilityLiveRegion="polite">
        <Text style={[s.healthTitle, { color: ok ? C.okInk : C.danger }]}>
          {ok ? '✓ Tes alertes sonneront' : h && !h.notifications ? '✕ Les notifications sont bloquées' : 'Vérification…'}
        </Text>
        <Text style={s.healthLine}>{h?.notifications ? '✓ Notifications autorisées' : '✕ Notifications non autorisées'}</Text>
        <Text style={s.healthLine}>
          {h && h.scheduled >= Math.min(h.expected, 60) ? '✓' : '…'} {(h?.scheduled ?? 0) === 0 ? 'Aucune alerte programmée' : h!.scheduled === 1 ? '1 alerte programmée' : `${h!.scheduled} alertes programmées`} sur les 7 prochains jours
        </Text>
        <Text style={s.healthNote}>
          Version 1 : les alertes passent par les notifications Android. Les vraies alarmes plein écran, qui sonnent même en silencieux, arrivent avec le
          module natif.
        </Text>
        {h && !h.notifications ? (
          <Btn
            label={h.canAsk ? 'Autoriser les notifications' : 'Ouvrir les réglages'}
            onPress={async () => {
              if (h.canAsk) await Notifications.requestPermissionsAsync();
              else Linking.openSettings();
              refresh();
            }}
          />
        ) : null}
      </View>

      <Btn
        label="Faire sonner un essai"
        kind="accent"
        onPress={async () => {
          await testAlarm(5);
          say('L\'essai sonnera dans 5 secondes');
        }}
      />

      <Text style={s.section} accessibilityRole="header">Prochaines 24 h</Text>
      {!next24.length ? <Text style={s.muted}>Aucune alerte prévue.</Text> : null}
      {next24.map((a) => (
        <View key={a.id} style={s.alertRow} accessible accessibilityLabel={`${dayWord(a.at)} à ${fmt(a.at)}, ${a.title}, ${a.kind === 'alarm' ? 'alarme' : 'notification'}`}>
          <Text style={s.alertTime}>{fmt(a.at)}</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.alertTitle}>{a.title}</Text>
            <Text style={s.muted}>{dayWord(a.at)}</Text>
          </View>
          <Text style={[s.alertKind, a.kind === 'alarm' && { color: C.ink, fontWeight: '800' }]}>{a.kind === 'alarm' ? 'Alarme' : 'Notification'}</Text>
        </View>
      ))}

      <Text style={s.section} accessibilityRole="header">Réveil du matin</Text>
      <Pressable
        style={s.alertRow}
        onPress={() => openSheet(<WakeupSheet />)}
        accessibilityRole="button"
        accessibilityLabel={settings.wakeup.enabled ? `Réveil activé, ${fmtHM(settings.wakeup.weekday)} en semaine, ${fmtHM(settings.wakeup.weekend)} le week-end. Modifier` : 'Réveil désactivé. Régler'}
      >
        <Text style={s.alertTime}>{settings.wakeup.enabled ? fmtHM(settings.wakeup.weekday) : '—'}</Text>
        <View style={{ flex: 1 }}>
          <Text style={s.alertTitle}>{settings.wakeup.enabled ? 'Activé' : 'Désactivé'}</Text>
          <Text style={s.muted}>
            Semaine {fmtHM(settings.wakeup.weekday)} · week-end {fmtHM(settings.wakeup.weekend)}
          </Text>
        </View>
        <Text style={{ fontSize: 24, color: C.ink3 }}>›</Text>
      </Pressable>

      <Text style={s.section} accessibilityRole="header">Événements ponctuels</Text>
      <Row wrap>
        {(['none', 'notification', 'alarm'] as const).map((k) => (
          <Chip
            key={k}
            label={k === 'none' ? 'Aucune' : k === 'notification' ? 'Notification' : 'Alarme'}
            on={settings.eventAlert === k}
            onPress={() => useStore.getState().setSettings({ eventAlert: k })}
          />
        ))}
      </Row>
      <Text style={s.muted}>Les routines ont chacune leur réglage, dans l’onglet Routines.</Text>

      <Text style={s.section} accessibilityRole="header">Apparence</Text>
      <Row wrap>
        {(['system', 'light', 'dark'] as const).map((k) => (
          <Chip
            key={k}
            label={k === 'system' ? 'Comme le téléphone' : k === 'light' ? 'Clair' : 'Sombre'}
            a11y={`Apparence : ${k === 'system' ? 'comme le téléphone' : k === 'light' ? 'thème clair' : 'thème sombre'}`}
            on={(settings.appearance ?? 'system') === k}
            onPress={() => {
              useStore.getState().setSettings({ appearance: k });
              say(k === 'system' ? 'Apparence : comme le téléphone' : k === 'light' ? 'Thème clair' : 'Thème sombre');
            }}
          />
        ))}
      </Row>
    </ScrollView>
  );
}

function WakeupSheet() {
  const st = useStore.getState();
  const [w, setW] = useState(st.settings.wakeup);
  const step = (k: 'weekday' | 'weekend', d: number) => setW({ ...w, [k]: Math.max(0, Math.min(23 * 60 + 45, w[k] + d)) });
  return (
    <Sheet
      title="Réveil du matin"
      footer={
        <Btn
          label="Enregistrer"
          onPress={() => {
            st.setSettings({ wakeup: w });
            closeSheet();
            say(w.enabled ? `Réveil à ${fmtHM(w.weekday)} en semaine` : 'Réveil désactivé');
          }}
        />
      }
    >
      <Row>
        <Chip label="Activé" on={w.enabled} onPress={() => setW({ ...w, enabled: true })} />
        <Chip label="Désactivé" on={!w.enabled} onPress={() => setW({ ...w, enabled: false })} />
      </Row>
      <Label>En semaine</Label>
      <Stepper a11yLabel="Réveil en semaine" value={fmtHM(w.weekday)} onMinus={() => step('weekday', -15)} onPlus={() => step('weekday', 15)} a11yUnit="15 minutes" />
      <Label>Le week-end</Label>
      <Stepper a11yLabel="Réveil le week-end" value={fmtHM(w.weekend)} onMinus={() => step('weekend', -15)} onPlus={() => step('weekend', 15)} a11yUnit="15 minutes" />
    </Sheet>
  );
}

const s = themed(() => StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '800', color: C.ink, marginTop: 8 },
  health: { borderRadius: 18, padding: 16, gap: 6 },
  healthTitle: { fontSize: 17, fontWeight: '800' },
  healthLine: { fontSize: 14, color: C.ink, fontWeight: '600' },
  healthNote: { fontSize: 13, color: C.ink2, marginTop: 4, lineHeight: 18 },
  section: { fontSize: 13, fontWeight: '800', color: C.ink2, letterSpacing: 0.5, marginTop: 8, textTransform: 'uppercase' },
  muted: { fontSize: 13, color: C.ink2 },
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: 14, padding: 12, minHeight: 56 },
  alertTime: { fontSize: 17, fontWeight: '800', color: C.ink, width: 58 },
  alertTitle: { fontSize: 15, fontWeight: '800', color: C.ink },
  alertKind: { fontSize: 12, fontWeight: '800', color: C.ink2 },
}));
