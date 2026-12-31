import { useMemo } from 'react';
import { sharedBlocks } from './shared';
import { useMulti } from './store';

/** Mes séances partagées, en blocs prêts pour la grille, les jauges et les alertes. */
export function useSharedBlocks() {
  const sessions = useMulti((m) => m.sessions);
  const me = useMulti((m) => m.profile?.id);
  const shares = useMulti((m) => m.shares);
  return useMemo(() => sharedBlocks(sessions, me, shares), [sessions, me, shares]);
}
