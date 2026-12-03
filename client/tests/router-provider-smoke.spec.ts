import { test, expect, type Page } from '@playwright/test';

/**
 * Router/provider regression smoke.
 *
 * Goal: no white screen and no data-router/provider crash on any console
 * screen. Every sidebar item is clicked, and every New/Register/Edit entry
 * point is opened. The test fails on:
 *  - a route error page ("Something went wrong" / "Page failed to load")
 *  - any "must be used within" provider message
 *  - any console error or uncaught page error (network noise filtered)
 */

const json = (route: any, data: any, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString() }),
  });

const admin = { id: 'u1', username: 'admin', displayName: 'Admin One', role: 'ADMIN', mustChangePassword: false };

const match = {
  id: 'm1', status: 'SCHEDULED', competitionId: 'c1', current_set: 1, max_sets: 5, match_no: 'M-1', court: 'Court 1', tournament: 'League', division: 'A', divisionId: 'd1',
  scheduledAt: '2026-01-01T10:00:00.000Z', started_at: null, ended_at: null,
  teams: {
    A: { id: 'ta', name: 'Home', shortName: 'HOM', primaryColor: '#0ea5e9', textColor: '#fff', logoUrl: null, score: 0, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionsUsed: 0, lineup: [], bench: [], onCourt: [], rotationOrder: [1, 2, 3, 4, 5, 6], serverPosition: 1, stats: {} },
    B: { id: 'tb', name: 'Away', shortName: 'AWY', primaryColor: '#f97316', textColor: '#fff', logoUrl: null, score: 0, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionsUsed: 0, lineup: [], bench: [], onCourt: [], rotationOrder: [1, 2, 3, 4, 5, 6], serverPosition: 1, stats: {} },
  },
  setHistory: [], events: [], flags: {}, rules: { bestOfSets: 5, setsToWin: 3, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, timeoutsPerSet: 2, substitutionsPerSet: 6 }, server: 'A', servingPlayerId: null, servingPos: 1, revision: 1, alerts: [],
};

const team = {
  id: 't1', name: 'Team One', shortName: 'T1', code: 'T1', city: 'Accra', country: 'Ghana', category: 'MEN',
  primaryColor: '#0ea5e9', secondaryColor: '#0369a1', textColor: '#ffffff', logoUrl: null,
  coachName: 'Coach', assistantCoachName: '', managerName: '', _count: { players: 5 },
};

const player = {
  id: 'p1', name: 'Player One', firstName: 'Player', lastName: 'One', jerseyNumber: 7, position: 'OH',
  teamId: 't1', team: { id: 't1', name: 'Team One', shortName: 'T1' }, active: true,
};

const competition = {
  id: 'c1', name: 'Comp 1', season: '2026', organizer: 'Org', description: '', category: 'MEN', ageGroup: 'Senior',
  divisions: [], _count: { matches: 2, teams: 2 }, pointsRule: { preset: 'fivb' },
};

async function setup(page: Page) {
  await page.route('**/socket.io/**', (route) => route.abort());
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();

    if (method !== 'GET') return json(route, {});
    if (path.endsWith('/auth/me')) return json(route, { user: admin });
    if (path.endsWith('/auth/bootstrap-status')) return json(route, { needsBootstrap: false, setupTokenRequired: false });
    if (path.endsWith('/auth/smtp-status')) return json(route, { enabled: false });
    if (path.includes('/auth/users')) return json(route, []);
    if (path.endsWith('/system/info')) {
      return json(route, { version: 'test', port: 3000, lanIpv4: [], connectedClients: { total: 0, byType: { scorebug: 0, graphics: 0, console: 0, other: 0 } } });
    }
    if (path.includes('/system/brand/global')) return json(route, null);
    if (path.includes('/system/courts')) return json(route, { courts: [] });
    if (/\/matches\/m1$/.test(path)) return json(route, match);
    if (/\/matches$/.test(path)) return json(route, [match]);
    if (/\/teams\/t1$/.test(path)) return json(route, team);
    if (/\/teams\/t1\/enrollments$/.test(path)) return json(route, []);
    if (/\/teams$/.test(path)) return json(route, [team]);
    if (/\/players\/p1$/.test(path)) return json(route, player);
    if (/\/players$/.test(path)) return json(route, [player]);
    if (/\/competitions\/c1\/divisions$/.test(path)) return json(route, competition.divisions);
    if (/\/competitions\/c1$/.test(path)) return json(route, competition);
    if (/\/competitions$/.test(path)) return json(route, [competition]);
    if (path.includes('/venues')) return json(route, []);
    if (path.includes('/courts')) return json(route, []);
    if (path.includes('/broadcast/templates')) return json(route, []);
    if (/\/broadcast\/m1\/scene/.test(path)) return json(route, { matchId: 'm1', scene: 'PLAY', template: null, payload: {}, scorebug: { visible: true }, version: 1, timerEndsAt: null, startedAt: null });
    if (/\/broadcast\/m1\/graphic/.test(path)) return json(route, { activeTemplate: 'SCOREBUG', visible: true, payload: {} });
    if (path.includes('/broadcast/')) return json(route, {});
    if (path.includes('/scorebug-themes')) return json(route, []);
    if (path.includes('/leaderboards')) return json(route, []);
    return json(route, []);
  });
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  const isNoise = (text: string) =>
    /favicon|websocket|socket\.io|download the react devtools|\[vite\]|net::ERR_ABORTED|Failed to load resource/i.test(text);

  page.on('pageerror', (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (isNoise(text)) return;
    errors.push(`console: ${text}`);
  });
  return errors;
}

