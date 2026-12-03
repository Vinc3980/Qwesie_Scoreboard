import { describe, expect, it } from 'vitest';
import { computeStandings, computeStandingsWithSeededRows, normalizePointsRule } from '../src/services/standings.service.js';

function m(id: string, home: string, away: string, sh: number, sa: number, sets: Array<[number,number]>, opts: any = {}) {
  return {
    id, status: 'COMPLETED', homeTeamId: home, awayTeamId: away, homeTeamName: home, awayTeamName: away,
    setsWonHome: sh, setsWonAway: sa, winnerSide: sh>sa?'HOME':'AWAY', forfeitWinnerSide: opts.forfeitWinnerSide || null,
    scheduledAt: new Date(opts.date || '2026-01-01T10:00:00Z'), division: opts.division || null, group: null,
    homeTeam: { id: home, name: home, shortName: home, logoUrl: null },
    awayTeam: { id: away, name: away, shortName: away, logoUrl: null },
    sets: sets.map(([h,a]) => ({ homePoints:h, awayPoints:a, winnerSide: h>a?'HOME':'AWAY', status:'COMPLETED' })),
  } as any;
}

describe('standings', () => {
  it('computes FIVB points and basic table', () => {
    const matches = [
      m('1','A','B',3,0,[[25,20],[25,20],[25,20]]),
      m('2','A','C',3,2,[[25,20],[20,25],[25,20],[20,25],[15,10]]),
      m('3','B','C',1,3,[[20,25],[25,20],[20,25],[18,25]]),
    ];
    const { rows } = computeStandings(matches, { preset:'fivb' }, {});
    expect(rows[0].teamName).toBe('A');
    expect(rows[0].matchPoints).toBe(5); // 3 for 3-0, 2 for 3-2
    const c = rows.find(r=>r.teamName==='C')!;
    expect(c.matchPoints).toBe(4); // lost 2-3 to A (1pt) + won 3-1 vs B (3pts)
  });

  it('applies simple 2/0 rule', () => {
    const matches = [m('1','A','B',3,2,[[25,20],[20,25],[25,20],[20,25],[15,10]])];
    const rule = normalizePointsRule({ preset:'simple2' });
    expect(rule.win3_2).toBe(2);
    const { rows } = computeStandings(matches, rule, {});
    expect(rows.find(r=>r.teamName==='A')!.matchPoints).toBe(2);
    expect(rows.find(r=>r.teamName==='B')!.matchPoints).toBe(0);
  });

  it('handles tie-break by set ratio then point ratio', () => {
    const matches = [
      m('1','A','B',3,0,[[25,10],[25,10],[25,10]]),
      m('2','C','D',3,1,[[25,20],[25,20],[20,25],[25,20]]),
    ];
    // A and C both 3 pts, 1 win. A has better set ratio 3.0 vs 3.0? A 3/0 inf, C 3/1=3.0
    const { rows } = computeStandings(matches, { preset:'fivb' }, { tieBreakOrder:['points','wins','setRatio','pointRatio','headToHead'] });
    expect(rows[0].teamName).toBe('A');
  });

  it('handles forfeits', () => {
    const matches = [m('1','A','B',0,0,[], { forfeitWinnerSide:'HOME' })];
    const { rows } = computeStandings(matches, { preset:'fivb' }, {});
    expect(rows.find(r=>r.teamName==='A')!.matchPoints).toBe(3);
    expect(rows.find(r=>r.teamName==='B')!.matchPoints).toBe(0);
    expect(rows.find(r=>r.teamName==='A')!.setsFor).toBe(3);
  });

  it('supports scoreline-based presets for BO3 and Play all 3 sets', () => {
    const bo3 = computeStandings([
      m('1','A','B',2,0,[[25,20],[25,20]]),
      m('2','C','D',2,1,[[25,20],[20,25],[15,10]]),
    ], { preset:'bo3' }, {});
    expect(bo3.rows.find(r=>r.teamName==='A')!.matchPoints).toBe(3);
    expect(bo3.rows.find(r=>r.teamName==='B')!.matchPoints).toBe(0);
    expect(bo3.rows.find(r=>r.teamName==='C')!.matchPoints).toBe(2);
    expect(bo3.rows.find(r=>r.teamName==='D')!.matchPoints).toBe(1);

    const pa3 = computeStandings([
      m('3','E','F',3,0,[[25,20],[25,20],[25,20]]),
      m('4','G','H',2,1,[[25,20],[20,25],[15,10]]),
    ], { preset:'play_all_3' }, {});
    expect(pa3.rows.find(r=>r.teamName==='E')!.matchPoints).toBe(3);
    expect(pa3.rows.find(r=>r.teamName==='F')!.matchPoints).toBe(0);
    expect(pa3.rows.find(r=>r.teamName==='G')!.matchPoints).toBe(2);
    expect(pa3.rows.find(r=>r.teamName==='H')!.matchPoints).toBe(1);
  });

  it('includes enrolled zero-play teams and ranks them by tie-break rules', () => {
    const matches = [m('1','A','B',3,0,[[25,20],[25,20],[25,20]])];
    const base = computeStandings(matches, { preset: 'fivb' }, {});
    const seeded = [...base.rows, { rank: 0, teamId: 'C', teamName: 'C', shortName: 'C', logoUrl: null, played: 0, won: 0, lost: 0, setsFor: 0, setsAgainst: 0, setRatio: null, pointsFor: 0, pointsAgainst: 0, pointRatio: null, matchPoints: 0, form: [] as any[] }];
    const { rows } = computeStandingsWithSeededRows(seeded as any, matches, { preset: 'fivb' }, {});
    expect(rows).toHaveLength(3);
    expect(rows.find(r => r.teamName === 'C')).toBeTruthy();
    expect(rows.find(r => r.teamName === 'C')!.played).toBe(0);
    expect(rows.find(r => r.teamName === 'C')!.matchPoints).toBe(0);
    // A has points, C has 0 -> C ranks below A/B
    expect(rows[0].teamName).toBe('A');
    expect(rows.map(r => r.rank)).toEqual([1,2,3]);
  });
});
