import { describe, expect, it } from 'vitest';
import {
  buildReversedEventIds,
  deriveLiveLineup,
  ensureLineupInheritedFromPreviousSet,
} from './lineupResolver.service.js';

function rosterPlayer(id: string, jersey: number, name: string, extra: Record<string, any> = {}) {
  return { playerId: id, side: 'HOME', jerseyNumber: jersey, isCaptain: false, isLibero: false, player: { id, displayName: name, jerseyNumber: jersey, ...extra } };
}

function slot(playerId: string) {
  return { playerId, id: playerId };
}

/**
 * Minimal in-memory Prisma transaction double. The inheritance routine only
 * uses findMany/create on StartingLineup, MatchRoster, MatchEvent, MatchSet and
 * Match, so this exercises the real algorithm without a database.
 */
function fakeTx(state: any) {
  let seq = 0;
  return {
    startingLineup: {
      findMany: async ({ where }: any) => state.lineups
        .filter((row: any) => row.matchId === where.matchId
          && (where.side == null || row.side === where.side)
          && (where.setNumber == null || row.setNumber === where.setNumber))
        .sort((a: any, b: any) => a.rotationPos - b.rotationPos),
      create: async ({ data }: any) => {
        state.lineups.push({ id: `created-${seq++}`, ...data });
        return data;
      },
    },
    matchRoster: {
      findMany: async ({ where }: any) => state.roster.filter((r: any) => r.side === where.side),
    },
    matchEvent: {
      findMany: async () => state.events,
    },
    matchSet: {
      findFirst: async ({ where }: any) => state.sets.find((s: any) => s.setNumber === where.setNumber) || null,
    },
    match: {
      findUnique: async () => state.match,
    },
  };
}

function baseState() {
  const squad = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'lib'];
  return {
    match: { homeTeamId: 'team-a', awayTeamId: 'team-b' },
    sets: [{ id: 'set-1', setNumber: 1 }, { id: 'set-2', setNumber: 2 }],
    roster: squad.map((id, index) => rosterPlayer(id, index + 1, `Player ${index + 1}`, { isLibero: id === 'lib' })),
    lineups: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((playerId, index) => ({
      matchId: 'm1', side: 'HOME', setNumber: 1, playerId, rotationPos: index + 1,
    })),
    events: [] as any[],
  };
}

