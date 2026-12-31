// La roue au pouce : un arc d'actions au centre bas de l'écran.
// Deux façons de s'en servir :
//  - glisser le doigt sur une action et lâcher (geste continu) ;
//  - lever le doigt sans bouger : la roue reste ouverte et on touche l'action
//    (alternative sans glissement, pour l'accessibilité).
// « Verrou » et « Suppr. » demandent un maintien d'environ 1 s (anneau).
import { isLocked } from '../../model/rules';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { confirm, screenReaderOn } from '../common/kit';
import { create } from 'zustand';
import { Block } from '../../model/types';
import { C, themed } from '../theme';
import { useUI } from '../uiStore';

export type WheelKey =
  | 'm15'
  | 'p15'
  | 'edit'
  | 'dup'
  | 'proj'
  | 'inv'
  | 'lock'
  | 'del'
  | 'done'
  | 'skip';

export interface WheelItem {
  key: WheelKey;
  label: string;
  glyph: string;
  hold?: boolean;
  disabled?: boolean;
}

export const HOLD_MS = 1000;

const ITEMS: Record<WheelKey, WheelItem> = {
  m15: { key: 'm15', label: '− 15', glyph: '−' },
  p15: { key: 'p15', label: '+ 15', glyph: '+' },
  edit: { key: 'edit', label: 'Modifier', glyph: '✎' },
  dup: { key: 'dup', label: 'Dupliquer', glyph: '⧉' },
  proj: { key: 'proj', label: 'Routine', glyph: '◉' },
  inv: { key: 'inv', label: 'Inviter', glyph: '➚', disabled: true },
  lock: { key: 'lock', label: 'Verrou', glyph: '⚿', hold: true },
  del: { key: 'del', label: 'Suppr.', glyph: '✕', hold: true },
  done: { key: 'done', label: 'Fait', glyph: '✓' },
  skip: { key: 'skip', label: 'Pas fait', glyph: '○' },
};

/** Les actions utiles selon le bloc (même place, même forme). */
export function itemsFor(b: Block, past: boolean): WheelItem[] {
  const k: WheelKey[] = past
    ? b.kind === 'off'
      ? ['edit', 'dup', 'lock', 'del']
      : ['done', 'skip', 'edit', 'dup', 'del']
    : b.kind === 'off'
      ? ['m15', 'p15', 'edit', 'dup', 'lock', 'del']
      : b.kind === 'event'
        ? ['m15', 'p15', 'edit', 'dup', 'proj', 'lock', 'del']
        : ['m15', 'p15', 'edit', 'dup', 'proj', 'inv', 'lock', 'del'];
  // Verrouillé : la durée et la suppression restent visibles mais grisées, et le verrou
  // devient « Déverr. », qui se déclenche d'un simple lâcher.
  const locked = isLocked(b);
  return k.map((x) =>
    x === 'lock' && locked
      ? { ...ITEMS.lock, label: 'Déverr.', hold: false }
      : locked && (x === 'm15' || x === 'p15' || x === 'del')
        ? { ...ITEMS[x], disabled: true }
        : ITEMS[x],
  );
}

export interface WheelState {
  block: Block | null;
  items: WheelItem[];
  finger: { x: number; y: number } | null; // coordonnées de la vue racine
  tapMode: boolean;
  hover: WheelKey | null;
  ring: number; // 0..1
  onAction: ((k: WheelKey, b: Block) => void) | null;
  open: (b: Block, items: WheelItem[], onAction: (k: WheelKey, b: Block) => void) => void;
  close: () => void;
}

export const useWheel = create<WheelState>()((set) => ({
  block: null,
  items: [],
  finger: null,
  tapMode: false,
  hover: null,
  ring: 0,
  onAction: null,
  open: (block, items, onAction) => set({ block, items, onAction, finger: null, tapMode: false, hover: null, ring: 0 }),
  close: () => set({ block: null, items: [], finger: null, tapMode: false, hover: null, ring: 0 }),
}));

/** Position des actions, en coordonnées de la vue racine. */
export function wheelLayout(n: number) {
  const { root, bottomInset } = useUI.getState();
  const R = Math.min(150, root.w / 2 - 44);
  const cx = root.w / 2;
  const cy = root.h - bottomInset - 30;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = Math.PI * (1 - (n === 1 ? 0.5 : i / (n - 1)));
    return { x: cx + R * Math.cos(a), y: cy - R * Math.sin(a) };
  });
  return { cx, cy, R, pts, top: cy - R - 40 };
}

export function hitItem(items: WheelItem[], fx: number, fy: number): WheelKey | null {
  const { pts } = wheelLayout(items.length);
  let best: WheelKey | null = null;
  let bd = 40;
  items.forEach((it, i) => {
    const d = Math.hypot(pts[i].x - fx, pts[i].y - fy);
    if (d < bd && !it.disabled) {
      bd = d;
      best = it.key;
    }
  });
  return best;
}

