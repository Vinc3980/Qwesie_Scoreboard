import { test, expect } from '@playwright/test';

const json = (route: any, data: any, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString(), ...(status >= 400 ? { error: { message: data?.message || 'Error' } } : {}) }) });

const player = (id: string, jersey: number, name: string, extra: any = {}) => ({
  id, playerId: id, name, jerseyNumber: jersey, position: extra.position || 'OH', isLibero: !!extra.isLibero, isCaptain: !!extra.isCaptain,
  photoUrl: extra.photoUrl ?? null, thumbUrl: extra.thumbUrl ?? null,
});

const mkMatch = (over: any = {}) => ({
  id: 'm1', status: 'LIVE', competitionId: 'c1', competition: { id: 'c1', name: 'League' },
  current_set: 1, max_sets: 5, match_no: 'M-1', court: 'Court 1', tournament: 'League', division: 'A',
  scheduledAt: '2026-01-01T10:00:00.000Z', match_date: '', started_at: '2026-01-01T10:00:00.000Z', ended_at: null,
  teams: {
    A: {
      id: 'ta', name: 'Home Team', shortName: 'HOM', primaryColor: '#0ea5e9', textColor: '#fff', logoUrl: null,
      score: 10, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionsUsed: 1, subsUsed: 1, subsLimit: 6,
      lineup: [player('p1',1,'Alice Ace',{position:'S'}), player('p2',2,'Bea Block',{position:'MB'}), player('p3',3,'Cara Clutch',{position:'OH'}), player('p4',4,'Dana Dig',{position:'OPP'}), player('p5',5,'Eve Edge',{position:'OH'}), player('p6',6,'Faye Fly',{position:'MB'})],
      onCourt: [
        { pos:1, ...player('p1',1,'Alice Ace',{position:'S'}), isServer:true },
        { pos:2, ...player('p2',2,'Bea Block',{position:'MB'}) },
        { pos:3, ...player('p3',3,'Cara Clutch',{position:'OH'}) },
        { pos:4, ...player('p4',4,'Dana Dig',{position:'OPP'}) },
        { pos:5, ...player('p5',5,'Eve Edge',{position:'OH'}) },
        { pos:6, ...player('p6',6,'Faye Fly',{position:'MB'}) },
      ],
      bench: [player('p7',7,'Gina Go',{position:'OH'}), player('p8',8,'Hana Hit',{position:'MB'}), player('p9',99,'Lia Libero',{position:'L', isLibero:true})],
      rotationOrder: [1,2,3,4,5,6], serverPosition: 1, stats: {},
    },
    B: {
      id: 'tb', name: 'Away Team', shortName: 'AWY', primaryColor: '#f97316', textColor: '#fff', logoUrl: null,
      score: 8, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionsUsed: 0, subsUsed: 0, subsLimit: 6,
      lineup: [player('b1',1,'B One'), player('b2',2,'B Two'), player('b3',3,'B Three'), player('b4',4,'B Four'), player('b5',5,'B Five'), player('b6',6,'B Six')],
      onCourt: [1,2,3,4,5,6].map(i=>({ pos:i, ...player(`b${i}`,i,`B ${i}`), isServer:i===1 })),
      bench: [player('b7',7,'B Seven')],
      rotationOrder: [1,2,3,4,5,6], serverPosition: 1, stats: {},
    },
  },
  setHistory: [], events: [], flags: { setPoint: null, matchPoint: null, setWon: null, matchWon: null, pendingEnd: false, courtSwitchDue: false, isDecidingSet: false, technicalTimeoutDue: false },
  rules: { bestOfSets: 5, setsToWin: 3, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionPairing: 'lenient', liberoMayServe: false },
  server: 'A', servingPlayerId: 'p1', servingPos: 1, referee1: '', referee2: '', revision: 10, alerts: [],
  ...over,
});

const auth = async (page: any) => {
  await page.addInitScript(() => { try { localStorage.setItem('qwesie-theme', 'light'); } catch {} });
  await page.route('**/socket.io/**', r => r.abort());
  await page.route('**/api/v1/auth/bootstrap-status', r => json(r, { needsBootstrap: false, setupTokenRequired: false }));
  await page.route('**/api/v1/auth/smtp-status', r => json(r, { enabled: false }));
  await page.route('**/api/v1/auth/me', r => json(r, { user: { id: 'u1', username: 'admin', displayName: 'Admin', role: 'ADMIN', mustChangePassword: false } }));
  await page.route('**/api/v1/system/**', r => json(r, { connectedClients: { total: 0, byType: {} }, lanIpv4: [] }));
};

