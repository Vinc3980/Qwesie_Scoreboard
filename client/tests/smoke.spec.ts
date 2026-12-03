import { test, expect } from '@playwright/test';

const json = (route: any, data: any, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString() }) });

const match = {
  id: 'm1', status: 'LIVE', competitionId: 'c1', current_set: 1, max_sets: 5, match_no: 'M-1', court: 'Court 1', tournament: 'League', division: 'A', divisionId: 'd1',
  scheduledAt: '2026-01-01T10:00:00.000Z', started_at: '2026-01-01T10:00:00.000Z', ended_at: null,
  teams: {
    A: { id:'ta', name:'Home', shortName:'HOM', primaryColor:'#0ea5e9', textColor:'#fff', logoUrl:null, score:0, sets:0, timeouts:2, timeoutsUsed:0, timeoutsPerSet:2, substitutionsPerSet:6, substitutionsUsed:0, lineup:[], bench:[], onCourt:[], rotationOrder:[1,2,3,4,5,6], serverPosition:1, stats:{} },
    B: { id:'tb', name:'Away', shortName:'AWY', primaryColor:'#f97316', textColor:'#fff', logoUrl:null, score:0, sets:0, timeouts:2, timeoutsUsed:0, timeoutsPerSet:2, substitutionsPerSet:6, substitutionsUsed:0, lineup:[], bench:[], onCourt:[], rotationOrder:[1,2,3,4,5,6], serverPosition:1, stats:{} },
  },
  setHistory: [], events: [], flags: {}, rules: { bestOfSets:5, setsToWin:3, regularSetPoints:25, finalSetPoints:15, minPointDifference:2, timeoutsPerSet:2, substitutionsPerSet:6 }, server: 'A', servingPlayerId: null, servingPos: 1, revision:1, alerts: [],
};

test.describe('@smoke core screens', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/socket.io/**', r => r.abort());
    await page.route('**/api/v1/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/broadcast/m1/scene')) return json(route, { matchId:'m1', scene:'PLAY', template:null, payload:{}, scorebug:{ visible:true }, version:1 });
      if (url.includes('/broadcast/m1/graphic')) return json(route, { activeTemplate:'SCOREBUG' });
      if (url.includes('/broadcast/templates')) return json(route, []);
      if (/\/matches\/m1(\?|$)/.test(url)) return json(route, match);
      if (/\/matches(\?|$)/.test(url)) return json(route, [match]);
      if (url.includes('/teams')) return json(route, []);
      if (url.includes('/players')) return json(route, []);
      if (url.includes('/competitions')) return json(route, []);
      if (url.includes('/system/')) return json(route, {});
      return json(route, {});
    });
  });

  test('@smoke live control graphics loads', async ({ page }) => {
    await page.goto('/live/m1?tab=graphics', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Cue strip')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Monitors')).toBeVisible();
  });

  test('@smoke teams page loads', async ({ page }) => {
    await page.goto('/teams', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Teams/i).first()).toBeVisible({ timeout: 15000 });
  });
});
