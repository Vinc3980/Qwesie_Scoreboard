import { describe, expect, it } from 'vitest';
import { MatchState } from '@qwesie/shared';
import {
  ackOps,
  applyOp,
  createSnapshot,
  enqueueOp,
  failOp,
  ingestState,
  selectDisplayState,
  PendingOp,
} from './matchStateStore.js';

function makeState(revision: number, score = 7): MatchState {
  return {
    id: 'm1',
    status: 'LIVE',
    winner: null,
    teams: {
      A: { score, name: 'A', shortName: 'A', setsWon: 0, timeoutsLeft: 2, subsLeft: 6, lineup: [], bench: [] } as any,
      B: { score: 0, name: 'B', shortName: 'B', setsWon: 0, timeoutsLeft: 2, subsLeft: 6, lineup: [], bench: [] } as any,
    },
    current_set: 1,
    max_sets: 5,
    set_scores: { A: [score, 0, 0, 0, 0], B: [0, 0, 0, 0, 0] },
    setHistory: [],
    server: 'A',
    tournament: 'Test',
    division: 'T',
    court: '1',
    match_no: '1',
    match_date: new Date().toISOString(),
    referee1: '',
    referee2: '',
    started_at: new Date().toISOString(),
    ended_at: null,
    server_time: new Date().toISOString(),
    events: [],
    flags: {} as any,
    revision,
    lastEvent: null,
    rules: {} as any,
  } as unknown as MatchState;
}

function op(partial: Partial<PendingOp> & { clientEventId: string; clientSeq: number }): PendingOp {
  return { key: `k-${partial.clientEventId}`, kind: 'point', createdAt: Date.now(), team: 'A', delta: 1, ...partial } as PendingOp;
}

/** A full state that already contains the given clientEventIds as events. */
function stateWithEvents(revision: number, score: number, ids: string[]): MatchState {
  const s = makeState(revision, score);
  s.events = ids.map((id, i) => ({ id: `e${i}`, seq: i + 1, team: 'A', action: 'POINT_AWARDED', time: '', clientEventId: id } as any));
  return s;
}