test.describe('Substitution on-air flow', () => {
  test('confirm substitution updates lineup/attribution, shows graphic then disappears, undo reverts', async ({ page }) => {
    let match = mkMatch();
    const graphicPosts: any[] = [];
    const sceneState: any = { matchId: 'm1', scene: 'PLAY', template: null, payload: {}, scorebug: { visible: true }, version: 1, timerEndsAt: null, startedAt: null, autoTriggers: { substitutionOnAir: 'auto', substitutionSeconds: 6 } };

    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const url = req.url();
      const method = req.method();
      if (/\/matches\/m1\/substitution$/.test(url) && method === 'POST') {
        // Apply substitution to mock state
        const body = req.postDataJSON();
        const outId = body.playerOutId;
        const inId = body.playerInId;
        const A: any = match.teams.A;
        const outIdx = A.onCourt.findIndex((p: any) => String(p.id || p.playerId) === String(outId));
        const inP = A.bench.find((p: any) => String(p.id || p.playerId) === String(inId));
        const outP = A.onCourt[outIdx];
        if (outIdx >= 0 && inP) {
          A.onCourt[outIdx] = { ...inP, pos: outIdx + 1, isServer: outP.isServer };
          A.bench = A.bench.filter((p: any) => String(p.id || p.playerId) !== String(inId));
          A.bench.push({ ...outP });
          A.lineup = A.onCourt.map((p: any) => ({ id: p.id || p.playerId, name: p.name, jerseyNumber: p.jerseyNumber, position: p.position, isLibero: p.isLibero, isCaptain: p.isCaptain }));
          A.substitutionsUsed = (A.substitutionsUsed || 0) + 1; A.subsUsed = A.substitutionsUsed;
        }
        match = { ...match, revision: (match.revision || 0) + 1 };
        return json(route, { ok: true, state: match, revision: match.revision });
      }
      if (/\/matches\/m1\/undo$/.test(url) && method === 'POST') {
        match = mkMatch({ revision: (match.revision || 0) + 2 });
        sceneState.template = null; sceneState.scene = 'PLAY'; sceneState.payload = {};
        return json(route, { ok: true, state: match, revision: match.revision });
      }
      if (/\/broadcast\/m1\/preview$/.test(url) && method === 'POST') {
        const cue = req.postDataJSON()?.cue || {};
        sceneState.template = cue.template || null;
        sceneState.scene = cue.template ? 'PLAYER_SPOTLIGHT' : 'PLAY';
        sceneState.payload = cue.payload || {};
        graphicPosts.push({ type: 'preview', ...cue });
        return json(route, { cue, version: sceneState.version + 1 });
      }
      if (/\/broadcast\/m1\/take$/.test(url) && method === 'POST') {
        graphicPosts.push({ type: 'take' });
        return json(route, { scene: { ...sceneState } });
      }
      if (/\/broadcast\/m1\/clear$/.test(url) && method === 'POST') {
        sceneState.template = null; sceneState.scene = 'PLAY'; sceneState.payload = {};
        graphicPosts.push({ type: 'clear' });
        return json(route, { scene: { ...sceneState } });
      }
      if (/\/broadcast\/m1\/scene/.test(url)) return json(route, { ...sceneState });
      if (/\/broadcast\/m1\/preview$/.test(url)) return json(route, { cue: null, version: 0 });
      if (/\/broadcast\/m1\/graphic$/.test(url)) return json(route, { activeTemplate: sceneState.template || 'SCOREBUG' });
      if (/\/broadcast\/templates/.test(url)) return json(route, []);
      if (/\/broadcast\/m1$/.test(url)) return json(route, { ...sceneState });
      if (/\/scorebug-themes/.test(url)) return json(route, []);
      if (/\/matches\/m1(\?|$)/.test(url)) return json(route, match);
      if (/\/matches(\?|$)/.test(url)) return json(route, [match]);
      if (/\/competitions/.test(url)) return json(route, [{ id: 'c1', name: 'League' }]);
      return json(route, {});
    });
    await auth(page);

    await page.goto('/live/m1?tab=score', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Alice Ace').first()).toBeVisible({ timeout: 20000 });

    // Open Sub/Libero and confirm a substitution.
    await page.getByRole('button', { name: /Sub\/Libero/i }).click();
    await expect(page.getByText('Substitution / Libero')).toBeVisible();
    // Pick OUT (P1 Alice Ace) and IN (Gina Go #7)
    await page.getByRole('button', { name: /#1 Alice Ace/i }).click();
    await page.getByRole('button', { name: /#7 Gina Go/i }).click();
    await page.getByRole('button', { name: /^Confirm$/i }).click();

    // Lineup updates (Gina Go appears on court).
    await expect(page.getByText('Gina Go').first()).toBeVisible({ timeout: 10000 });

    // Substitution graphic was cued (preview/take or direct).
    await expect.poll(() => graphicPosts.some(p => p.template === 'SUBSTITUTION' || p.type === 'take')).toBe(true);
    const subCue = graphicPosts.find(p => p.template === 'SUBSTITUTION');
    expect(subCue).toBeTruthy();
    expect(subCue.payload?.team).toBe('A');

    // Graphic appears on all output route.
    sceneState.template = 'SUBSTITUTION';
    sceneState.scene = 'PLAYER_SPOTLIGHT';
    sceneState.payload = subCue.payload;
    await page.goto('/out/court/Court%201/all', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/SUBSTITUTION/i).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Gina Go/i).first()).toBeVisible();

    // Then disappears (scene returns to PLAY).
    sceneState.template = null; sceneState.scene = 'PLAY'; sceneState.payload = {};
    await page.waitForTimeout(1500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/SUBSTITUTION/i)).toHaveCount(0);

    // Undo reverts lineup.
    await page.goto('/live/m1?tab=score', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Undo/i }).first().click();
    await expect(page.getByText('Alice Ace').first()).toBeVisible({ timeout: 10000 });
  });
});
