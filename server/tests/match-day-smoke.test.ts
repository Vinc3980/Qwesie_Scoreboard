import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '../src/config/database.js';
import { MatchService } from '../src/services/match.service.js';
import { getCompetitionStandings } from '../src/services/standings.service.js';
import { getPlayerLeaderboard } from '../src/services/playerLeaderboard.service.js';

// DB-backed smoke test. It mutates a real database and assumes a dedicated,
// empty court, so it is opt-in: `RUN_DB_TESTS=1` plus DATABASE_URL. The default
// suite stays hermetic (see also matchConcurrency.test.ts).
const hasDb = process.env.RUN_DB_TESTS === '1' && !!process.env.DATABASE_URL;
const describeDb = hasDb ? describe : describe.skip;

describeDb('Match day smoke (DB-backed)', () => {
  let competitionId: string;
  let divisionId: string;
  let homeTeamId: string;
  let awayTeamId: string;
  let matchId: string;
  let homePlayerIds: string[] = [];
  let awayPlayerIds: string[] = [];

  beforeAll(async () => {
    await prisma.$connect();
    // Clean up any leftover smoke data by unique slug/name pattern
    await prisma.match.deleteMany({ where: { matchNo: 'SMOKE-M1' } }).catch(() => {});
    await prisma.competition.deleteMany({ where: { name: 'SMOKE Competition' } }).catch(() => {});

    const comp = await prisma.competition.create({ data: { name: 'SMOKE Competition', season: '2026' } as any });
    competitionId = comp.id;
    const div = await (prisma as any).division.create({ data: { competitionId, name: 'SMOKE Division', category: 'MEN' } });
    divisionId = div.id;

    const home = await prisma.team.create({ data: { name: 'SMOKE Home', shortName: 'SHM', code: 'SHM' } as any });
    const away = await prisma.team.create({ data: { name: 'SMOKE Away', shortName: 'SAW', code: 'SAW' } as any });
    homeTeamId = home.id; awayTeamId = away.id;

    for (let i = 1; i <= 6; i++) {
      const p = await prisma.player.create({ data: { firstName: `Home${i}`, lastName: 'Player', jerseyNumber: i, position: i === 1 ? 'S' : 'OH', teamId: homeTeamId } as any });
      homePlayerIds.push(p.id);
      const p2 = await prisma.player.create({ data: { firstName: `Away${i}`, lastName: 'Player', jerseyNumber: i, position: i === 1 ? 'S' : 'OH', teamId: awayTeamId } as any });
      awayPlayerIds.push(p2.id);
    }

    await (prisma as any).competitionTeam.create({ data: { competitionId, teamId: homeTeamId, divisionId } }).catch(() => {});
    await (prisma as any).competitionTeam.create({ data: { competitionId, teamId: awayTeamId, divisionId } }).catch(() => {});

    matchId = await MatchService.createMatch({
      competitionId,
      divisionId,
      matchNo: 'SMOKE-M1',
      homeTeamId,
      awayTeamId,
      bestOfSets: 5,
      confirmSetEnd: true,
    } as any);

    // attach players to match roster
    for (let i = 0; i < homePlayerIds.length; i++) {
      await prisma.matchRoster.create({ data: { matchId, playerId: homePlayerIds[i], teamId: homeTeamId, side: 'HOME', jerseyNumber: i + 1 } as any }).catch(() => {});
    }
    for (let i = 0; i < awayPlayerIds.length; i++) {
      await prisma.matchRoster.create({ data: { matchId, playerId: awayPlayerIds[i], teamId: awayTeamId, side: 'AWAY', jerseyNumber: i + 1 } as any }).catch(() => {});
    }

    // set lineups
    await MatchService.setLineup(matchId, 'A', 1, { players: homePlayerIds.map((id, i) => ({ rotationPos: i + 1, playerId: id })) } as any).catch(() => {});
    await MatchService.setLineup(matchId, 'B', 1, { players: awayPlayerIds.map((id, i) => ({ rotationPos: i + 1, playerId: id })) } as any).catch(() => {});
  });

  afterAll(async () => {
    try {
      if (matchId) await prisma.match.delete({ where: { id: matchId } }).catch(() => {});
      if (competitionId) await prisma.competition.delete({ where: { id: competitionId } }).catch(() => {});
      for (const id of [...homePlayerIds, ...awayPlayerIds]) await prisma.player.delete({ where: { id } }).catch(() => {});
      if (homeTeamId) await prisma.team.delete({ where: { id: homeTeamId } }).catch(() => {});
      if (awayTeamId) await prisma.team.delete({ where: { id: awayTeamId } }).catch(() => {});
    } finally {
      await prisma.$disconnect().catch(() => {});
    }
  });

  it('plays a full match day flow and updates standings/leaderboard', async () => {
    await MatchService.goLive(matchId);

    // Set 1: score to 25-20 for home, confirm end
    for (let i = 0; i < 25; i++) await MatchService.changeScore(matchId, 'A', 1, { clientEventId: `s1a-${i}` } as any);
    for (let i = 0; i < 20; i++) await MatchService.changeScore(matchId, 'B', 1, { clientEventId: `s1b-${i}` } as any);
    await MatchService.endSet(matchId);
    await MatchService.startNextSetNow(matchId);

    // Substitution in set 2
    await MatchService.recordSubstitution(matchId, { team: 'A', playerOutId: homePlayerIds[5], playerInId: homePlayerIds[0] } as any, { clientEventId: 'sub-s2' } as any).catch(() => {});

    // Set 2: away wins 25-22
    for (let i = 0; i < 22; i++) await MatchService.changeScore(matchId, 'A', 1, { clientEventId: `s2a-${i}` } as any);
    for (let i = 0; i < 25; i++) await MatchService.changeScore(matchId, 'B', 1, { clientEventId: `s2b-${i}` } as any);
    await MatchService.endSet(matchId);
    await MatchService.startNextSetNow(matchId);

    // Set 3: home 25-18
    for (let i = 0; i < 25; i++) await MatchService.changeScore(matchId, 'A', 1, { clientEventId: `s3a-${i}` } as any);
    for (let i = 0; i < 18; i++) await MatchService.changeScore(matchId, 'B', 1, { clientEventId: `s3b-${i}` } as any);
    await MatchService.endSet(matchId);
    await MatchService.startNextSetNow(matchId);

    // Set 4: home 25-15 (match 3-1)
    for (let i = 0; i < 25; i++) await MatchService.changeScore(matchId, 'A', 1, { clientEventId: `s4a-${i}` } as any);
    for (let i = 0; i < 15; i++) await MatchService.changeScore(matchId, 'B', 1, { clientEventId: `s4b-${i}` } as any);
    await MatchService.endSet(matchId);

    const final = await MatchService.getMatchState(matchId) as any;
    expect(['COMPLETED','FINISHED']).toContain(final.status);
    expect(final.teams.A.sets).toBe(3);
    expect(final.teams.B.sets).toBe(1);

    const standings = await getCompetitionStandings(competitionId, { divisionId });
    expect(standings?.rows?.length).toBeGreaterThanOrEqual(2);
    const homeRow = standings!.rows.find((r: any) => r.teamId === homeTeamId);
    expect(homeRow?.won).toBe(1);
    expect(homeRow?.matchPoints).toBeGreaterThan(0);

    const board = await getPlayerLeaderboard({ competitionId, category: 'performanceIndex', divisionId, minMatches: 1, minSets: 0, limit: 10, provisional: true } as any);
    expect(board.rows.length).toBeGreaterThan(0);
  }, 120000);
});
