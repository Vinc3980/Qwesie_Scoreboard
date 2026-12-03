import { test, expect } from '@playwright/test';

const json = (route: any, data: any, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString(), ...(status >= 400 ? { error: { message: data?.message || 'Error' } } : {}) }) });

const MATCH = {
  id: 'm1', status: 'LIVE', competitionId: 'c1', competition: { id: 'c1', name: 'League' },
  current_set: 1, max_sets: 5, match_no: 'M-1', court: 'Court 1', tournament: 'League', division: 'A',
  scheduledAt: '2026-01-01T10:00:00.000Z', match_date: '', started_at: '2026-01-01T10:00:00.000Z', ended_at: null,
  teams: {
    A: { id:'ta', name:'Home', shortName:'HOM', primaryColor:'#0ea5e9', textColor:'#fff', logoUrl:null, score:10, sets:0, timeouts:2, timeoutsUsed:0, timeoutsPerSet:2, substitutionsPerSet:6, substitutionsUsed:0, lineup:[], bench:[], onCourt:[], rotationOrder:[1,2,3,4,5,6], serverPosition:1, stats:{} },
    B: { id:'tb', name:'Away', shortName:'AWY', primaryColor:'#f97316', textColor:'#fff', logoUrl:null, score:8, sets:0, timeouts:2, timeoutsUsed:0, timeoutsPerSet:2, substitutionsPerSet:6, substitutionsUsed:0, lineup:[], bench:[], onCourt:[], rotationOrder:[1,2,3,4,5,6], serverPosition:1, stats:{} },
  },
  setHistory: [], events: [], flags: { setPoint:null, matchPoint:null, setWon:null, matchWon:null, pendingEnd:false, courtSwitchDue:false, isDecidingSet:false, technicalTimeoutDue:false },
  rules: { bestOfSets:5, setsToWin:3, regularSetPoints:25, finalSetPoints:15, minPointDifference:2, timeoutsPerSet:2, substitutionsPerSet:6 },
  server: 'A', servingPlayerId: null, servingPos: 1, referee1:'', referee2:'', revision:1, alerts: [],
};

test('competition brand updates on /out/court/all within 1.5s', async ({ page }) => {
  let brand = { primary:'#112233', secondary:'#223344', accent:'#ffcc00', background:'#0b1220', surface:'#111827', text:'#ffffff', muted:'#9fb0c8', teamColorProminence:'thin', source:'competition' };
  await page.route('**/socket.io/**', r => r.abort());
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/broadcast/m1/scene')) return json(route, { matchId:'m1', scene:'PLAY', template:null, payload:{}, scorebug:{ visible:true }, version:2, timerEndsAt:null, startedAt:null, brand });
    if (url.includes('/broadcast/m1/graphic')) return json(route, { activeTemplate:'SCOREBUG' });
    if (url.includes('/broadcast/templates')) return json(route, []);
    if (/\/matches\/m1(\?|$)/.test(url)) return json(route, MATCH);
    if (/\/matches(\?|$)/.test(url)) return json(route, [MATCH]);
    return json(route, {});
  });

  await page.goto('/out/court/Court%201/all', { waitUntil: 'domcontentloaded' });
  await expect.poll(async () => page.evaluate(() => getComputedStyle(document.querySelector('.broadcast-canvas') as Element).getPropertyValue('--brand-accent').trim()), { timeout: 1500 }).toBe('#ffcc00');
  await expect.poll(async () => page.evaluate(() => (document.querySelector('.broadcast-canvas') as HTMLElement)?.dataset.teamProminence), { timeout: 1500 }).toBe('thin');

  brand = { ...brand, accent:'#00ff88', teamColorProminence:'chip' };
  await page.waitForTimeout(1200);
  await expect.poll(async () => page.evaluate(() => getComputedStyle(document.querySelector('.broadcast-canvas') as Element).getPropertyValue('--brand-accent').trim()), { timeout: 1500 }).toBe('#00ff88');
  await expect.poll(async () => page.evaluate(() => (document.querySelector('.broadcast-canvas') as HTMLElement)?.dataset.teamProminence), { timeout: 1500 }).toBe('chip');
});
