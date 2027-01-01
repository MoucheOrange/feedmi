// FeedMi : point d'entrée. Quatre onglets, une roue et une feuille partagées.
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, Text, View, useColorScheme, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { computeAlerts, rescheduleAll, setupChannels } from './src/model/alerts';
import { useStore } from './src/model/store';
import { BubbleHost, ConfirmHost } from './src/ui/common/kit';
import { AlertsScreen } from './src/ui/screens/AlertsScreen';
import { InvitationsScreen } from './src/ui/screens/InvitationsScreen';
import { getBackend } from './src/multi/pick';
import { sharedBlocks } from './src/multi/shared';
import { useMulti } from './src/multi/store';
import { myMember, pendingFor } from './src/multi/types';
import { countsInWeek } from './src/model/types';
import { today } from './src/model/time';
import { RoutinesScreen } from './src/ui/screens/RoutinesScreen';
import { C, HIT, Scheme, setScheme, themed } from './src/ui/theme';
import { useUI } from './src/ui/uiStore';
import { WeekScreen } from './src/ui/week/WeekScreen';
import { WheelHost, useWheel } from './src/ui/week/wheel';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const TABS = ['Semaine', 'Routines', 'Avertisseur', 'Invitations'] as const;
type Tab = (typeof TABS)[number];

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Root />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const hydrated = useStore((s) => s.hydrated);
  const [tab, setTab] = useState<Tab>('Semaine');
  const sheet = useUI((u) => u.sheet);
  // Feuille ou roue ouverte : le reste de l'écran est caché au lecteur d'écran.
  const wheelModal = useWheel((w) => !!w.block && w.tapMode);
  const hideBehind = sheet || wheelModal ? 'no-hide-descendants' : 'auto';
  const rootRef = useRef<React.ComponentRef<typeof View>>(null);
  // Ce qui attend ma réponse dans l'onglet Invitations : invitations, « ? », demandes d'ami.
  const todo = useMulti((m) => {
    const me = m.profile?.id;
    if (!me) return 0;
    const day = today();
    return (
      m.sessions.filter((x) => !x.closed && x.date >= day && (myMember(x, me)?.status === 'invited' || pendingFor(x, me).length > 0)).length +
      m.requests.filter((r) => r.toId === me).length +
      (m.blockProposals ?? []).filter((p) => p.ownerId === me).length
    );
  });
  const system = useColorScheme();
  const appearance = useStore((s) => s.settings.appearance ?? 'system');
  const scheme: Scheme = appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance;
  setScheme(scheme);

  useEffect(() => {
    useUI.setState({ bottomInset: insets.bottom });
  }, [insets.bottom]);

  // Alertes : canaux, permission au premier lancement, reprogrammation à chaque changement.
  useEffect(() => {
    setupChannels()
      .then(async () => {
        const p = await Notifications.getPermissionsAsync();
        if (!p.granted && p.canAskAgain) await Notifications.requestPermissionsAsync();
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    let t: ReturnType<typeof setTimeout>;
    const run = () => {
      const { blocks, routines, settings } = useStore.getState();
      const m = useMulti.getState();
      // Les séances partagées sonnent comme les autres.
      const shared = sharedBlocks(m.sessions, m.profile?.id, m.shares);
      rescheduleAll(computeAlerts([...blocks, ...shared.filter(countsInWeek)], routines, settings)).catch(() => {});
    };
    run();
    const bump = () => {
      clearTimeout(t);
      t = setTimeout(run, 1500);
    };
    const unsub = useStore.subscribe((s, prev) => {
      if (s.blocks !== prev.blocks || s.routines !== prev.routines || s.settings !== prev.settings) bump();
    });
    const unsubM = useMulti.subscribe((s, prev) => {
      if (s.sessions !== prev.sessions || s.shares !== prev.shares) bump();
    });
    const sub = AppState.addEventListener('change', (st) => st === 'active' && run());
    return () => {
      unsub();
      unsubM();
      sub.remove();
      clearTimeout(t);
    };
  }, [hydrated]);

  // Version 2 : synchronisation avec le serveur à l'ouverture, au retour dans l'app et à chaque
  // changement signalé par le serveur ; ma semaine est publiée pour mes amis.
  const multiReady = useMulti((m) => m.hydrated);
  useEffect(() => {
    if (!hydrated || !multiReady) return;
    useMulti.getState().flush();
    const off = getBackend().subscribe(() => useMulti.getState().refresh());
    const sub = AppState.addEventListener('change', (st) => st === 'active' && useMulti.getState().flush());
    let t: ReturnType<typeof setTimeout>;
    const publish = () => {
      if (!useMulti.getState().profile) return;
      const { blocks, routines } = useStore.getState();
      getBackend()
        .publishBlocks(
          blocks.map((b) => {
            const r = routines.find((x) => x.id === b.routineId);
            return { id: b.id, date: b.date, start: b.start, end: b.end, kind: b.kind, title: b.kind === 'off' ? 'Indisponible' : b.title || r?.name || 'Séance', color: r?.color };
          }),
        )
        .catch(() => {});
    };
    publish();
    const unsub = useStore.subscribe((s, prev) => {
      if (s.blocks !== prev.blocks) {
        clearTimeout(t);
        t = setTimeout(publish, 3000);
      }
    });
    const unsubP = useMulti.subscribe((s, prev) => s.profile?.id !== prev.profile?.id && publish());
    return () => {
      off();
      sub.remove();
      unsub();
      unsubP();
      clearTimeout(t);
    };
  }, [hydrated, multiReady]);

  const measure = () =>
    rootRef.current?.measureInWindow((x, y, w, h) => useUI.setState({ root: { x, y, w, h } }));

  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}>
        <ActivityIndicator color={C.ink} />
      </View>
    );
  }

  // Sur un grand écran (aperçu sur PC), l'app garde la largeur d'un téléphone, centrée,
  // au lieu d'étirer chaque bouton sur toute la largeur de la fenêtre.
  const wide = Platform.OS === 'web' && winW > 700;
  return (
    <View style={[{ flex: 1 }, wide && s.desk]}>
    <View key={scheme} ref={rootRef} style={[{ flex: 1, backgroundColor: C.bg }, wide && s.deskPhone]} onLayout={measure} collapsable={false}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <View style={{ flex: 1, paddingTop: insets.top }} importantForAccessibility={hideBehind}>
        {tab === 'Semaine' ? <WeekScreen /> : tab === 'Routines' ? <RoutinesScreen /> : tab === 'Avertisseur' ? <AlertsScreen /> : <InvitationsScreen />}
      </View>
      <View style={[s.tabbar, { paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist" importantForAccessibility={hideBehind}>
        {TABS.map((t) => (
          <Pressable
            key={t}
            onPress={() => {
              useWheel.getState().close();
              useUI.getState().closeSheet();
              setTab(t);
            }}
            style={s.tab}
            accessibilityRole="tab"
            accessibilityLabel={t === 'Invitations' && todo ? `Invitations, ${todo} à traiter` : t}
            accessibilityState={{ selected: tab === t }}
          >
            <View style={[s.tabMark, tab === t && { backgroundColor: C.ink }]} />
            <Text style={[s.tabText, tab === t && { color: C.ink }]}>{t}</Text>
            {t === 'Invitations' && todo ? (
              <View style={s.tabBadge}>
                <Text style={s.tabBadgeText}>{todo}</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
      </View>
      <BubbleHost />
      <WheelHost />
      {sheet}
      <ConfirmHost />
    </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  desk: { backgroundColor: C.soft, alignItems: 'center' },
  deskPhone: { width: 430, maxWidth: '100%', borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.line, overflow: 'hidden' },
  tabbar: { flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderColor: C.line, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: HIT },
  tabMark: { width: 22, height: 4, borderRadius: 2, marginBottom: 5, backgroundColor: 'transparent' },
  tabText: { fontSize: 12, fontWeight: '800', color: C.ink3 },
  tabBadge: { position: 'absolute', top: 2, right: '22%', minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.now, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tabBadgeText: { color: C.onNow, fontSize: 11, fontWeight: '900' },
}));
