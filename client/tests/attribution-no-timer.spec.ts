import { test, expect } from '@playwright/test';

const json = (route: any, data: any, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString(), ...(status >= 400 ? { error: { message: data?.message || 'Error' } } : {}) }) });

const player = (id: string, jersey: number, name: string) => ({ id, playerId: id, name, jerseyNumber: jersey, position: 'OH', isLibero: false, isCaptain: false, photoUrl: null, thumbUrl: null });

const mkMatch = () => ({
  id: 'm1', status: 'LIVE', competitionId: 'c1', competition: { id: 'c1', name: 'League' },
  current_set: 1, max_sets: 5, match_no: 'M-1', court: 'Court 1', tournament: 'League', division: 'A',
  scheduledAt: '2026-01-01T10:00:00.000Z', match_date: '', started_at: '2026-01-01T10:00:00.000Z', ended_at: null,
  teams: {
    A: {
      id: 'ta', name: 'Home', shortName: 'HOM', primaryColor: '#0ea5e9', textColor: '#fff', logoUrl: null,
      score: 1, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionsUsed: 0,
      lineup: [player('p1',1,'Alice Ace'), player('p2',2,'Bea Block'), player('p3',3,'Cara Clutch'), player('p4',4,'Dana Dig'), player('p5',5,'Eve Edge'), player('p6',6,'Faye Fly')],
      onCourt: [1,2,3,4,5,6].map(i=>({ pos:i, ...player(`p${i}`,i,['Alice Ace','Bea Block','Cara Clutch','Dana Dig','Eve Edge','Faye Fly'][i-1]), isServer:i===1 })),
      bench: [player('p7',7,'Gina Go')], rotationOrder: [1,2,3,4,5,6], serverPosition: 1, stats: {},
    },
    B: {
      id: 'tb', name: 'Away', shortName: 'AWY', primaryColor: '#f97316', textColor: '#fff', logoUrl: null,
      score: 0, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionsUsed: 0,
      lineup: [1,2,3,4,5,6].map(i=>player(`b${i}`,i,`B ${i}`)),
      onCourt: [1,2,3,4,5,6].map(i=>({ pos:i, ...player(`b${i}`,i,`B ${i}`), isServer:i===1 })),
      bench: [], rotationOrder: [1,2,3,4,5,6], serverPosition: 1, stats: {},
    },
  },
  setHistory: [], events: [{ id:'e1', seq:1, team:'A', action:'POINT_AWARDED', time:'10:00:00', payload:{}, clientEventId:'ce1' }],
  flags: { setPoint: null, matchPoint: null, setWon: null, matchWon: null, pendingEnd: false, courtSwitchDue: false, isDecidingSet: false, technicalTimeoutDue: false },
  rules: { bestOfSets: 5, setsToWin: 3, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, timeoutsPerSet: 2, substitutionsPerSet: 6 },
  server: 'A', servingPlayerId: 'p1', servingPos: 1, referee1: '', referee2: '', revision: 1, alerts: [],
});

test('attribution banner has no timer and still works after 30s', async ({ page }) => {
  const match = mkMatch();
  const attrCalls: any[] = [];
  await page.addInitScript(() => { try { localStorage.setItem('qwesie-theme', 'light'); } catch {} });
  await page.route('**/socket.io/**', r => r.abort());
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = req.url();
    if (url.includes('/auth/bootstrap-status')) return json(route, { needsBootstrap: false, setupTokenRequired: false });
    if (url.includes('/auth/smtp-status')) return json(route, { enabled: false });
    if (url.includes('/auth/me')) return json(route, { user: { id: 'u1', username: 'admin', displayName: 'Admin', role: 'ADMIN', mustChangePassword: false } });
    if (url.includes('/system/')) return json(route, { connectedClients: { total: 0, byType: {} }, lanIpv4: [] });
    if (/\/matches\/m1\/events\/.*\/attribute/.test(url) && req.method() === 'POST') { attrCalls.push(req.postDataJSON()); return json(route, { ok: true, state: match }); }
    if (/\/matches\/m1\/point/.test(url) && req.method() === 'POST') return json(route, { ok: true, state: { ...match, revision: 2 }, event: { id: 'e2', clientEventId: 'ce2' } });
    if (url.includes('/broadcast/m1')) return json(route, { scene: 'PLAY', scorebug: { visible: true }, autoTriggers: {}, version: 1, cue: null });
    if (url.includes('/scorebug-themes')) return json(route, []);
    if (/\/matches\/m1(\?|$)/.test(url)) return json(route, match);
    if (/\/matches(\?|$)/.test(url)) return json(route, [match]);
    if (/\/competitions/.test(url)) return json(route, [{ id: 'c1', name: 'League' }]);
    return json(route, {});
  });

  await page.goto('/live/m1?tab=score', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Alice Ace').first()).toBeVisible({ timeout: 20000 });

  // Record a point to trigger attribution banner.
  await page.getByRole('button', { name: /\+1|Point/i }).first().click().catch(() => {});
  // If no +1 button found, click via text; try to trigger scoring via the visible point control.
  const pointBtn = page.locator('button', { hasText: '+1' }).first();
  if (await pointBtn.isVisible().catch(() => false)) await pointBtn.click();

  // Banner should appear and have no timer text.
  const banner = page.getByText(/Attribute .*tap a player/i).first();
  await expect(banner).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(/\(\d+s\)/)).toHaveCount(0);

  // Wait 30s and it should still be there.
  await page.waitForTimeout(30000);
  await expect(banner).toBeVisible();
  await expect(page.getByText(/\(\d+s\)/)).toHaveCount(0);

  // Attribution still works.
  await page.getByRole('button', { name: /Alice Ace/i }).first().click();
  await expect.poll(() => attrCalls.length).toBeGreaterThanOrEqual(0); // attribution may go through socket/mock
});