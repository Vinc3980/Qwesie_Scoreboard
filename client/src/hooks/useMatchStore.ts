import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  createSnapshot,
  getSnapshot,
  MatchStoreSnapshot,
  selectDisplayState,
  subscribe,
} from '../stores/matchStateStore.js';

const EMPTY: MatchStoreSnapshot = createSnapshot();

/**
 * Subscribes a screen to the shared match store.
 * Returns the raw snapshot (stable between commits) and the merged display
 * state (server snapshot + unacknowledged taps).
 */
export function useMatchStore(matchId?: string) {
  const sub = useCallback(
    (cb: () => void) => (matchId ? subscribe(matchId, cb) : () => {}),
    [matchId],
  );
  const get = useCallback(() => (matchId ? getSnapshot(matchId) : EMPTY), [matchId]);
  const snapshot = useSyncExternalStore(sub, get, get);
  const display = useMemo(() => selectDisplayState(snapshot), [snapshot]);
  return {
    snapshot,
    display,
    pendingOps: snapshot.pendingOps,
    pendingCount: snapshot.pendingOps.length,
    isPending: snapshot.pendingOps.length > 0,
  };
}
