import { useMemo } from 'react';
import { useStore } from '../model/store';
import { askBlocks, sharedBlocks } from './shared';
import { useMulti } from './store';

/** Mes séances partagées et les propositions d'amis proches, en blocs prêts pour la grille, les jauges et les alertes. */
export function useSharedBlocks() {
  const sessions = useMulti((m) => m.sessions);
  const props = useMulti((m) => m.blockProposals);
  const me = useMulti((m) => m.profile?.id);
  const shares = useMulti((m) => m.shares);
  const mine = useStore((s) => s.blocks);
  return useMemo(() => [...sharedBlocks(sessions, me, shares), ...askBlocks(props ?? [], me, mine)], [sessions, props, me, shares, mine]);
}