describe('deriveLiveLineup', () => {
  it('applies substitutions without mutating the saved starting six', () => {
    const starts = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(slot);
    const before = JSON.stringify(starts);
    const result = deriveLiveLineup({
      startSlots: starts,
      setNumber: 1,
      side: 'HOME',
      playerById: new Map(),
      events: [{
        id: 'e1', type: 'SUBSTITUTION_RECORDED', teamSide: 'HOME', sequenceNumber: 1,
        payload: { setNumber: 1, playerOutId: 'p6', playerInId: 'p7' },
      }],
    });
    expect(result.map((s) => s?.playerId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p7']);
    expect(JSON.stringify(starts)).toBe(before);
  });

  it('excludes libero replacements from the rotational six when requested', () => {
    const starts = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(slot);
    const events = [{
      id: 'e1', type: 'LIBERO_REPLACEMENT', teamSide: 'HOME', sequenceNumber: 1,
      payload: { setNumber: 1, playerOutId: 'p1', playerInId: 'lib', isLibero: true },
    }];
    const withLibero = deriveLiveLineup({ startSlots: starts, events, side: 'HOME', setNumber: 1, playerById: new Map() });
    expect(withLibero[0]?.playerId).toBe('lib');
    const rotational = deriveLiveLineup({ startSlots: starts, events: events.filter((e) => e.type !== 'LIBERO_REPLACEMENT'), side: 'HOME', setNumber: 1, playerById: new Map() });
    expect(rotational[0]?.playerId).toBe('p1');
  });

  it('ignores reversed substitutions', () => {
    const starts = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(slot);
    const events = [
      { id: 'e1', type: 'SUBSTITUTION_RECORDED', teamSide: 'HOME', sequenceNumber: 1, payload: { setNumber: 1, playerOutId: 'p6', playerInId: 'p7' } },
      { id: 'e2', type: 'UNDO', teamSide: 'HOME', sequenceNumber: 2, correctsEventId: 'e1', payload: { setNumber: 1, targetEventId: 'e1' } },
    ];
    expect([...buildReversedEventIds(events)]).toContain('e1');
    const result = deriveLiveLineup({ startSlots: starts, events, side: 'HOME', setNumber: 1, playerById: new Map() });
    expect(result.map((s) => s?.playerId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  });
});

describe('ensureLineupInheritedFromPreviousSet', () => {
  it('creates the next set from the actual rotational six after substitutions', async () => {
    const state = baseState();
    state.events = [{
      id: 'e1', type: 'SUBSTITUTION_RECORDED', teamSide: 'HOME', setId: 'set-1', sequenceNumber: 1,
      payload: { setNumber: 1, playerOutId: 'p6', playerInId: 'p7' },
    }];
    const tx = fakeTx(state);

    const created = await ensureLineupInheritedFromPreviousSet(tx, 'm1', 'HOME', 2);
    expect(created).toBe(true);

    const setTwo = state.lineups.filter((row: any) => row.setNumber === 2).sort((a: any, b: any) => a.rotationPos - b.rotationPos);
    expect(setTwo.map((row: any) => row.playerId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p7']);
    expect(new Set(setTwo.map((row: any) => row.playerId)).size).toBe(6);
  });

  it('does not carry a libero replacement into the rotational six', async () => {
    const state = baseState();
    state.events = [
      { id: 'e1', type: 'LIBERO_REPLACEMENT', teamSide: 'HOME', setId: 'set-1', sequenceNumber: 1, payload: { setNumber: 1, playerOutId: 'p1', playerInId: 'lib' } },
      { id: 'e2', type: 'SUBSTITUTION_RECORDED', teamSide: 'HOME', setId: 'set-1', sequenceNumber: 2, payload: { setNumber: 1, playerOutId: 'p6', playerInId: 'p7' } },
    ];
    const tx = fakeTx(state);
    await ensureLineupInheritedFromPreviousSet(tx, 'm1', 'HOME', 2);

    const setTwo = state.lineups.filter((row: any) => row.setNumber === 2).sort((a: any, b: any) => a.rotationPos - b.rotationPos);
    expect(setTwo.map((row: any) => row.playerId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p7']);
    expect(setTwo.some((row: any) => row.playerId === 'lib')).toBe(false);
  });

  it('preserves set 1 rows as history and never overwrites an existing set 2', async () => {
    const state = baseState();
    state.events = [{
      id: 'e1', type: 'SUBSTITUTION_RECORDED', teamSide: 'HOME', setId: 'set-1', sequenceNumber: 1,
      payload: { setNumber: 1, playerOutId: 'p6', playerInId: 'p7' },
    }];
    const tx = fakeTx(state);
    await ensureLineupInheritedFromPreviousSet(tx, 'm1', 'HOME', 2);
    const setOneBefore = JSON.stringify(state.lineups.filter((row: any) => row.setNumber === 1));

    const again = await ensureLineupInheritedFromPreviousSet(tx, 'm1', 'HOME', 2);
    expect(again).toBe(false);
    expect(JSON.stringify(state.lineups.filter((row: any) => row.setNumber === 1))).toBe(setOneBefore);
    expect(state.lineups.filter((row: any) => row.setNumber === 2)).toHaveLength(6);
  });

  it('never inherits into set 1', async () => {
    const state = baseState();
    const tx = fakeTx(state);
    expect(await ensureLineupInheritedFromPreviousSet(tx, 'm1', 'HOME', 1)).toBe(false);
    expect(state.lineups).toHaveLength(6);
  });
});
