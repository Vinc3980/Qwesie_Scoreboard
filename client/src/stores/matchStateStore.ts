import { MatchState, MatchStatePatch, applyMatchStatePatch, TeamId } from '@qwesie/shared';

/**
 * Single match-state store shared by every control/console screen.
 *
 * Invariants
 *  - `serverState` is the newest snapshot seen from the server, chosen by
 *    revision. Anything with a lower revision is dropped, and an equal
 *    revision is treated as a duplicate (the existing object is kept).
 *  - `pendingOps` are taps that have not been acknowledged yet. The displayed
 *    state is `serverState` with those ops re-applied on top.
 *  - An op leaves `pendingOps` only when the server acknowledges it (explicit
 *    ack envelope or its `clientEventId` appears in the server state). A failed
 *    op is removed by itself; the display is rebuilt from `serverState`.
 */

export type OpKind = 'point' | 'action' | 'timeout' | 'sub' | 'undo' | 'startSet' | 'endSet' | 'status';

export interface PendingOp {
  clientEventId: string;
  clientSeq: number;
  key: string;
  kind: OpKind;
  createdAt: number;
  team?: TeamId;
  delta?: 1 | -1;
  action?: string;
  status?: string;
  playerId?: string;
  assistPlayerId?: string;
  /** Raw request body used by the sender (excluding clientEventId/clientSeq). */
  payload?: Record<string, any>;
}

export interface MatchStoreSnapshot {
  serverState: MatchState | null;
  pendingOps: PendingOp[];
}

/**
 * Marks a derived "server state + pending ops" view so it can never be
 * mistaken for a real server snapshot (e.g. when it is mirrored into a cache
 * and read back).
 */
const OPTIMISTIC_VIEW = Symbol.for('qwesie.optimisticView');

export function isOptimisticView(state: unknown): boolean {
  return !!state && (state as any)[OPTIMISTIC_VIEW] === true;
}

function markOptimisticView(state: MatchState): MatchState {
  try {
    Object.defineProperty(state, OPTIMISTIC_VIEW, { value: true, enumerable: false, configurable: true });
  } catch { /* frozen object: the hook-level guard still protects us */ }
  return state;
}

export function createSnapshot(): MatchStoreSnapshot {
  return { serverState: null, pendingOps: [] };
}

export function clientEventIdsInState(state: MatchState | null | undefined): Set<string> {
  const ids = new Set<string>();
  for (const e of (state as any)?.events || []) {
    const id = (e as any)?.clientEventId;
    if (id) ids.add(String(id));
  }
  return ids;
}

function removePending(snapshot: MatchStoreSnapshot, ids: Set<string>): MatchStoreSnapshot {
  if (!ids.size || !snapshot.pendingOps.length) return snapshot;
  const pendingOps = snapshot.pendingOps.filter((op) => !ids.has(op.clientEventId));
  if (pendingOps.length === snapshot.pendingOps.length) return snapshot;
  return { ...snapshot, pendingOps };
}

const STALE_PENDING_MS = 45_000;

function pruneStalePending(snapshot: MatchStoreSnapshot, now = Date.now()): MatchStoreSnapshot {
  if (!snapshot.pendingOps.length) return snapshot;
  const pendingOps = snapshot.pendingOps.filter((op) => (now - (op.createdAt || now)) < STALE_PENDING_MS);
  if (pendingOps.length === snapshot.pendingOps.length) return snapshot;
  return { ...snapshot, pendingOps };
}

function revisionOf(state: MatchState | null | undefined): number | null {
  if (!state) return null;
  return Number((state as any).revision ?? 0);
}

/**
 * Accept a full state only when it is strictly newer than the current one.
 *
 * Equal revisions are duplicates: socket echoes, focus refetches and poll
 * responses all rebuild `server_time`/`perf` on the server, so they are fresh
 * objects carrying exactly the same match data. Replacing the stored snapshot
 * with one of those makes `useMatch` mirror the display back into the query
 * cache, then seed the old cached object back into the store, forever
 * ("Maximum update depth exceeded", React #185).
 *
 * Acknowledgements are still applied for equal revisions: only the state
 * identity is kept, never replaced.
 */
