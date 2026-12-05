import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { matchApi } from '../services/api.js';
import { getSocket } from '../services/socket.js';
import {
  MatchState,
  MatchStatePatch,
  SOCKET_EVENTS,
  PointMutationInput,
  ActionMutationInput,
  TimeoutMutationInput,
  SubstitutionMutationInput,
  MatchSetupInput,
  MatchInfoInput,
} from '@qwesie/shared';
import { useNotification } from '../contexts/NotificationContext.js';
import { matchStateStore, PendingOp } from '../stores/matchStateStore.js';
import { useMatchStore } from './useMatchStore.js';
import { enqueueMatchOp } from './useMatchOps.js';

const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

type StatusInput = 'LIVE' | 'PAUSED' | 'SUSPENDED' | 'READY' | 'SCHEDULED';

/**
 * Shared match hook.
 *
 * All screens read from `matchStateStore`, so a tap shown as 17 on one console
 * stays 17 everywhere until the server confirms it. Socket snapshots, patches,
 * polls and HTTP responses are only accepted when their revision is not older
 * than the store's current one.
 */
export function useMatch(matchId?: string) {
  const queryClient = useQueryClient();
  const notify = useNotification();
  const socket = getSocket();

  // Read the latest notifier without making the socket lifecycle depend on its
  // identity: a new toast must never re-run the join/leave effect.
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  const query = useQuery({
    queryKey: ['match', matchId || 'current'],
    queryFn: () => (matchId ? matchApi.getMatchById(matchId) : matchApi.getCurrentMatch()),
    refetchInterval: false, // We rely on real-time Socket.IO push
  });

  const resolvedId = query.data?.id || matchId || '';
  const { display, snapshot, pendingCount, isPending } = useMatchStore(resolvedId || undefined);

  // Seed the store from the initial GET (revision-gated, so it cannot regress).
  // Skip objects we mirrored into the cache ourselves: those already carry the
  // optimistic pending ops and re-ingesting them would count them twice.
  useEffect(() => {
    if (!query.data?.id) return;
    if (display && query.data === display) return;
    matchStateStore.ingestState(query.data.id, query.data);
  }, [query.data, display]);

  // Mirror the merged display into the query cache for legacy read-only screens.
  useEffect(() => {
    if (!display?.id) return;
    queryClient.setQueryData(['match', matchId || 'current'], display);
    queryClient.setQueryData(['match', display.id], display);
  }, [display, matchId, queryClient]);

  // Socket.IO synchronization → store only.
  useEffect(() => {
    if (resolvedId) socket.emit(SOCKET_EVENTS.MATCH_JOIN, resolvedId);

    const handleState = (state: MatchState) => {
      if (state?.id) matchStateStore.ingestState(state.id, state);
    };
    const handlePatch = (patch: MatchStatePatch) => {
      if (patch?.id) matchStateStore.ingestPatch(patch.id, patch);
    };
    const handleError = (data: { message: string }) => notifyRef.current.error(data.message);

    socket.on(SOCKET_EVENTS.MATCH_STATE, handleState);
    socket.on(SOCKET_EVENTS.MATCH_STATE_PATCH as any, handlePatch);
    socket.on(SOCKET_EVENTS.MATCH_ERROR, handleError);
    return () => {
      if (resolvedId) socket.emit(SOCKET_EVENTS.MATCH_LEAVE, resolvedId);
      socket.off(SOCKET_EVENTS.MATCH_STATE, handleState);
      socket.off(SOCKET_EVENTS.MATCH_STATE_PATCH as any, handlePatch);
      socket.off(SOCKET_EVENTS.MATCH_ERROR, handleError);
    };
  }, [resolvedId, socket]);

  const enqueue = useCallback(
    (partial: Omit<PendingOp, 'clientEventId' | 'clientSeq' | 'createdAt'>) => {
      if (!resolvedId) return Promise.reject(new Error('Match not ready'));
      const op: PendingOp = {
        ...partial,
        clientEventId: uuid(),
        clientSeq: matchStateStore.nextClientSeq(resolvedId),
        createdAt: Date.now(),
      };
      return enqueueMatchOp(resolvedId, op);
    },
    [resolvedId],
  );

  const fire = useCallback((p: Promise<unknown>) => {
    void p.catch((err: any) => notify.error(err?.message || 'Action failed'));
  }, [notify]);

  // ---- mutation facade (kept for screens that call `mutations.*`) ----
  const point = useCallback((data: PointMutationInput) => {
    fire(enqueue({ key: `pt-${data.team}-${data.delta ?? 1}`, kind: 'point', team: data.team, delta: data.delta ?? 1 }));
  }, [enqueue, fire]);

  const action = useCallback((data: ActionMutationInput) => {
    fire(enqueue({ key: `act-${data.team}-${String(data.action).toUpperCase()}`, kind: 'action', team: data.team, action: data.action }));
  }, [enqueue, fire]);

  const timeout = useCallback((data: TimeoutMutationInput) => {
    fire(enqueue({ key: `to-${data.team}`, kind: 'timeout', team: data.team }));
  }, [enqueue, fire]);

  const substitution = useCallback((data: SubstitutionMutationInput & { playerOutId?: string; playerInId?: string }) => {
    fire(enqueue({ key: `sub-${data.team}`, kind: 'sub', team: data.team, payload: { playerOutId: data.playerOutId, playerInId: data.playerInId } }));
  }, [enqueue, fire]);

  const startSet = useCallback((data?: { setNumber?: number; servingSide?: 'A' | 'B' }) => {
    fire(enqueue({ key: 'start-set', kind: 'startSet', payload: data || {} }));
  }, [enqueue, fire]);

  const endSet = useCallback((data?: { force?: boolean; reason?: string }) => {
    fire(enqueue({ key: 'end-set', kind: 'endSet', payload: data || {} }));
  }, [enqueue, fire]);

  const setStatus = useCallback((status: StatusInput) => {
    fire(enqueue({ key: 'status', kind: 'status', status }));
  }, [enqueue, fire]);

  const setup = useCallback((data: MatchSetupInput) => {
    if (!resolvedId) return;
    void matchApi.setup(data, resolvedId)
      .then((res) => { matchStateStore.ingestState(resolvedId, res.state, res.ack.ackedClientEventIds); notify.success('Match setup saved'); })
      .catch((err: any) => notify.error(err?.message || 'Action failed'));
  }, [resolvedId, notify]);

  const info = useCallback((data: MatchInfoInput) => {
    if (!resolvedId) return;
    void matchApi.info(data, resolvedId)
      .then((res) => { matchStateStore.ingestState(resolvedId, res.state, res.ack.ackedClientEventIds); notify.success('Match information updated'); })
      .catch((err: any) => notify.error(err?.message || 'Action failed'));
  }, [resolvedId, notify]);

  return {
    match: display ?? undefined,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    pendingCount,
    isPending,
    store: { display, snapshot },
    mutations: {
      point,
      action,
      timeout,
      substitution,
      startSet,
      endSet,
      setup,
      info,
      setStatus,
      isPending,
    },
  };
}
