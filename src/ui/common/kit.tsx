// Petits composants partagés : boutons, puces, compteurs, feuille du bas, bulle.
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
  findNodeHandle,
  Alert,
} from 'react-native';
import { C, HIT, R, themed } from '../theme';
import { closeSheet, useUI } from '../uiStore';

export function Btn({
  label,
  onPress,
  kind = 'dark',
  style,
  disabled,
  a11y,
}: {
  label: string;
  onPress: () => void;
  kind?: 'dark' | 'soft' | 'danger' | 'accent';
  style?: ViewStyle;
  disabled?: boolean;
  a11y?: string;
}) {
  const bg = { dark: C.ink, soft: C.soft, danger: C.dangerSoft, accent: C.accent }[kind];
  const fg = { dark: C.onInk, soft: C.ink, danger: C.danger, accent: C.onAccent }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y || label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      <Text style={[s.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  on,
  onPress,
  color,
  a11y,
}: {
  label: string;
  on?: boolean;
  onPress: () => void;
  color?: string;
  a11y?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      accessibilityLabel={a11y || label}
      onPress={onPress}
      hitSlop={6}
      style={[s.chip, on ? { backgroundColor: color || C.ink } : { backgroundColor: C.soft }]}
    >
      <Text style={[s.chipText, { color: on ? (color ? '#fff' : C.onInk) : C.ink }]}>{label}</Text>
    </Pressable>
  );
}

export function Stepper({
  value,
  onMinus,
  onPlus,
  label,
  a11yLabel,
  a11yUnit,
}: {
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  label?: string;
  /** Nom lu par le lecteur d'écran quand le compteur n'a pas d'étiquette visible. */
  a11yLabel?: string;
  a11yUnit?: string;
}) {
  // Pour le lecteur d'écran, le compteur est un seul élément réglable :
  // balayer vers le haut ou le bas augmente ou diminue la valeur.
  return (
    <View
      style={s.stepper}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label || a11yLabel}
      accessibilityValue={{ text: value }}
      accessibilityHint={a11yUnit ? `Balaie vers le haut ou le bas pour changer de ${a11yUnit}` : undefined}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'increment' ? onPlus() : e.nativeEvent.actionName === 'decrement' ? onMinus() : null)}
    >
      <Pressable accessibilityRole="button" accessibilityLabel={`Moins${a11yUnit ? ' ' + a11yUnit : ''}`} onPress={onMinus} style={s.stepBtn}>
        <Text style={s.stepSign}>−</Text>
      </Pressable>
      <View style={{ flex: 1, alignItems: 'center' }}>
        {label ? <Text style={s.stepLabel}>{label}</Text> : null}
        <Text style={s.stepValue}>
          {value}
        </Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Plus${a11yUnit ? ' ' + a11yUnit : ''}`} onPress={onPlus} style={s.stepBtn}>
        <Text style={s.stepSign}>+</Text>
      </Pressable>
    </View>
  );
}

export function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  keyboard,
  autoCapitalize,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (t: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboard?: 'default' | 'email-address' | 'number-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  maxLength?: number;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={C.ink3}
        multiline={multiline}
        keyboardType={keyboard}
        autoCapitalize={autoCapitalize}
        autoCorrect={keyboard ? false : undefined}
        maxLength={maxLength}
        style={[s.input, multiline && { minHeight: 72, textAlignVertical: 'top', paddingTop: 12 }]}
      />
    </View>
  );
}

export const Label = ({ children }: { children: ReactNode }) => <Text style={s.fieldLabel}>{children}</Text>;

export const Row = ({ children, gap = 8, wrap }: { children: ReactNode; gap?: number; wrap?: boolean }) => (
  <View style={{ flexDirection: 'row', gap, flexWrap: wrap ? 'wrap' : 'nowrap', alignItems: 'center' }}>{children}</View>
);

export function Check({ label, sub, on, onPress }: { label: string; sub?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={sub ? `${label}, ${sub}` : label}
      onPress={onPress}
      style={s.check}
    >
      <View style={[s.box, on && { backgroundColor: C.ink, borderColor: C.ink }]}>{on ? <Text style={s.tick}>✓</Text> : null}</View>
      <View style={{ flex: 1 }}>
        <Text style={s.checkLabel}>{label}</Text>
        {sub ? <Text style={s.checkSub}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Feuille du bas : toujours au même endroit, fermée en touchant à côté. */
export function Sheet({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  const y = useRef(new Animated.Value(40)).current;
  const o = useRef(new Animated.Value(0)).current;
  const titleRef = useRef<React.ComponentRef<typeof Text>>(null);
  // Le lecteur d'écran se place sur le titre de la feuille dès qu'elle s'ouvre.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const t = setTimeout(() => {
      const node = findNodeHandle(titleRef.current);
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }, 250);
    return () => clearTimeout(t);
  }, [title]);
  useEffect(() => {
    let reduce = false;
    AccessibilityInfo.isReduceMotionEnabled().then((r) => {
      reduce = r;
      Animated.parallel([
        Animated.timing(y, { toValue: 0, duration: reduce ? 0 : 180, useNativeDriver: true }),
        Animated.timing(o, { toValue: 1, duration: reduce ? 0 : 180, useNativeDriver: true }),
      ]).start();
    });
  }, [o, y]);
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: C.scrim }]}
        onPress={closeSheet}
        accessibilityRole="button"
        accessibilityLabel="Fermer"
      />
      <Animated.View style={[s.sheet, { opacity: o, transform: [{ translateY: y }], paddingBottom: 16 + useUI.getState().bottomInset }]}>
        <View style={s.grab} />
        <Text ref={titleRef} style={s.sheetTitle} accessibilityRole="header">
          {title}
        </Text>
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 14, paddingBottom: 6 }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
        {footer ? <View style={{ gap: 10, marginTop: 12 }}>{footer}</View> : null}
      </Animated.View>
    </View>
  );
}

export function MenuItem({ label, onPress, danger, sub }: { label: string; onPress: () => void; danger?: boolean; sub?: string }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.menuItem, pressed && { backgroundColor: C.soft }]}>
      <Text style={[s.menuText, danger && { color: C.danger }]}>{label}</Text>
      {sub ? <Text style={s.checkSub}>{sub}</Text> : null}
    </Pressable>
  );
}

/** Bulle de retour compacte, au-dessus de la barre d'onglets, jamais sur un bouton. */
/** La question de confirmation, par-dessus tout le reste (version web de la boîte d'alerte du téléphone). */
export function ConfirmHost() {
  const ask = useUI((u) => u.ask);
  if (!ask) return null;
  const close = () => useUI.setState({ ask: null });
  return (
    <View style={s.askBack} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={ask.cancelLabel} accessibilityRole="button" />
      <View style={s.askCard} accessibilityRole="alert">
        <Text style={s.askTitle} accessibilityRole="header">
          {ask.title}
        </Text>
        {ask.message ? <Text style={s.askBody}>{ask.message}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
          <Btn label={ask.cancelLabel} kind="soft" style={{ flex: 1 }} onPress={close} />
          <Btn
            label={ask.okLabel}
            kind="danger"
            style={{ flex: 1 }}
            onPress={() => {
              close();
              ask.onOk();
            }}
          />
        </View>
      </View>
    </View>
  );
}

export function BubbleHost() {
  const bubble = useUI((u) => u.bubble);
  const [shown, setShown] = useState<string | null>(null);
  const o = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!bubble) return;
    setShown(bubble.text);
    o.setValue(1);
    const t = setTimeout(() => Animated.timing(o, { toValue: 0, duration: 250, useNativeDriver: true }).start(), 4000);
    return () => clearTimeout(t);
  }, [bubble, o]);
  if (!shown) return null;
  return (
    <Animated.View pointerEvents="none" style={[s.bubble, { opacity: o }]}>
      <Text style={s.bubbleText}>{shown}</Text>
    </Animated.View>
  );
}

const s = themed(() => StyleSheet.create({
  askBack: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 50 },
  askCard: { width: '100%', maxWidth: 360, backgroundColor: C.card, borderRadius: 18, padding: 18, gap: 8 },
  askTitle: { fontSize: 18, fontWeight: '800', color: C.ink },
  askBody: { fontSize: 15, lineHeight: 21, color: C.ink2 },
  btn: { minHeight: HIT, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnText: { fontSize: 16, fontWeight: '800' },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '700' },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.soft, borderRadius: 14, padding: 4, minHeight: 56 },
  stepBtn: { width: HIT, height: HIT, borderRadius: 11, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontSize: 24, fontWeight: '600', color: C.ink },
  stepLabel: { fontSize: 12, color: C.ink3, fontWeight: '700' },
  stepValue: { fontSize: 20, fontWeight: '800', color: C.ink },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: C.ink2 },
  input: { minHeight: HIT, borderRadius: 12, backgroundColor: C.input, paddingHorizontal: 14, fontSize: 16, color: C.ink, fontWeight: '600' },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: HIT, borderTopWidth: 1, borderColor: C.divider },
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, borderColor: C.offBorder, alignItems: 'center', justifyContent: 'center' },
  tick: { color: C.onInk, fontWeight: '900' },
  checkLabel: { fontSize: 15, fontWeight: '700', color: C.ink },
  checkSub: { fontSize: 13, color: C.ink3, marginTop: 2 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: C.card,
    borderTopLeftRadius: R.xl,
    borderTopRightRadius: R.xl,
    paddingHorizontal: 20,
    paddingTop: 10,
    elevation: 12,
  },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.grab, marginBottom: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginBottom: 12 },
  menuItem: { minHeight: 52, justifyContent: 'center', borderTopWidth: 1, borderColor: C.divider, paddingHorizontal: 4 },
  menuText: { fontSize: 16, fontWeight: '700', color: C.ink },
  bubble: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 84,
    backgroundColor: C.ink,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    maxWidth: '86%',
  },
  bubbleText: { color: C.onInk, fontWeight: '700', fontSize: 14 },
}));


/**
 * Le lecteur d'écran est-il actif ? Dans un navigateur, react-native-web répond toujours oui :
 * on n'en tient donc compte que sur le téléphone.
 */
export function screenReaderOn(): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(false);
  return AccessibilityInfo.isScreenReaderEnabled().catch(() => false);
}

/** Demande de confirmation : la boîte native sur le téléphone, celle du navigateur ailleurs. */
export function confirm(title: string, message: string | undefined, onOk: () => void, okLabel = 'Supprimer', cancelLabel = 'Garder') {
  if (Platform.OS === 'web') {
    // Pas de window.confirm : dans l'aperçu (et certains navigateurs), ces fenêtres sont bloquées.
    useUI.setState({ ask: { title, message, onOk, okLabel, cancelLabel } });
    return;
  }
  Alert.alert(title, message, [
    { text: cancelLabel, style: 'cancel' },
    { text: okLabel, style: 'destructive', onPress: onOk },
  ]);
}
