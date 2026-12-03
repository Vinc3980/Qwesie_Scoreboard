import { describe, expect, it } from 'vitest';
import { generateRoundRobinSchedule } from '../src/services/fixtureScheduler.js';

describe('fixtureScheduler', () => {
  it('generates single round-robin for even teams', () => {
    const res = generateRoundRobinSchedule({
      teamIds: ['A','B','C','D'],
      startDate: '2026-01-05T00:00:00.000Z',
      timeSlots: ['18:00'],
      courts: [{ name: 'Court 1' }],
      matchDurationMinutes: 90,
    });
    expect(res.fixtures.length).toBe(6);
    expect(res.conflicts.filter(c => c.type === 'TEAM_DOUBLE_BOOKED')).toHaveLength(0);
  });

  it('handles odd teams with byes', () => {
    const res = generateRoundRobinSchedule({
      teamIds: ['A','B','C','D','E'],
      startDate: '2026-01-05T00:00:00.000Z',
      timeSlots: ['18:00'],
      courts: [{ name: 'Court 1' }, { name: 'Court 2' }],
      matchDurationMinutes: 90,
    });
    expect(res.fixtures.length).toBe(10); // 5 teams => 5 rounds * 2 matches
    const counts: Record<string, number> = {};
    for (const f of res.fixtures) { counts[f.homeTeamId]=(counts[f.homeTeamId]||0)+1; counts[f.awayTeamId]=(counts[f.awayTeamId]||0)+1; }
    Object.values(counts).forEach(c => expect(c).toBe(4));
  });

  it('generates double round-robin and is deterministic with seed', () => {
    const input = { teamIds: ['A','B','C','D'], startDate: '2026-01-05T00:00:00.000Z', timeSlots: ['18:00'], courts: [{ name: 'C1' }], matchDurationMinutes: 90, doubleRoundRobin: true, seed: 'abc' };
    const a = generateRoundRobinSchedule(input as any);
    const b = generateRoundRobinSchedule(input as any);
    expect(a.fixtures.length).toBe(12);
    expect(a.fixtures.map(f => `${f.homeTeamId}-${f.awayTeamId}-${f.scheduledAt}`)).toEqual(b.fixtures.map(f => `${f.homeTeamId}-${f.awayTeamId}-${f.scheduledAt}`));
  });

  it('respects prevent same team twice in day and max matches per court per day', () => {
    const res = generateRoundRobinSchedule({
      teamIds: ['A','B','C','D'],
      startDate: '2026-01-05T00:00:00.000Z',
      timeSlots: ['09:00','11:00','13:00','15:00'],
      courts: [{ name: 'C1' }],
      matchDurationMinutes: 60,
      maxMatchesPerCourtPerDay: 2,
      preventSameTeamTwiceInDay: true,
    });
    expect(res.fixtures.length).toBe(6);
    expect(res.conflicts.filter(c => c.type === 'SAME_DAY_TEAM' || c.type === 'MAX_COURT_PER_DAY')).toHaveLength(0);
  });
});