describe('matchStateStore reducer', () => {
  it('ten rapid +1 taps display 7 -> 17 with no drop-back', () => {
    let snap = createSnapshot();
    snap = ingestState(snap, makeState(1, 7));
    for (let i = 0; i < 10; i++) snap = enqueueOp(snap, op({ clientEventId: `p${i}`, clientSeq: i }));
    expect(selectDisplayState(snap)!.teams.A.score).toBe(17);

    // Server confirms one at a time; each ack removes exactly that op.
    for (let i = 0; i < 10; i++) {
      snap = ingestState(snap, stateWithEvents(2 + i, 8 + i, [`p${i}`]));
      expect(selectDisplayState(snap)!.teams.A.score).toBe(17); // never dips
    }
    expect(snap.pendingOps).toHaveLength(0);
    expect(selectDisplayState(snap)!.teams.A.score).toBe(17);
  });

  it('drops an older revision and never displays it', () => {
    let snap = createSnapshot();
    snap = ingestState(snap, makeState(5, 12));
    snap = ingestState(snap, makeState(4, 9)); // stale rollback attempt
    expect(snap.serverState!.revision).toBe(5);
    expect(selectDisplayState(snap)!.teams.A.score).toBe(12);
  });

  it('accepts an out-of-order newer response but ignores the late older one', () => {
    let snap = createSnapshot();
    snap = ingestState(snap, makeState(1, 7));
    snap = enqueueOp(snap, op({ clientEventId: 'a', clientSeq: 1 }));
    snap = enqueueOp(snap, op({ clientEventId: 'b', clientSeq: 2 }));

    // Response for b (revision 3) lands before response for a (revision 2).
    snap = ingestState(snap, stateWithEvents(3, 9, ['a', 'b']));
    expect(snap.pendingOps).toHaveLength(0);
    expect(selectDisplayState(snap)!.teams.A.score).toBe(9);

    snap = ingestState(snap, stateWithEvents(2, 8, ['a'])); // late + older
    expect(snap.serverState!.revision).toBe(3);
    expect(selectDisplayState(snap)!.teams.A.score).toBe(9);
  });

  it('de-duplicates the same clientEventId', () => {
    let snap = createSnapshot();
    snap = ingestState(snap, makeState(1, 7));
    snap = enqueueOp(snap, op({ clientEventId: 'dup', clientSeq: 1 }));
    snap = enqueueOp(snap, op({ clientEventId: 'dup', clientSeq: 1 }));
    expect(snap.pendingOps).toHaveLength(1);
    expect(selectDisplayState(snap)!.teams.A.score).toBe(8);
  });

  it('removes a failed op alone and rebuilds from server state', () => {
    let snap = createSnapshot();
    snap = ingestState(snap, makeState(1, 7));
    snap = enqueueOp(snap, op({ clientEventId: 'ok', clientSeq: 1 }));
    snap = enqueueOp(snap, op({ clientEventId: 'bad', clientSeq: 2 }));
    expect(selectDisplayState(snap)!.teams.A.score).toBe(9);

    snap = failOp(snap, 'bad');
    expect(snap.pendingOps.map((p) => p.clientEventId)).toEqual(['ok']);
    expect(selectDisplayState(snap)!.teams.A.score).toBe(8);
  });

  it('mixed +1 and -1 keeps the arithmetic exact', () => {
    let snap = createSnapshot();
    snap = ingestState(snap, makeState(1, 7));
    snap = enqueueOp(snap, op({ clientEventId: 'a1', clientSeq: 1 }));
    snap = enqueueOp(snap, op({ clientEventId: 'a2', clientSeq: 2 }));
    snap = enqueueOp(snap, op({ clientEventId: 'b1', clientSeq: 3, team: 'B' }));
    snap = enqueueOp(snap, op({ clientEventId: 'a3', clientSeq: 4, delta: -1 }));
    const display = selectDisplayState(snap)!;
    expect(display.teams.A.score).toBe(8); // 7 + 1 + 1 - 1
    expect(display.teams.B.score).toBe(1);
  });

  it('never goes below zero on -1 taps', () => {
    let snap = createSnapshot();
    snap = ingestState(snap, makeState(1, 0));
    snap = enqueueOp(snap, op({ clientEventId: 'neg', clientSeq: 1, delta: -1 }));
    expect(selectDisplayState(snap)!.teams.A.score).toBe(0);
  });

  it('implicit ack via state.events removes pending ops (no double count)', () => {
    let snap = createSnapshot();
    snap = ingestState(snap, makeState(1, 7));
    snap = enqueueOp(snap, op({ clientEventId: 'x', clientSeq: 1 }));
    // Server state already includes the event but no explicit ack list.
    snap = ingestState(snap, stateWithEvents(2, 8, ['x']));
    expect(snap.pendingOps).toHaveLength(0);
    expect(selectDisplayState(snap)!.teams.A.score).toBe(8);
  });

  it('applies a minus op to the correct team and clamps', () => {
    const state = makeState(3, 2);
    const next = applyOp(state, op({ clientEventId: 'z', clientSeq: 1, delta: -1 }));
    expect(next.teams.A.score).toBe(1);
    expect(next.set_scores.A[0]).toBe(1);
  });

  it('re-ingesting the mirrored display does not double count pending ops', () => {
    let snap = createSnapshot();
    snap = ingestState(snap, makeState(1, 7));
    snap = enqueueOp(snap, op({ clientEventId: 'mirror', clientSeq: 1 }));
    const display = selectDisplayState(snap)!;
    expect(display.teams.A.score).toBe(8);

    // useMatch mirrors `display` into the React Query cache; the same object can
    // come back through the seed effect. It must not become the server state.
    const next = ingestState(snap, display);
    expect(next).toBe(snap);
    expect(selectDisplayState(next)!.teams.A.score).toBe(8);
  });

  it('ackOps is idempotent for unknown ids', () => {    let snap = createSnapshot();
    snap = ingestState(snap, makeState(1, 7));
    snap = enqueueOp(snap, op({ clientEventId: 'keep', clientSeq: 1 }));
    snap = ackOps(snap, ['nope']);
    expect(snap.pendingOps).toHaveLength(1);
  });
});
