// État de l'app, gardé sur le téléphone. Hors ligne d'abord : tout est local
// en version 1. L'historique Annuler / Rétablir reste en mémoire, comme prévu.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { Block, DayTemplate, Routine, Settings, TemplateBlock, WeekTemplate } from './types';

const HISTORY_MAX = 200;

interface Clip {
  day?: TemplateBlock[];
  week?: TemplateBlock[][];
}

interface State {
  routines: Routine[];
  blocks: Block[];
  dayTemplates: DayTemplate[];
  weekTemplates: WeekTemplate[];
  settings: Settings;
  clip: Clip;
  past: Block[][];
  future: Block[][];
  hydrated: boolean;

  /** Remplace les blocs et enregistre l'étape pour Annuler. */
  commit: (next: Block[]) => void;
  undo: () => boolean;
  redo: () => boolean;
  saveRoutine: (r: Routine) => void;
  deleteRoutine: (id: string) => void;
  saveDayTemplate: (t: DayTemplate) => void;
  saveWeekTemplate: (t: WeekTemplate, makeDefault: boolean) => void;
  deleteTemplate: (id: string) => void;
  setSettings: (patch: Partial<Settings>) => void;
  setClip: (c: Clip) => void;
}

const defaultSettings: Settings = {
  defaultWeekTemplateId: null,
  dismissedProposals: [],
  reviewedWeeks: [],
  wakeup: { enabled: false, weekday: 7 * 60, weekend: 9 * 60 },
  eventAlert: 'alarm',
  eventLeadMin: 60,
};

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      routines: [],
      blocks: [],
      dayTemplates: [],
      weekTemplates: [],
      settings: defaultSettings,
      clip: {},
      past: [],
      future: [],
      hydrated: false,

      commit: (next) =>
        set((s) => ({ blocks: next, past: [...s.past, s.blocks].slice(-HISTORY_MAX), future: [] })),

      undo: () => {
        const { past, blocks, future } = get();
        if (!past.length) return false;
        set({ blocks: past[past.length - 1], past: past.slice(0, -1), future: [blocks, ...future] });
        return true;
      },

      redo: () => {
        const { past, blocks, future } = get();
        if (!future.length) return false;
        set({ blocks: future[0], future: future.slice(1), past: [...past, blocks] });
        return true;
      },

      saveRoutine: (r) =>
        set((s) => ({
          routines: s.routines.some((x) => x.id === r.id)
            ? s.routines.map((x) => (x.id === r.id ? r : x))
            : [...s.routines, r],
        })),

      // Les séances de la routine supprimée deviennent des événements ponctuels :
      // rien ne disparaît de la grille sans qu'on l'ait demandé.
      deleteRoutine: (id) =>
        set((s) => {
          const r = s.routines.find((x) => x.id === id);
          return {
            routines: s.routines.filter((x) => x.id !== id),
            blocks: s.blocks.map((b) =>
              b.routineId === id ? { ...b, routineId: null, kind: 'event', title: b.title || r?.name || 'Événement' } : b,
            ),
            past: [],
            future: [],
          };
        }),

      saveDayTemplate: (t) =>
        set((s) => ({ dayTemplates: [...s.dayTemplates.filter((x) => x.id !== t.id), t] })),

      saveWeekTemplate: (t, makeDefault) =>
        set((s) => ({
          weekTemplates: [...s.weekTemplates.filter((x) => x.id !== t.id), t],
          settings: makeDefault || !s.settings.defaultWeekTemplateId ? { ...s.settings, defaultWeekTemplateId: t.id } : s.settings,
        })),

      deleteTemplate: (id) =>
        set((s) => ({
          dayTemplates: s.dayTemplates.filter((x) => x.id !== id),
          weekTemplates: s.weekTemplates.filter((x) => x.id !== id),
          settings:
            s.settings.defaultWeekTemplateId === id ? { ...s.settings, defaultWeekTemplateId: null } : s.settings,
        })),

      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      setClip: (c) => set({ clip: c }),
    }),
    {
      name: 'feedmi-v1',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        routines: s.routines,
        blocks: s.blocks,
        dayTemplates: s.dayTemplates,
        weekTemplates: s.weekTemplates,
        settings: s.settings,
      }),
      onRehydrateStorage: () => () => {
        // Différé : sur un stockage synchrone, la réhydratation a lieu pendant create().
        setTimeout(() => useStore.setState({ hydrated: true }), 0);
      },
    },
  ),
);