export function WheelHost() {
  const w = useWheel();
  const [sr, setSr] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    screenReaderOn().then(setSr);
  }, []);
  if (!w.block) return null;
  const { cx, cy, R, pts } = wheelLayout(w.items.length);
  const block = w.block;

  const fire = (k: WheelKey) => {
    const cb = useWheel.getState().onAction;
    cb?.(k, block);
  };

  const startHold = (k: WheelKey) => {
    const t0 = Date.now();
    useWheel.setState({ hover: k, ring: 0 });
    holdTimer.current = setInterval(() => {
      const p = (Date.now() - t0) / HOLD_MS;
      if (p >= 1) {
        stopHold();
        fire(k);
      } else useWheel.setState({ ring: p });
    }, 30);
  };
  const stopHold = () => {
    if (holdTimer.current) clearInterval(holdTimer.current);
    holdTimer.current = null;
    useWheel.setState({ ring: 0, hover: null });
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={w.tapMode ? 'auto' : 'none'} accessibilityViewIsModal={w.tapMode}>
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(22,24,29,0.28)' }]}
        onPress={() => useWheel.getState().close()}
        accessibilityLabel="Fermer la roue"
        accessibilityRole="button"
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: cx - R - 70,
          top: cy - R - 70,
          width: (R + 70) * 2,
          height: (R + 70) * 2,
          borderRadius: R + 70,
          backgroundColor: 'rgba(22,24,29,0.93)',
        }}
      />
      {w.tapMode ? (
        <Text style={[s.hint, { top: cy - R - 104 }]}>
          {isLocked(block)
            ? 'Verrouillé : touche Déverr. pour changer la durée, le déplacer ou le supprimer.'
            : 'Touche une action. Verrou et Suppr. : garde le doigt dessus.'}
        </Text>
      ) : (
        <Text style={[s.hint, { top: cy - R - 104 }]}>Glisse sur une action, puis lâche</Text>
      )}
      {w.items.map((it, i) => {
        const hot = w.hover === it.key;
        const p = pts[i];
        const danger = it.key === 'del';
        const size = hot ? 70 : 60;
        const bg = it.disabled ? '#24262C' : hot ? (danger ? '#B42318' : C.accent) : '#2A2D35';
        const fg = it.disabled ? '#7C7F87' : hot ? (danger ? '#fff' : C.onAccent) : danger ? '#FF8A80' : '#fff';
        const content = (
          <>
            <Text style={[s.glyph, { color: fg }]}>{it.glyph}</Text>
            <Text style={[s.itemLabel, { color: fg }]} numberOfLines={1}>
              {it.label}
            </Text>
            {it.hold && !it.disabled ? <Text style={[s.holdText, { color: fg }]}>garder</Text> : null}
            {it.hold && !it.disabled && !hot ? <View style={s.holdMark} /> : null}
            {hot && it.hold && w.ring > 0 ? <Ring p={w.ring} /> : null}
          </>
        );
        const style = [
          s.item,
          { left: p.x - size / 2, top: p.y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: bg },
        ];
        if (!w.tapMode) return <View key={it.key} style={style}>{content}</View>;
        return (
          <Pressable
            key={it.key}
            style={style}
            disabled={it.disabled}
            accessibilityRole="button"
            accessibilityLabel={
              it.disabled
                ? `${it.label}, disponible dans la version 2`
                : it.hold
                  ? `${it.label}, garder appuyé une seconde`
                  : it.label
            }
            onPress={() => {
              if (!it.hold) return fire(it.key);
              if (sr)
                confirm(it.key === 'del' ? 'Supprimer ce bloc ?' : 'Changer le verrou ?', undefined, () => fire(it.key), 'Confirmer', 'Annuler');
            }}
            onPressIn={() => it.hold && !sr && startHold(it.key)}
            onPressOut={() => it.hold && !sr && stopHold()}
          >
            {content}
          </Pressable>
        );
      })}
      <View pointerEvents="none" style={[s.center, { left: cx - 44, top: cy - 44 }]}>
        <Text style={s.centerText} numberOfLines={2}>
          {block.kind === 'off' ? 'Indisponible' : block.title || '…'}
        </Text>
      </View>
    </View>
  );
}

function Ring({ p }: { p: number }) {
  // Anneau de progression sans SVG : deux demi-disques qui tournent.
  const deg = Math.min(1, p) * 360;
  return (
    <View pointerEvents="none" style={s.ringWrap}>
      <View style={[s.ringHalf, { transform: [{ rotate: `${Math.min(deg, 180)}deg` }] }]} />
      {deg > 180 ? <View style={[s.ringHalf, { transform: [{ rotate: `${deg}deg` }] }]} /> : null}
      <Text style={s.ringText}>{Math.round(p * 100)} %</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  hint: {
    position: 'absolute',
    left: 24,
    right: 24,
    textAlign: 'center',
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
  },
  item: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  glyph: { fontSize: 20, fontWeight: '800' },
  itemLabel: { fontSize: 10, fontWeight: '800', marginTop: 1 },
  holdMark: {
    ...StyleSheet.absoluteFill,
    borderRadius: 40,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.8)',
  },
  holdText: { fontSize: 9, fontWeight: '700', opacity: 0.85 },
  center: {
    position: 'absolute',
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#FBE3CD',
    borderWidth: 3,
    borderColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  centerText: { fontSize: 12, fontWeight: '800', color: C.onAccent, textAlign: 'center' },
  ringWrap: {
    position: 'absolute',
    left: -12,
    top: -12,
    right: -12,
    bottom: -12,
    borderRadius: 60,
    borderWidth: 5,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  ringHalf: {
    position: 'absolute',
    left: -5,
    top: -5,
    right: -5,
    bottom: -5,
    borderRadius: 60,
    borderWidth: 5,
    borderColor: 'transparent',
    borderTopColor: '#FF8A80',
    borderRightColor: '#FF8A80',
  },
  ringText: { position: 'absolute', bottom: -26, color: '#fff', fontSize: 11, fontWeight: '800' },
}));
