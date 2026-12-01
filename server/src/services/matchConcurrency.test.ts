import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../config/database.js';
import { MatchService } from './match.service.js';

/**
 * Real-database concurrency guard for the scoring hot path.
 *
 * Runs only in CI (which provisions Postgres) or when RUN_DB_TESTS=1 is set
 * explicitly, so a local `npm test` can never touch a production database.
 */
const enabled = process.env.CI === 'true' || process.env.RUN_DB_TESTS === '1';
const suite = enabled ? describe : describe.skip;

async function createHarnessMatch(): Promise<string> {
  const match = await prisma.match.create({
    data: {
      homeTeamName: 'Race Home',
      awayTeamName: 'Race Away',
      tournamentName: 'Concurrency Harness',
      division: 'TEST',
      court: '98',
      matchNumber: `RACE-${Date.now()}`,
      status: 'LIVE',
      currentSetNumber: 1,
      servingSide: 'HOME',
      revision: 1,
      bestOfSets: 5,
      setsToWin: 3,
      sets: {
        create: Array.from({ length: 5 }, (_, i) => ({
          setNumber: i + 1,
          targetPoints: i === 4 ? 15 : 25,
          minDifference: 2,
          status: i === 0 ? 'LIVE' : 'READY',
          servingSide: 'HOME',
        })),
      },
      teamStatistics: { create: [{ side: 'HOME' }, { side: 'AWAY' }] },
    },
    select: { id: true },
  });
  return match.id;
}

async function scoreOf(matchId: string) {
  const m = await prisma.match.findUnique({ where: { id: matchId }, include: { sets: true } });
  const set = m!.sets.find((s) => s.setNumber === m!.currentSetNumber)!;
  return { home: set.homePoints, away: set.awayPoints, revision: m!.revision };
}

suite('scoring under parallelism', () => {
  const created: string[] = [];

  afterAll(async () => {
    for (const id of created) {
      await prisma.match.delete({ where: { id } }).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
  }, 60_000);

  it('10 parallel +1 calls end at exactly 10 with unique, increasing revisions', async () => {
    const matchId = await createHarnessMatch();
    created.push(matchId);

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        MatchService.changeScore(matchId, 'A', 1, { clientEventId: `race-plus-${i}` }),
      ),
    );

    const final = await scoreOf(matchId);
    expect(final.home).toBe(10);

    const revisions = results.map((r) => Number(r.revision)).sort((a, b) => a - b);
    expect(new Set(revisions).size).toBe(10);
    for (let i = 1; i < revisions.length; i++) expect(revisions[i]).toBeGreaterThan(revisions[i - 1]);
    expect(revisions[revisions.length - 1]).toBe(final.revision);
  }, 60_000);

  it('a duplicate clientEventId is applied once', async () => {
    const matchId = await createHarnessMatch();
    created.push(matchId);

    await MatchService.changeScore(matchId, 'A', 1, { clientEventId: 'same-tap' });
    await MatchService.changeScore(matchId, 'A', 1, { clientEventId: 'same-tap' });

    const final = await scoreOf(matchId);
    expect(final.home).toBe(1);
  }, 60_000);

  it('10 parallel -1 calls reverse at most the points that exist', async () => {
    const matchId = await createHarnessMatch();
    created.push(matchId);

    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        MatchService.changeScore(matchId, 'B', 1, { clientEventId: `seed-b-${i}` }),
      ),
    );
    const seeded = await scoreOf(matchId);
    expect(seeded.away).toBe(8);

    // Extra decrements beyond the available points reject; the survivors win.
    const outcomes = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        MatchService.changeScore(matchId, 'B', -1, { clientEventId: `race-minus-${i}` }),
      ),
    );
    expect(outcomes.some((o) => o.status === 'fulfilled')).toBe(true);

    const final = await scoreOf(matchId);
    expect(final.away).toBe(0);
  }, 120_000);
});
