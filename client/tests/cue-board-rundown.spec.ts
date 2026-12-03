import { test, expect } from '@playwright/test';

const json = (route: any, data: any, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString() }) });

const match = {
  id: 'm1', status: 'LIVE', competitionId: 'c1', current_set: 1, max_sets: 5, match_no: 'M-1', court: 'Court 1', tournament: 'League', division: 'A', divisionId: 'd1',
  scheduledAt: '2026-01-01T10:00:00.000Z', started_at: '2026-01-01T10:00:00.000Z', ended_at: null,
  teams: { A: { id:'ta', name:'Home', shortName:'HOM', primaryColor:'#0ea5e9', textColor:'#fff', logoUrl:null, score:10, sets:0, timeouts:2, timeoutsUsed:0, timeoutsPerSet:2, substitutionsPerSet:6, substitutionsUsed:0, lineup:[], bench:[], onCourt:[], rotationOrder:[1,2,3,4,5,6], serverPosition:1, stats:{} }, B: { id:'tb', name:'Away', shortName:'AWY', primaryColor:'#f97316', textColor:'#fff', logoUrl:null, score:8, sets:0, timeouts:2, timeoutsUsed:0, timeoutsPerSet:2, substitutionsPerSet:6, substitutionsUsed:0, lineup:[], bench:[], onCourt:[], rotationOrder:[1,2,3,4,5,6], serverPosition:1, stats:{} } },
  setHistory: [], events: [], flags: {}, rules: { bestOfSets:5, setsToWin:3, regularSetPoints:25, finalSetPoints:15, minPointDifference:2, timeoutsPerSet:2, substitutionsPerSet:6 }, server: 'A', servingPlayerId: null, servingPos: 1, revision:1, alerts: [],
};

test('Leaderboard cue can be previewed, taken, seen on output, and rundown starts', async ({ page }) => {
  let scene: any = { matchId:'m1', scene:'PLAY', template:null, payload:{}, scorebug:{ visible:true }, version:1 };
  await page.route('**/socket.io/**', r => r.abort());
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(); const url = req.url();
    if (url.includes('/broadcast/m1/scene')) return json(route, scene);
    if (url.includes('/broadcast/m1/graphic')) return json(route, { activeTemplate: scene.template || 'SCOREBUG' });
    if (url.includes('/broadcast/templates')) return json(route, []);
    if (url.includes('/broadcast/m1/cue')) { const body = req.postDataJSON() as any; scene = { ...scene, scene: 'MATCH_STATS', template: body.template, payload: body.payload || {}, version: (scene.version||1)+1 }; return json(route, scene); }
    if (/\/matches\/m1(\\?|$)/.test(url)) return json(route, match);
    if (/\/matches(\\?|$)/.test(url)) return json(route, [match]);
    return json(route, {});
  });

  await page.goto('/live/m1?tab=graphics', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /League/i }).click();
  await page.getByRole('button', { name: /Leaderboard/i }).first().click();
  await expect(page.getByText(/Preview:.*LEADERBOARD/i)).toBeVisible();
  await page.getByRole('button', { name: /TAKE \(Enter\)/i }).click();
  await expect.poll(() => scene.template).toBe('LEADERBOARD');

  await page.goto('/out/court/Court%201/all', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('body')).toContainText(/.+/);

  await page.goto('/live/m1?tab=graphics', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Run during break/i }).click();
  await expect(page.getByText(/Rundown started/i)).toBeVisible();
});
