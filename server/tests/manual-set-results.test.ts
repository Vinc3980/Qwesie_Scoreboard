import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/services/broadcast.service.js', () => ({ onMatchEventCommitted: vi.fn().mockResolvedValue(undefined) }));

import { prisma } from '../src/config/database.js';
import { MatchService } from '../src/services/match.service.js';

function makeMatch(overrides: any = {}) {
  return {
    id: 'm1',
    status: 'LIVE',
    currentSetNumber: 1,
    bestOfSets: 5,
    setsToWin: 3,
    regularSetPoints: 25,
    finalSetPoints: 15,
    minPointDifference: 2,
    timeoutsPerSet: 2,
    substitutionsPerSet: 6,
    confirmSetEnd: true,
    playAllSets: false,
    setsToPlay: 5,
    setPointsConfig: null,
    tiebreakByTotalPoints: true,
    homeTeamName: 'Home',
    awayTeamName: 'Away',
    setsWonHome: 1,
    setsWonAway: 1,
    setsWonOverride: null,
    servingSide: 'HOME',
    startedAt: new Date(),
    endedAt: null,
    court: '1',
    competitionId: null,
    sets: [
      { id: 's1', matchId: 'm1', setNumber: 1, homePoints: 25, awayPoints: 20, targetPoints: 25, minDifference: 2, status: 'COMPLETED', pendingEnd: false, winnerSide: 'HOME', servingSide: 'HOME' },
      { id: 's2', matchId: 'm1', setNumber: 2, homePoints: 22, awayPoints: 25, targetPoints: 25, minDifference: 2, status: 'COMPLETED', pendingEnd: false, winnerSide: 'AWAY', servingSide: 'HOME' },
      { id: 's3', matchId: 'm1', setNumber: 3, homePoints: 10, awayPoints: 8, targetPoints: 25, minDifference: 2, status: 'LIVE', pendingEnd: false, winnerSide: null, servingSide: 'HOME' },
    ],
    ...overrides,
  };
}

function installTx(match: any, extra: any = {}) {
  const tx: any = {
    match: {
      findUnique: vi.fn().mockResolvedValue(match),
      update: vi.fn().mockResolvedValue({ ...match, revision: 2 }),
      updateMany: vi.fn().mockResolvedValue({}),
    },
    matchSet: { update: vi.fn().mockResolvedValue({}), updateMany: vi.fn().mockResolvedValue({}) },
    matchEvent: { create: vi.fn().mockResolvedValue({ id: 'ev1' }), deleteMany: vi.fn().mockResolvedValue({}) },
    timeout: { deleteMany: vi.fn().mockResolvedValue({}) },
    substitution: { deleteMany: vi.fn().mockResolvedValue({}) },
    teamMatchStatistics: {
      update: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({}),
      createMany: vi.fn().mockResolvedValue({}),
    },
    playerMatchStatistics: { deleteMany: vi.fn().mockResolvedValue({}) },
    ...extra,
  };
  vi.spyOn(prisma, '$transaction').mockImplementation(async (fn: any) => fn(tx));
  vi.spyOn(MatchService as any, 'createEvent').mockResolvedValue({ id: 'ev1' });
  vi.spyOn(MatchService as any, 'writeAudit').mockResolvedValue(undefined);
  vi.spyOn(MatchService as any, 'bumpRevision').mockResolvedValue(2);
  vi.spyOn(MatchService as any, 'recomputeMatchFromSets').mockResolvedValue({} as any);
  vi.spyOn(MatchService as any, 'rebuildMatchStats').mockResolvedValue(undefined);
  vi.spyOn(MatchService as any, 'emitAndGet').mockResolvedValue({ id: 'm1' } as any);
  return tx;
}

