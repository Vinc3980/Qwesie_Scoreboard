import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    playerMatchStatistics: { findMany: vi.fn() },
    matchEvent: { findMany: vi.fn() },
    matchSet: { findMany: vi.fn() },
    startingLineup: { findMany: vi.fn() },
    competition: { findUnique: vi.fn(), update: vi.fn() },
    match: { findUnique: vi.fn() },
  },
}));
vi.mock('../src/config/database.js', () => ({ prisma: prismaMock }));
vi.mock('../src/utils/logger.js', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const {
  getPlayerLeaderboard,
  getPlayerOfTheMatch,
  getPerformanceConfig,
  savePerformanceConfig,
  invalidatePlayerLeaderboardCache,
} = await import('../src/services/playerLeaderboard.service.js');

function stat(over: any = {}) {
  const matchId = over.matchId || 'm1';
  return {
    playerId: 'p1', teamId: 't1', matchId, points: 0, kills: 0, blocks: 0, aces: 0, digs: 0, assists: 0, errors: 0, receptions: 0,
    player: {
      id: over.playerId || 'p1',
      firstName: 'A',
      lastName: 'Player',
      displayName: over.name || 'A Player',
      position: over.position || null,
      photoUrl: null,
      thumbUrl: null,
    },
    team: { id: over.teamId || 't1', name: over.teamName || 'Team 1', shortName: 'T1', logoUrl: null },
    match: { id: matchId, round: over.round ?? null, scheduledAt: over.scheduledAt ?? new Date('2026-01-01T10:00:00Z') },
    ...over,
  };
}

function sets(count: number, matchIds: string[] = ['m1']) {
  const rows: Array<{ matchId: string; setNumber: number }> = [];
  for (const matchId of matchIds) for (let i = 1; i <= count; i += 1) rows.push({ matchId, setNumber: i });
  return rows;
}

const DEFAULT_WEIGHTS = { kills: 1, aces: 1.5, blocks: 1.5, digs: 0.3, assists: 0.4, attackErrors: 1, serveErrors: 0.5, receptionErrors: 0.5 };

describe('player leaderboard aggregation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidatePlayerLeaderboardCache();
    prismaMock.matchEvent.findMany.mockResolvedValue([]);
    prismaMock.matchSet.findMany.mockResolvedValue([]);
    prismaMock.startingLineup.findMany.mockResolvedValue([]);
    prismaMock.competition.findUnique.mockResolvedValue(null);
  });

  it('ranks by category and shares tie ranks', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', name: 'P1', points: 10, kills: 5 }),
      stat({ playerId: 'p2', name: 'P2', points: 10, kills: 7 }),
      stat({ playerId: 'p3', name: 'P3', points: 8, kills: 3 }),
    ]);
    const res = await getPlayerLeaderboard({ competitionId: 'c1', category: 'points' });
    expect(res.rows[0].rank).toBe(1);
    expect(res.rows[1].rank).toBe(1); // tie on points
    expect(res.rows[2].rank).toBe(3);
  });

  it('applies min matches filter', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', matchId: 'm1', points: 10 }),
      stat({ playerId: 'p1', matchId: 'm2', points: 5 }),
      stat({ playerId: 'p2', matchId: 'm1', points: 20 }),
    ]);
    const res = await getPlayerLeaderboard({ competitionId: 'c2', category: 'points', minMatches: 2 });
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].playerId).toBe('p1');
    expect(res.rows[0].matchesPlayed).toBe(2);
  });

  it('handles players who changed teams by aggregating into one row', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', teamId: 't1', teamName: 'Old Team', matchId: 'm1', points: 5 }),
      stat({ playerId: 'p1', teamId: 't2', teamName: 'New Team', matchId: 'm2', points: 7 }),
    ]);
    const res = await getPlayerLeaderboard({ competitionId: 'c3', category: 'points' });
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].points).toBe(12);
    expect(res.rows[0].teamChanged).toBe(true);
    expect(res.rows[0].teamName).toBe('New Team');
  });

  it('reports unattributed event coverage', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([stat({ playerId: 'p1', matchId: 'm1', points: 1 })]);
    prismaMock.matchEvent.findMany.mockResolvedValue([
      { matchId: 'm1', type: 'POINT_AWARDED', payload: { playerId: 'p1' } },
      { matchId: 'm1', type: 'POINT_AWARDED', payload: {} },
      { matchId: 'm1', type: 'POINT_AWARDED', payload: { playerId: null } },
    ]);
    const res = await getPlayerLeaderboard({ competitionId: 'c4', category: 'points' });
    expect(res.coverage.total).toBe(3);
    expect(res.coverage.attributed).toBe(1);
    expect(res.coverage.pct).toBeCloseTo(33.3, 0);
    expect(res.lowCoverage).toBe(true);
  });

  it('filters by position and team', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', matchId: 'm1', position: 'OH', kills: 3 }),
      stat({ playerId: 'p2', matchId: 'm1', position: 'L', digs: 9 }),
      stat({ playerId: 'p3', matchId: 'm1', position: 'L', digs: 4 }),
    ]);
    const res = await getPlayerLeaderboard({ competitionId: 'c5', category: 'digs', position: 'L' });
    expect(res.rows.map((r: any) => r.playerId).sort()).toEqual(['p2', 'p3']);
  });
});

