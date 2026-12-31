// FeedMi : point d'entrée. Quatre onglets, une roue et une feuille partagées.
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { computeAlerts, rescheduleAll, setupChannels } from './src/model/alerts';
import { useStore } from './src/model/store';
import { BubbleHost } from './src/ui/common/kit';
import { AlertsScreen } from './src/ui/screens/AlertsScreen';
import { InvitationsScreen } from './src/ui/screens/InvitationsScreen';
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
  const hydrated = useStore((s) => s.hydrated);
  const [tab, setTab] = useState<Tab>('Semaine');
  const sheet = useUI((u) => u.sheet);
  // Feuille ou roue ouverte : le reste de l'écran est caché au lecteur d'écran.
  const wheelModal = useWheel((w) => !!w.block && w.tapMode);
  const hideBehind = sheet || wheelModal ? 'no-hide-descendants' : 'auto';
  const rootRef = useRef<React.ComponentRef<typeof View>>(null);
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
      rescheduleAll(computeAlerts(blocks, routines, settings)).catch(() => {});
    };
    run();
    const unsub = useStore.subscribe((s, prev) => {
      if (s.blocks !== prev.blocks || s.routines !== prev.routines || s.settings !== prev.settings) {
        clearTimeout(t);
        t = setTimeout(run, 1500);
      }
    });
    const sub = AppState.addEventListener('change', (st) => st === 'active' && run());
    return () => {
      unsub();
      sub.remove();
      clearTimeout(t);
    };
  }, [hydrated]);

  const measure = () =>
    rootRef.current?.measureInWindow((x, y, w, h) => useUI.setState({ root: { x, y, w, h } }));

  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}>
        <ActivityIndicator color={C.ink} />
      </View>
    );
  }

  return (
    <View key={scheme} ref={rootRef} style={{ flex: 1, backgroundColor: C.bg }} onLayout={measure} collapsable={false}>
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
            accessibilityState={{ selected: tab === t }}
          >
            <View style={[s.tabMark, tab === t && { backgroundColor: C.ink }]} />
            <Text style={[s.tabText, tab === t && { color: C.ink }]}>{t}</Text>
          </Pressable>
        ))}
      </View>
      <BubbleHost />
      <WheelHost />
      {sheet}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  tabbar: { flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderColor: C.line, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: HIT },
  tabMark: { width: 22, height: 4, borderRadius: 2, marginBottom: 5, backgroundColor: 'transparent' },
  tabText: { fontSize: 12, fontWeight: '800', color: C.ink3 },
}));