describe('Manual set results - service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('setsWonInfo derives computed values and honors an override', () => {
    const match = makeMatch();
    const computed = (MatchService as any).setsWonInfo(match, match.sets);
    expect(computed).toMatchObject({ computedHome: 1, computedAway: 1, home: 1, away: 1, overridden: false });

    const overridden = (MatchService as any).setsWonInfo(
      { ...match, setsWonOverride: { home: 2, away: 0, reason: 'fix' } },
      match.sets,
    );
    expect(overridden).toMatchObject({ computedHome: 1, computedAway: 1, home: 2, away: 0, overridden: true });
  });

  it('overrideSetsWon stores the override, audits it and recomputes', async () => {
    const match = makeMatch();
    const tx = installTx(match);

    await MatchService.overrideSetsWon('m1', { home: 2, away: 1, reason: 'forfeit recorded', actorUserId: 'u1' });

    expect(tx.match.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ setsWonOverride: expect.objectContaining({ home: 2, away: 1, reason: 'forfeit recorded', actorUserId: 'u1' }) }),
    }));
    expect((MatchService as any).writeAudit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'CORRECTION', entityType: 'Match' }));
    expect((MatchService as any).recomputeMatchFromSets).toHaveBeenCalled();
  });

  it('overrideSetsWon requires a reason', async () => {
    const match = makeMatch();
    installTx(match);
    await expect(MatchService.overrideSetsWon('m1', { home: 2, away: 1 })).rejects.toThrow(/reason/i);
  });

  it('revertSetsWonOverride clears the override and audits a reversal', async () => {
    const match = makeMatch({ setsWonOverride: { home: 2, away: 0, reason: 'fix', at: new Date().toISOString() } });
    const tx = installTx(match);

    await MatchService.revertSetsWonOverride('m1', { reason: 'undo' });

    expect(tx.match.update).toHaveBeenCalledWith(expect.objectContaining({ data: { setsWonOverride: null } }));
    expect((MatchService as any).writeAudit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'REVERSE', entityType: 'Match' }));
  });

  it('setCurrentSetPoints writes exact points and adjusts team points', async () => {
    const match = makeMatch({ currentSetNumber: 3 });
    const tx = installTx(match);

    await MatchService.setCurrentSetPoints('m1', { homePoints: 12, awayPoints: 8, reason: 'scoreboard behind' });

    expect(tx.matchSet.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 's3' },
      data: expect.objectContaining({ homePoints: 12, awayPoints: 8, pendingEnd: false }),
    }));
    expect(tx.teamMatchStatistics.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { matchId_side: { matchId: 'm1', side: 'HOME' } },
      data: { points: { increment: 2 } },
    }));
    expect((MatchService as any).writeAudit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'CORRECTION', entityType: 'MatchSet' }));
  });

  it('setCurrentSetPoints is blocked when the match has finished', async () => {
    const match = makeMatch({ status: 'COMPLETED' });
    installTx(match);
    await expect(MatchService.setCurrentSetPoints('m1', { homePoints: 1, awayPoints: 0 })).rejects.toThrow(/finished/i);
  });

  it('correctSetScore winner-only keeps a leading score', async () => {
    const match = makeMatch();
    const tx = installTx(match);

    await MatchService.correctSetScore('m1', 1, { winnerSide: 'HOME', reason: 'confirm winner' });

    expect(tx.matchSet.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 's1' },
      data: expect.objectContaining({ homePoints: 25, awayPoints: 20, winnerSide: 'HOME' }),
    }));
  });

  it('correctSetScore winner-only swaps scores when the chosen side trailed', async () => {
    const match = makeMatch();
    const tx = installTx(match);

    await MatchService.correctSetScore('m1', 1, { winnerSide: 'AWAY', reason: 'wrong winner' });

    expect(tx.matchSet.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 's1' },
      data: expect.objectContaining({ homePoints: 20, awayPoints: 25, winnerSide: 'AWAY' }),
    }));
  });

  it('correctSetScore clears any sets-won override', async () => {
    const match = makeMatch({ setsWonOverride: { home: 2, away: 0, reason: 'fix' } });
    const tx = installTx(match);

    await MatchService.correctSetScore('m1', 1, { homePoints: 25, awayPoints: 22, reason: 'correct points' });

    expect(tx.match.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ setsWonOverride: null }) }));
  });

  it('revertAllSetResults clears events, sets, stats and the override', async () => {
    const match = makeMatch({ setsWonOverride: { home: 2, away: 0, reason: 'fix' } });
    const tx = installTx(match);

    await MatchService.revertAllSetResults('m1', { reason: 'wrong match', actorUserId: 'u1' });

    expect(tx.matchEvent.deleteMany).toHaveBeenCalledWith({ where: { matchId: 'm1' } });
    expect(tx.matchSet.update).toHaveBeenCalledTimes(match.sets.length);
    for (const s of match.sets) {
      expect(tx.matchSet.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: s.id },
        data: expect.objectContaining({ homePoints: 0, awayPoints: 0, winnerSide: null, status: 'READY' }),
      }));
    }
    expect(tx.match.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'READY', setsWonHome: 0, setsWonAway: 0, setsWonOverride: null, currentSetNumber: 1 }),
    }));
    expect((MatchService as any).writeAudit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'REVERSE', entityType: 'Match' }));
  });

  it('getMatchAudit maps actor details and preserves before/after', async () => {
    vi.spyOn(prisma.auditLog, 'findMany').mockResolvedValue([
      {
        id: 'a1', action: 'CORRECTION', entityType: 'MatchSet', entityId: 's1', eventId: 'ev1',
        before: { homePoints: 25, awayPoints: 20 }, after: { homePoints: 25, awayPoints: 22 },
        metadata: { reason: 'fix' }, createdAt: new Date('2026-12-05T10:00:00Z'),
        actorUser: { id: 'u1', displayName: 'Ref', username: 'ref', role: 'SCORER' },
      },
    ] as any);

    const rows = await MatchService.getMatchAudit('m1');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 'a1', action: 'CORRECTION', entityType: 'MatchSet', before: { homePoints: 25, awayPoints: 20 },
      metadata: { reason: 'fix' }, actor: { id: 'u1', name: 'Ref', role: 'SCORER' },
    });
  });
});
