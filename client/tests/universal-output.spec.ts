import { test, expect, type Page, type Route } from '@playwright/test';

const MATCH_ID = 'match-universal-1';
const TOKEN = 'test-output-token-abcdefghijklmnopqrstuvwxyz-123456';

type MockState = {
  mode: 'full' | 'overlay' | 'clean' | 'preview';
  status: number;
  scoreA: number;
  revision: number;
  failSnapshots: boolean;
  requested: string[];
};

function matchState(scoreA: number, revision: number) {
  return {
    id: MATCH_ID,
    status: 'LIVE',
    winner: null,
    current_set: 1,
    max_sets: 5,
    server: 'A',
    tournament: 'Test Tournament',
    division: 'Open',
    court: 'Court 1',
    match_no: 'U1',
    match_date: '2026-12-08',
    referee1: '',
    referee2: '',
    started_at: new Date().toISOString(),
    ended_at: null,
    server_time: new Date().toISOString(),
    teams: {
      A: { name: 'ALPHA VC', shortName: 'ALP', logoUrl: null, primaryColor: '#0ea5e9', secondaryColor: '#0369a1', textColor: '#fff', score: scoreA, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, lineup: [], bench: [], rotationOrder: [1,2,3,4,5,6], serverPosition: 1, stats: { kill: 0, error: 0, ace: 0, block: 0, dig: 0, assist: 0, side_out: 0 } },
      B: { name: 'BETA VC', shortName: 'BET', logoUrl: null, primaryColor: '#1d4ed8', secondaryColor: '#0f172a', textColor: '#fff', score: 9, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, lineup: [], bench: [], rotationOrder: [1,2,3,4,5,6], serverPosition: null, stats: { kill: 0, error: 0, ace: 0, block: 0, dig: 0, assist: 0, side_out: 0 } },
    },
    set_scores: { A: [scoreA, 0, 0, 0, 0], B: [9, 0, 0, 0, 0] },
    setHistory: [{ number: 1, scoreA, scoreB: 9, winner: null }],
    events: [],
    flags: { setPoint: null, matchPoint: null, setWon: null, matchWon: null, courtSwitchDue: false, isDecidingSet: false, technicalTimeoutDue: false },
    revision,
    lastEvent: null,
    rules: { bestOfSets: 5, setsToWin: 3, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, rallyScoring: true, timeoutsPerSet: 2, substitutionsPerSet: 6 },
    rotationLocked: false,
  };
}

const sceneState = {
  matchId: MATCH_ID,
  scene: 'PLAY',
  template: null,
  payload: {},
  lock: false,
  timerEndsAt: null,
  autoTriggers: {},
  version: 3,
  revision: 7,
  scorebug: { visible: true, mode: 'auto', position: 'top-left', scale: 1, variant: 'classic', showSetHistory: false, showPreMatch: true, showLogos: true, showTournament: true },
};

const json = (route: Route, data: any, status = 200) => route.fulfill({
  status,
  contentType: 'application/json',
  body: JSON.stringify({
    success: status < 400,
    data: status < 400 ? data : undefined,
    ...(status >= 400 ? { error: { message: data?.message || 'Error' } } : {}),
    timestamp: new Date().toISOString(),
  }),
});

async function mockOutput(page: Page, initial: Partial<MockState> = {}) {
  const s: MockState = {
    mode: 'full',
    status: 200,
    scoreA: 12,
    revision: 7,
    failSnapshots: false,
    requested: [],
    ...initial,
  };
  await page.route('**/socket.io/**', (route) => route.abort());
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = req.url();
    s.requested.push(url);

    if (/\/outputs\/public\//.test(url)) {
      if (s.status >= 400) return json(route, { message: 'Output not found or disabled' }, s.status);
      return json(route, {
        id: 'out1',
        name: 'Program output',
        mode: s.mode,
        modeLabel: s.mode,
        matchId: MATCH_ID,
        match: { id: MATCH_ID, status: 'LIVE', revision: s.revision, homeTeamName: 'ALPHA VC', awayTeamName: 'BETA VC', court: 'Court 1', scheduledAt: null },
      });
    }
    if (s.failSnapshots) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, error: { message: 'temporary' } }) });
    if (new RegExp(`/api/v1/matches/${MATCH_ID}$`).test(url)) return json(route, matchState(s.scoreA, s.revision));
    if (url.includes(`/api/v1/broadcast/${MATCH_ID}/scene`)) return json(route, { ...sceneState, revision: s.revision });
    if (url.includes(`/api/v1/broadcast/${MATCH_ID}/graphic`)) return json(route, { matchId: MATCH_ID, activeTemplate: 'SCOREBUG', visible: false, scene: 'PLAY' });
    return json(route, {});
  });
  return s;
}

const scorebug = (page: Page) => page.locator('[data-testid^="scorebug-variant-"]');

