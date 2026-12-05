import { MatchState, MutationResult } from '@qwesie/shared';
import { matchApi } from '../services/api.js';
import { matchStateStore, PendingOp } from '../stores/matchStateStore.js';

/**
 * Per-match FIFO sender.
 *
 * Taps are appended to `matchStateStore` immediately (so the score reacts on
 * the next paint) and then sent one at a time. The server serializes writes per
 * match too, so the acked revisions arrive in the same order the taps were
 * made. If an earlier request fails, only that op is removed; later taps keep
 * their place in the queue.
 *
 * The tail is kept per match so two consoles mounted on one screen still share
 * a single ordered stream.
 */

const tails = new Map<string, Promise<unknown>>();

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    p.then((v) => { window.clearTimeout(t); resolve(v); }, (e) => { window.clearTimeout(t); reject(e); });
  });
}

async function dispatch(matchId: string, op: PendingOp): Promise<MutationResult<MatchState>> {
  const run = (): Promise<MutationResult<MatchState>> => {
    switch (op.kind) {
      case 'point':
        return matchApi.point({ team: op.team!, delta: op.delta ?? 1, clientEventId: op.clientEventId, clientSeq: op.clientSeq } as any, matchId);
      case 'action':
        return matchApi.action({ team: op.team!, action: op.action!, playerId: op.playerId, assistPlayerId: op.assistPlayerId, clientEventId: op.clientEventId, clientSeq: op.clientSeq } as any, matchId);
      case 'timeout':
        return matchApi.timeout({ team: op.team!, clientEventId: op.clientEventId, clientSeq: op.clientSeq } as any, matchId);
      case 'sub':
        return matchApi.substitution({ team: op.team!, ...(op.payload || {}), clientEventId: op.clientEventId, clientSeq: op.clientSeq } as any, matchId);
      case 'undo':
        return matchApi.undo(matchId, op.clientEventId);
      case 'startSet':
        return matchApi.startSet(matchId, { ...(op.payload || {}), clientEventId: op.clientEventId } as any);
      case 'endSet':
        return matchApi.endSet(matchId, { ...(op.payload || {}), clientEventId: op.clientEventId } as any);
      case 'status':
        return matchApi.setStatus(op.status as any, matchId);
      default:
        return Promise.reject(new Error(`Unsupported op: ${op.kind}`));
    }
  };
  // Prevent permanent "syncing N" when a request hangs (sleeping tab/proxy stall).
  return withTimeout(run(), 15000, `Match op ${op.kind}`);
}

/** Enqueue an op for optimistic display and send it in FIFO order. */
export function enqueueMatchOp(matchId: string, op: PendingOp): Promise<MutationResult<MatchState>> {
  if (!matchId) return Promise.reject(new Error('No active match'));
  matchStateStore.enqueue(matchId, op);

  const prev = tails.get(matchId) || Promise.resolve();
  const result = new Promise<MutationResult<MatchState>>((resolve, reject) => {
    prev
      .then(async () => {
        try {
          const res = await dispatch(matchId, op);
          const acked = res.ack?.ackedClientEventIds || [];
          // Explicit ack, plus implicit acks from state.events[].clientEventId.
          matchStateStore.ingestState(matchId, res.state, acked);
          resolve(res);
        } catch (err) {
          matchStateStore.fail(matchId, op.clientEventId);
          reject(err);
        }
      })
      .catch(reject);
  });

  // Keep the chain alive even when a link rejects.
  tails.set(matchId, result.then(() => undefined, () => undefined));
  return result;
}

/** Visible for tests: drops a match's FIFO chain. */
export function resetMatchOpsQueue(matchId?: string): void {
  if (matchId) tails.delete(matchId);
  else tails.clear();
}