export function ingestState(
  snapshot: MatchStoreSnapshot,
  incoming: MatchState | null | undefined,
  ackedClientEventIds: string[] = [],
): MatchStoreSnapshot {
  if (!incoming?.id) return snapshot;
  if (isOptimisticView(incoming)) return snapshot; // never treat a merged view as server truth
  if (snapshot.serverState === incoming && !ackedClientEventIds.length) return pruneStalePending(snapshot);
  const currentRev = revisionOf(snapshot.serverState);
  const incomingRev = revisionOf(incoming)!;
  if (currentRev !== null && incomingRev < currentRev) return pruneStalePending(snapshot);

  if (currentRev !== null && incomingRev === currentRev) {
    const ids = clientEventIdsInState(incoming);
    for (const id of ackedClientEventIds) if (id) ids.add(String(id));
    const next = ids.size ? removePending(snapshot, ids) : snapshot;
    return pruneStalePending(next);
  }

  const ids = clientEventIdsInState(incoming);
  for (const id of ackedClientEventIds) if (id) ids.add(String(id));
  return pruneStalePending(removePending({ ...snapshot, serverState: incoming }, ids));
}

/**
 * Apply a compact patch. `applyMatchStatePatch` already rejects lower
 * revisions; we additionally drop the op carried by `lastEvent.clientEventId`
 * so the patch is never counted twice.
 */
export function ingestPatch(
  snapshot: MatchStoreSnapshot,
  patch: MatchStatePatch | null | undefined,
): MatchStoreSnapshot {
  if (!patch?.id || !snapshot.serverState) return snapshot;
  const next = applyMatchStatePatch(snapshot.serverState, patch);
  if (next === snapshot.serverState) return snapshot; // stale (or wrong match)
  const ids = new Set<string>();
  const last = (patch as any).lastEvent;
  if (last?.clientEventId) ids.add(String(last.clientEventId));
  return removePending({ ...snapshot, serverState: next }, ids);
}

/** Add a new pending op. Duplicate clientEventIds are ignored. */
export function enqueueOp(snapshot: MatchStoreSnapshot, op: PendingOp): MatchStoreSnapshot {
  if (!op?.clientEventId) return snapshot;
  if (snapshot.pendingOps.some((p) => p.clientEventId === op.clientEventId)) return snapshot;
  return { ...snapshot, pendingOps: [...snapshot.pendingOps, op] };
}

/** Remove acknowledged ops (by clientEventId). */
export function ackOps(snapshot: MatchStoreSnapshot, ids: string[]): MatchStoreSnapshot {
  return removePending(snapshot, new Set(ids.filter(Boolean).map(String)));
}

/** Remove exactly one failed op; no snapshot restore. */
export function failOp(snapshot: MatchStoreSnapshot, clientEventId: string): MatchStoreSnapshot {
  const pendingOps = snapshot.pendingOps.filter((op) => op.clientEventId !== clientEventId);
  if (pendingOps.length === snapshot.pendingOps.length) return snapshot;
  return { ...snapshot, pendingOps };
}

const SCORING_ACTIONS = new Set(['KILL', 'ACE', 'BLOCK', 'POINT']);

function applyPointToState(state: MatchState, team: TeamId, delta: number): MatchState {
  if (!state.teams?.[team]) return state;
  const idx = Math.max(0, Math.min(4, (state.current_set || 1) - 1));
  const setScores = {
    A: [...(state.set_scores?.A || [0, 0, 0, 0, 0])],
    B: [...(state.set_scores?.B || [0, 0, 0, 0, 0])],
  };
  while (setScores.A.length < 5) setScores.A.push(0);
  while (setScores.B.length < 5) setScores.B.push(0);
  setScores[team][idx] = Math.max(0, (setScores[team][idx] || 0) + delta);
  const teamScore = Math.max(0, (state.teams[team].score || 0) + delta);
  return {
    ...state,
    teams: {
      ...state.teams,
      [team]: { ...state.teams[team], score: teamScore },
    },
    set_scores: setScores,
    server: delta > 0 ? team : state.server,
  };
}

