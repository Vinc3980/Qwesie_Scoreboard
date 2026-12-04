import { describe, expect, it } from 'vitest';
import {
  createSnapshot,
  ingestState,
  ingestPatch,
  enqueueOp,
  ackOps,
  failOp,
  selectDisplayState,
  pendingCount,
} from './matchStateStore.js';

function mkState(overrides: any = {}) {
  return {
    id: 'm1',
    revision: 1,
    current_set: 1,
    server: 'A',
    teams: {
      A: { id: 'ta', name: 'A', score: 0 },
      B: { id: 'tb', name: 'B', score: 0 },
    },
    set_scores: { A: [0,0,0,0,0], B: [0,0,0,0,0] },
    events: [],
    ...overrides,
  } as any;
}

function op(overrides: any = {}) {
  return {
    clientEventId: 'c1',
    clientSeq: 1,
    key: 'tap-1',
    kind: 'point',
    createdAt: Date.now(),
    team: 'A',
    delta: 1,
    ...overrides,
  } as any;
}

describe('matchStateStore', () => {
  it('drops out-of-order older full state updates', () => {
    let s = createSnapshot();
    s = ingestState(s, mkState({ revision: 5, teams: { A: { id: 'ta', score: 5 }, B: { id: 'tb', score: 3 } }, set_scores: { A:[5,0,0,0,0], B:[3,0,0,0,0] } }));
    const newer = selectDisplayState(s);
    s = ingestState(s, mkState({ revision: 4, teams: { A: { id: 'ta', score: 4 }, B: { id: 'tb', score: 3 } }, set_scores: { A:[4,0,0,0,0], B:[3,0,0,0,0] } }));
    expect(selectDisplayState(s)).toEqual(newer);
    expect(s.serverState?.revision).toBe(5);
  });

  it('ignores duplicate pending ops by clientEventId', () => {
    let s = createSnapshot();
    s = ingestState(s, mkState());
    s = enqueueOp(s, op({ clientEventId: 'dup', clientSeq: 1 }));
    s = enqueueOp(s, op({ clientEventId: 'dup', clientSeq: 2, team: 'B' }));
    expect(pendingCount(s)).toBe(1);
    expect(s.pendingOps[0].team).toBe('A');
  });

  it('keeps the existing snapshot for an equal-revision duplicate object', () => {
    const first = mkState({ revision: 7 });
    let s = ingestState(createSnapshot(), first);
    const before = s;
    s = ingestState(s, JSON.parse(JSON.stringify(first)));
    expect(s).toBe(before);
  });

  it('applies acknowledgements from an equal-revision state without replacing it', () => {
    let s = ingestState(createSnapshot(), mkState({ revision: 3 }));
    s = enqueueOp(s, op({ clientEventId: 'ack-me' }));
    const serverState = s.serverState;
    s = ingestState(s, JSON.parse(JSON.stringify(s.serverState)), ['ack-me']);
    expect(s.serverState).toBe(serverState);
    expect(pendingCount(s)).toBe(0);
  });

  it('removes failed op and rebuilds display from server snapshot', () => {
    let s = createSnapshot();
    s = ingestState(s, mkState({ revision: 1, teams: { A: { id:'ta', score: 10 }, B:{ id:'tb', score: 8 } }, set_scores: { A:[10,0,0,0,0], B:[8,0,0,0,0] } }));
    s = enqueueOp(s, op({ clientEventId: 'p1', team: 'A', delta: 1 }));
    expect(selectDisplayState(s)?.teams.A.score).toBe(11);
    s = failOp(s, 'p1');
    expect(pendingCount(s)).toBe(0);
    expect(selectDisplayState(s)?.teams.A.score).toBe(10);
  });

  it('acks pending op when server state includes clientEventId', () => {
    let s = createSnapshot();
    s = ingestState(s, mkState({ revision: 1 }));
    s = enqueueOp(s, op({ clientEventId: 'p1', team: 'A', delta: 1 }));
    expect(pendingCount(s)).toBe(1);
    s = ingestState(s, mkState({ revision: 2, teams: { A:{id:'ta',score:1}, B:{id:'tb',score:0} }, set_scores: { A:[1,0,0,0,0], B:[0,0,0,0,0] }, events: [{ clientEventId: 'p1' }] }));
    expect(pendingCount(s)).toBe(0);
    expect(selectDisplayState(s)?.teams.A.score).toBe(1);
  });

  it('ignores stale patch revisions', () => {
    let s = createSnapshot();
    s = ingestState(s, mkState({ revision: 3, teams: { A:{id:'ta',score:3}, B:{id:'tb',score:0} }, set_scores: { A:[3,0,0,0,0], B:[0,0,0,0,0] } }));
    s = ingestPatch(s, { id: 'm1', baseRevision: 1, revision: 2, ops: [{ op: 'replace', path: '/teams/A/score', value: 2 }] } as any);
    expect(s.serverState?.revision).toBe(3);
    expect(selectDisplayState(s)?.teams.A.score).toBe(3);
  });
});
