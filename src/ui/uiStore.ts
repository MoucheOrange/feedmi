// État d'interface éphémère : feuille ouverte, bulle de retour, mesures.
import { frenchSpaces } from '../model/text';
import { ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';
import { create } from 'zustand';

interface UI {
  sheet: ReactNode | null;
  bubble: { text: string; key: number } | null;
  /** Question de confirmation affichée dans l'app (sur le web, où les fenêtres du navigateur peuvent être bloquées). */
  ask: { title: string; message?: string; onOk: () => void; okLabel: string; cancelLabel: string } | null;
  /** Position de la vue racine dans la fenêtre (pour la roue). */
  root: { x: number; y: number; w: number; h: number };
  bottomInset: number;
  openSheet: (n: ReactNode) => void;
  closeSheet: () => void;
  say: (text: string) => void;
}

export const useUI = create<UI>()((set) => ({
  sheet: null,
  bubble: null,
  ask: null,
  root: { x: 0, y: 0, w: 0, h: 0 },
  bottomInset: 0,
  openSheet: (n) => set({ sheet: n }),
  closeSheet: () => set({ sheet: null }),
  say: (raw) => {
    const text = frenchSpaces(raw);
    set({ bubble: { text, key: Date.now() } });
    AccessibilityInfo.announceForAccessibility(text);
  },
}));

export const say = (t: string) => useUI.getState().say(t);
export const openSheet = (n: ReactNode) => useUI.getState().openSheet(n);
export const closeSheet = () => useUI.getState().closeSheet();