/** Applies one pending op on top of a (possibly newer) server snapshot. */
export function applyOp(state: MatchState, op: PendingOp): MatchState {
  if (op.kind === 'point' && op.team) {
    return applyPointToState(state, op.team, op.delta ?? 1);
  }
  if (op.kind === 'action' && op.team) {
    const action = String(op.action || '').toUpperCase();
    if (SCORING_ACTIONS.has(action)) return applyPointToState(state, op.team, 1);
    if (action === 'ATTACK_ERROR') {
      const other: TeamId = op.team === 'A' ? 'B' : 'A';
      return applyPointToState(state, other, 1);
    }
  }
  // timeout / sub / undo / set / status do not change the score optimistically;
  // they still show a pending indicator until acknowledged.
  return state;
}

/** The state every screen should render: server snapshot + pending taps. */
export function selectDisplayState(snapshot: MatchStoreSnapshot): MatchState | null {
  if (!snapshot.serverState) return null;
  let state = snapshot.serverState;
  for (const op of snapshot.pendingOps) state = applyOp(state, op);
  return state === snapshot.serverState ? state : markOptimisticView(state);
}

export function pendingCount(snapshot: MatchStoreSnapshot): number {
  return snapshot.pendingOps.length;
}

// ---------------------------------------------------------------------------
// Registry: one store per match id, shared across screens via useSyncExternalStore.
// ---------------------------------------------------------------------------

type Listener = () => void;

interface Entry {
  snapshot: MatchStoreSnapshot;
  listeners: Set<Listener>;
  seq: number;
}

const entries = new Map<string, Entry>();

function entryFor(matchId: string): Entry {
  let entry = entries.get(matchId);
  if (!entry) {
    entry = { snapshot: createSnapshot(), listeners: new Set(), seq: 0 };
    entries.set(matchId, entry);
  }
  return entry;
}

function commit(matchId: string, next: MatchStoreSnapshot): void {
  const entry = entryFor(matchId);
  if (next === entry.snapshot) return;
  entry.snapshot = next;
  for (const listener of entry.listeners) listener();
}

export function getSnapshot(matchId: string): MatchStoreSnapshot {
  return entryFor(matchId).snapshot;
}

export function subscribe(matchId: string, listener: Listener): () => void {
  const entry = entryFor(matchId);
  entry.listeners.add(listener);
  return () => { entry.listeners.delete(listener); };
}

export function nextClientSeq(matchId: string): number {
  const entry = entryFor(matchId);
  entry.seq += 1;
  return entry.seq;
}

export const matchStateStore = {
  getSnapshot,
  subscribe,
  nextClientSeq,
  ingestState(matchId: string, state: MatchState | null | undefined, ackedClientEventIds: string[] = []) {
    commit(matchId, ingestState(getSnapshot(matchId), state, ackedClientEventIds));
  },
  ingestPatch(matchId: string, patch: MatchStatePatch | null | undefined) {
    commit(matchId, ingestPatch(getSnapshot(matchId), patch));
  },
  enqueue(matchId: string, op: PendingOp) {
    commit(matchId, enqueueOp(getSnapshot(matchId), op));
  },
  ack(matchId: string, ids: string[]) {
    commit(matchId, ackOps(getSnapshot(matchId), ids));
  },
  fail(matchId: string, clientEventId: string) {
    commit(matchId, failOp(getSnapshot(matchId), clientEventId));
  },
  clearPending(matchId: string) {
    const snap = getSnapshot(matchId);
    if (!snap.pendingOps.length) return;
    commit(matchId, { ...snap, pendingOps: [] });
  },
  getPendingOps(matchId: string) {
    return getSnapshot(matchId).pendingOps;
  },
  /** Drop a match's store when leaving it (keeps memory bounded). */
  forget(matchId: string) {
    entries.delete(matchId);
  },
};