test.describe('universal broadcast output', () => {
  test('rejects an unknown or revoked token without exposing admin controls', async ({ page }) => {
    await mockOutput(page, { status: 404 });
    await page.goto(`/broadcast/output/${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Broadcast output unavailable')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/invalid, disabled or has been revoked/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Regenerate|Revoke|Delete|Copy output/i })).toHaveCount(0);
  });

  test('renders a full scoreboard on a transparent 1920x1080 stage', async ({ page }) => {
    await mockOutput(page, { mode: 'full' });
    await page.goto(`/broadcast/output/${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await expect(scorebug(page)).toBeVisible({ timeout: 15000 });
    await expect(page.locator('body')).toContainText(/ALPHA|ALP/i);
    await expect(page.getByRole('button', { name: /Regenerate|Revoke|Delete/i })).toHaveCount(0);

    const geometry = await page.evaluate(() => {
      const canvas = document.querySelector('.broadcast-canvas') as HTMLElement | null;
      const root = document.querySelector('.broadcast-stage-root') as HTMLElement | null;
      return {
        canvas: canvas ? { w: canvas.getBoundingClientRect().width / (window.innerWidth / 1920), h: canvas.getBoundingClientRect().height / (window.innerHeight / 1080) } : null,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        rootBg: root ? getComputedStyle(root).backgroundColor : null,
      };
    });
    expect(geometry.canvas?.w).toBeCloseTo(1920, 0);
    expect(geometry.canvas?.h).toBeCloseTo(1080, 0);
    expect(geometry.bodyBg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    expect(geometry.rootBg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  });

  test('Overlay mode renders graphics only; Clean mode renders the scoreboard only', async ({ page }) => {
    await mockOutput(page, { mode: 'overlay' });
    await page.goto(`/broadcast/output/${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid^="scorebug-variant-"]')).toHaveCount(0, { timeout: 15000 });

    await page.unroute('**/api/v1/**');
    await mockOutput(page, { mode: 'clean' });
    await page.goto(`/broadcast/output/${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await expect(scorebug(page)).toBeVisible({ timeout: 15000 });

    // A public output must never request the management list endpoint.
    const body = await page.locator('body').innerText();
    expect(body).toMatch(/ALPHA|ALP/i);
  });

  test('Preview mode uses a checkerboard and marks itself as preview', async ({ page }) => {
    await mockOutput(page, { mode: 'preview' });
    await page.goto(`/broadcast/output/${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await expect(scorebug(page)).toBeVisible({ timeout: 15000 });
    await expect(page.locator('body')).toContainText('PREVIEW');
    const rootBg = await page.evaluate(() => {
      const root = document.querySelector('.broadcast-stage-root') as HTMLElement | null;
      return root ? getComputedStyle(root).backgroundColor : null;
    });
    expect(rootBg).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  });

  test('receives live score updates without reload and keeps state through a snapshot failure', async ({ page }) => {
    const s = await mockOutput(page, { mode: 'full', scoreA: 12 });
    await page.goto(`/broadcast/output/${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await expect(scorebug(page)).toContainText('12', { timeout: 15000 });

    // Server update: next polling snapshot carries the new score/revision.
    s.scoreA = 17;
    s.revision = 8;
    await expect(scorebug(page)).toContainText('17', { timeout: 15000 });

    // A transient failure must not blank the composition.
    s.failSnapshots = true;
    await page.waitForTimeout(6000);
    await expect(scorebug(page)).toBeVisible();

    // Recovery restores the latest authoritative snapshot.
    s.failSnapshots = false;
    s.scoreA = 21;
    s.revision = 9;
    await expect(scorebug(page)).toContainText('21', { timeout: 15000 });
  });

  test('revocation after load stops rendering without showing an error card', async ({ page }) => {
    test.setTimeout(60_000);
    const s = await mockOutput(page, { mode: 'full', scoreA: 12 });
    await page.goto(`/broadcast/output/${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await expect(scorebug(page)).toContainText('12', { timeout: 15000 });

    // Operator revokes the token. The open source must stop on the next
    // token recheck, without a reload and without leaving stale graphics on air.
    s.status = 404;
    await expect(scorebug(page)).toHaveCount(0, { timeout: 35_000 });
    await expect(page.getByText('Broadcast output unavailable')).toHaveCount(0);
  });

  test('only requests the token-bound match and never the admin API', async ({ page }) => {
    const s = await mockOutput(page, { mode: 'full' });
    await page.goto(`/broadcast/output/${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await expect(scorebug(page)).toBeVisible({ timeout: 15000 });
    expect(s.requested.some((u) => /\/api\/v1\/outputs\/public\//.test(u))).toBe(true);
    expect(s.requested.some((u) => /\/api\/v1\/outputs(\?|$)/.test(u))).toBe(false);
    expect(s.requested.some((u) => /\/api\/v1\/system\//.test(u))).toBe(false);
    expect(s.requested.some((u) => /\/api\/v1\/matches\/[^/]+$/.test(u) && !u.includes(MATCH_ID))).toBe(false);
  });
});