describe('performance index', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidatePlayerLeaderboardCache();
    prismaMock.matchEvent.findMany.mockResolvedValue([]);
    prismaMock.matchSet.findMany.mockResolvedValue(sets(2));
    prismaMock.startingLineup.findMany.mockResolvedValue([]);
    prismaMock.competition.findUnique.mockResolvedValue(null);
  });

  it('applies the default balanced weights and reports a per-set value', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', kills: 10, aces: 2, blocks: 3, digs: 10, assists: 5 }),
    ]);
    const res = await getPlayerLeaderboard({ competitionId: 'pi1', category: 'performanceIndex', limit: 10 });
    const row = res.rows[0];
    expect(row.index).toBeCloseTo(22.5, 2); // 10 + 3 + 4.5 + 3 + 2
    expect(row.indexPerSet).toBeCloseTo(11.25, 2);
    expect(row.setsPlayed).toBe(2);
    expect(row.value).toBeCloseTo(11.25, 2);
    expect(res.formula?.length).toBe(8);
  });

  it('honours a custom weight override', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', kills: 10, aces: 4, digs: 10, setsPlayed: 2 }),
    ]);
    const res = await getPlayerLeaderboard({
      competitionId: 'pi2',
      category: 'performanceIndex',
      performanceConfig: { preset: 'custom', weights: { ...DEFAULT_WEIGHTS, kills: 2, aces: 0, digs: 0 }, minMatches: 1, minSets: 0 },
    });
    expect(res.rows[0].index).toBeCloseTo(20, 2);
    expect(res.rows[0].indexPerSet).toBeCloseTo(10, 2);
  });

  it('subtracts attributed attack and serve errors', async () => {
    prismaMock.matchSet.findMany.mockResolvedValue(sets(1));
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', kills: 10 }),
    ]);
    prismaMock.matchEvent.findMany.mockResolvedValue([
      { matchId: 'm1', type: 'ACTION_RECORDED', payload: { action: 'ATTACK_ERROR', playerId: 'p1' } },
      { matchId: 'm1', type: 'ACTION_RECORDED', payload: { action: 'ATTACK_ERROR', playerId: 'p1' } },
      { matchId: 'm1', type: 'ACTION_RECORDED', payload: { action: 'SERVICE_ERROR', playerId: 'p1' } },
    ]);
    const res = await getPlayerLeaderboard({ competitionId: 'pi3', category: 'performanceIndex' });
    expect(res.rows[0].index).toBeCloseTo(7.5, 2); // 10 - 2 - 0.5
  });

  it('ranks by index per set rather than total index', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', name: 'Volume', kills: 30, matchId: 'm1' }),
      stat({ playerId: 'p2', name: 'Efficient', kills: 20, matchId: 'm1' }),
    ]);
    // p1 played 2 sets, p2 played 1 set.
    prismaMock.startingLineup.findMany.mockResolvedValue([
      { matchId: 'm1', setNumber: 1, playerId: 'p1' },
      { matchId: 'm1', setNumber: 2, playerId: 'p1' },
      { matchId: 'm1', setNumber: 1, playerId: 'p2' },
    ]);
    const res = await getPlayerLeaderboard({ competitionId: 'pi4', category: 'performanceIndex' });
    expect(res.rows[0].playerId).toBe('p2');
    expect(res.rows[0].indexPerSet).toBeCloseTo(20, 2);
    expect(res.rows[1].playerId).toBe('p1');
    expect(res.rows[1].indexPerSet).toBeCloseTo(15, 2);
  });

  it('excludes players below the minimum sets threshold', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', kills: 10, matchId: 'm1' }),
      stat({ playerId: 'p2', kills: 9, matchId: 'm2' }),
    ]);
    prismaMock.startingLineup.findMany.mockResolvedValue([
      { matchId: 'm1', setNumber: 1, playerId: 'p1' },
      { matchId: 'm1', setNumber: 2, playerId: 'p1' },
      { matchId: 'm2', setNumber: 1, playerId: 'p2' },
    ]);
    const res = await getPlayerLeaderboard({ competitionId: 'pi5', category: 'performanceIndex', minSets: 2 });
    expect(res.rows.map((r: any) => r.playerId)).toEqual(['p1']);
    expect(res.totalPlayers).toBe(1);
  });

  it('shares ranks on equal per-set index', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', kills: 10 }),
      stat({ playerId: 'p2', kills: 10 }),
      stat({ playerId: 'p3', kills: 4 }),
    ]);
    const res = await getPlayerLeaderboard({ competitionId: 'pi6', category: 'performanceIndex' });
    expect(res.rows[0].rank).toBe(1);
    expect(res.rows[1].rank).toBe(1);
    expect(res.rows[2].rank).toBe(3);
  });

  it('computes a trend against the previous round', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', matchId: 'm1', round: 'R1', kills: 4, scheduledAt: new Date('2026-01-01T10:00:00Z') }),
      stat({ playerId: 'p1', matchId: 'm2', round: 'R2', kills: 8, scheduledAt: new Date('2026-01-08T10:00:00Z') }),
    ]);
    prismaMock.matchSet.findMany.mockResolvedValue(sets(1, ['m1', 'm2']));
    const res = await getPlayerLeaderboard({ competitionId: 'pi7', category: 'performanceIndex' });
    expect(res.rows[0].trend).toBeCloseTo(4, 2);
    expect(res.rows[0].trendDirection).toBe('up');
  });

  it('caches results per competition and invalidates on demand', async () => {
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([stat({ playerId: 'p1', kills: 5 })]);
    await getPlayerLeaderboard({ competitionId: 'pi8', category: 'performanceIndex' });
    await getPlayerLeaderboard({ competitionId: 'pi8', category: 'performanceIndex' });
    expect(prismaMock.playerMatchStatistics.findMany).toHaveBeenCalledTimes(1);
    invalidatePlayerLeaderboardCache('pi8');
    await getPlayerLeaderboard({ competitionId: 'pi8', category: 'performanceIndex' });
    expect(prismaMock.playerMatchStatistics.findMany).toHaveBeenCalledTimes(2);
  });

  it('returns the highest index in a single match for Player of the Match', async () => {
    prismaMock.match.findUnique.mockResolvedValue({ competitionId: 'c-pom' });
    prismaMock.matchSet.findMany.mockResolvedValue(sets(1, ['m1']));
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([
      stat({ playerId: 'p1', name: 'Best', kills: 9, matchId: 'm1' }),
      stat({ playerId: 'p2', name: 'Second', kills: 4, matchId: 'm1' }),
    ]);
    const res = await getPlayerOfTheMatch('m1');
    expect(res.competitionId).toBe('c-pom');
    expect(res.player?.playerId).toBe('p1');
    expect(res.player?.rank).toBe(1);
  });

  it('persists config, switches to custom on weight edits and clears the cache', async () => {
    prismaMock.competition.update.mockResolvedValue({});
    prismaMock.playerMatchStatistics.findMany.mockResolvedValue([stat({ playerId: 'p1', kills: 5 })]);
    await getPlayerLeaderboard({ competitionId: 'pi9', category: 'performanceIndex' });
    expect(prismaMock.playerMatchStatistics.findMany).toHaveBeenCalledTimes(1);

    const saved = await savePerformanceConfig('pi9', { weights: { ...DEFAULT_WEIGHTS, kills: 1.3 }, minSets: 3 });
    expect(saved.preset).toBe('custom');
    expect(saved.weights.kills).toBe(1.3);
    expect(saved.minSets).toBe(3);
    expect(prismaMock.competition.update).toHaveBeenCalledTimes(1);

    // Saved config invalidates cached leaderboard results.
    await getPlayerLeaderboard({ competitionId: 'pi9', category: 'performanceIndex' });
    expect(prismaMock.playerMatchStatistics.findMany).toHaveBeenCalledTimes(2);
  });

  it('falls back to defaults when no config is stored', async () => {
    const cfg = await getPerformanceConfig('pi10');
    expect(cfg.preset).toBe('balanced');
    expect(cfg.weights.kills).toBe(1);
    expect(cfg.minMatches).toBe(1);
  });
});