async function expectHealthy(page: Page, errors: string[], label: string) {
  const body = page.locator('body');
  await expect(body, `${label}: provider crash`).not.toContainText('must be used within');
  await expect(body, `${label}: route error boundary`).not.toContainText('Something went wrong');
  await expect(body, `${label}: chunk error boundary`).not.toContainText('Page failed to load');
  await expect(body, `${label}: unexpected application error`).not.toContainText('Unexpected Application Error');
  expect(errors, `${label}: console/page errors\n${errors.join('\n')}`).toEqual([]);
}

const SIDEBAR = [
  ['Overview', '/overview'],
  ['Matches', '/matches'],
  ['Teams', '/teams'],
  ['Players', '/players'],
  ['Competitions', '/competitions'],
  ['Leaderboard', '/leaderboard'],
  ['Leaderboard Hub', '/leaderboards'],
  ['Fixtures', '/fixtures'],
  ['Live Control', '/live'],
  ['Scorebug Designer', '/design/scorebug'],
  ['Leaderboard Designer', '/design/leaderboard'],
  ['Statistics', '/statistics'],
  ['Match Archive', '/archive'],
  ['Reports', '/reports'],
  ['Settings', '/settings'],
  ['Users', '/users'],
] as const;

test.describe('router/provider smoke', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await setup(page);
  });

  test('every sidebar item opens without router or provider errors', async ({ page }) => {
    const errors = collectErrors(page);
    for (const [label, path] of SIDEBAR) {
      await page.goto('/overview', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('aside')).toBeVisible({ timeout: 15_000 });
      await page.locator('aside nav').getByRole('link', { name: label, exact: true }).click();
      const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      await expect(page).toHaveURL(new RegExp(`${escaped}(\\?|$)`));
      await page.waitForLoadState('networkidle').catch(() => {});
      await expectHealthy(page, errors, `sidebar ${label}`);
    }
  });

  test('legacy and public routes do not use console providers', async ({ page }) => {
    const errors = collectErrors(page);

    await page.goto('/broadcast', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/live.*tab=graphics/, { timeout: 15_000 });
    await expectHealthy(page, errors, '/broadcast redirect');

    await page.goto('/p/c1/standings', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('aside')).toHaveCount(0);
    await expectHealthy(page, errors, 'public standings');

    await page.goto('/overlay/scorebug', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('aside')).toHaveCount(0);
    await expectHealthy(page, errors, 'overlay scorebug');
  });

  test('every New/Register/Edit screen opens', async ({ page }) => {
    const errors = collectErrors(page);

    await page.goto('/teams', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Team Directory')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Register Team/i }).click();
    await expect(page).toHaveURL(/\/teams\/new$/);
    await expect(page.getByText('Register Team')).toBeVisible();
    await expectHealthy(page, errors, 'teams/new');

    await page.goto('/teams', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /^Edit$/ }).first().click();
    await expect(page).toHaveURL(/\/teams\/t1\/edit$/);
    await expect(page.getByText('Edit Team')).toBeVisible();
    await expectHealthy(page, errors, 'teams/:id/edit');

    await page.goto('/competitions', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Competition & Tournament List')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /New Competition/i }).click();
    await expect(page).toHaveURL(/\/competitions\/new$/);
    await expect(page.getByText('Create Competition')).toBeVisible();
    await expectHealthy(page, errors, 'competitions/new');

    await page.goto('/competitions', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /^Edit$/ }).first().click();
    await expect(page).toHaveURL(/\/competitions\/c1\/edit$/);
    await expect(page.getByText('Edit Competition')).toBeVisible();
    await expectHealthy(page, errors, 'competitions/:id/edit');

    await page.goto('/matches', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /New match/i }).click();
    await expect(page).toHaveURL(/\/matches\/new$/);
    await expectHealthy(page, errors, 'matches/new');

    await page.goto('/matches', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Edit setup|Finish setup/i }).first().click();
    await expect(page).toHaveURL(/\/matches\/m1\/setup$/);
    await expectHealthy(page, errors, 'matches/:id/setup');

    await page.goto('/players', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Add Player/i }).click();
    await expect(page.getByText('Register Player')).toBeVisible();
    await expectHealthy(page, errors, 'players modal');

    await page.goto('/users', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('User Management')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: /Create user/i })).toBeVisible();
    await expectHealthy(page, errors, 'users');
  });

  test('unsaved-changes dialog appears only for dirty forms', async ({ page }) => {
    const errors = collectErrors(page);

    // Clean form: leaving must not prompt.
    await page.goto('/teams/new', { waitUntil: 'domcontentloaded' });
    await page.locator('aside nav').getByRole('link', { name: 'Teams', exact: true }).click();
    await expect(page).toHaveURL(/\/teams$/);
    await expect(page.getByTestId('unsaved-changes-dialog')).toHaveCount(0);

    // Dirty form: leaving prompts, Stay keeps the page, Leave navigates.
    await page.goto('/teams/t1/edit', { waitUntil: 'domcontentloaded' });
    // The shared <Label> is presentational (no htmlFor), so target the first
    // text input in the Details section directly.
    const name = page.locator('main input:not([type])').first();
    await name.fill('Team One Changed');
    await page.locator('aside nav').getByRole('link', { name: 'Teams', exact: true }).click();
    await expect(page.getByTestId('unsaved-changes-dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Stay on page' }).click();
    await expect(page.getByTestId('unsaved-changes-dialog')).toHaveCount(0);
    await expect(page).toHaveURL(/\/teams\/t1\/edit$/);

    await page.locator('aside nav').getByRole('link', { name: 'Teams', exact: true }).click();
    await expect(page.getByTestId('unsaved-changes-dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Leave without saving' }).click();
    await expect(page).toHaveURL(/\/teams$/);
    await expectHealthy(page, errors, 'unsaved changes guard');
  });
});
