import { test, expect, type Page, type Locator } from '@playwright/test';

/**
 * Blank-content regression matrix.
 *
 * Reproduces the operator scenario: click through the console with the HTTP
 * cache disabled, Slow 4G latency/bandwidth and a 4x CPU slowdown. The bug was
 * that navigating to a lazy page (most often the Scorebug / Leaderboard
 * Designer) could leave the content area blank at opacity 0 until a refresh.
 *
 * For every navigation we assert, within 3s, that the content area is alive
 * (route heading, or the in-shell page skeleton while the chunk downloads),
 * the route wrapper is at opacity 1 with a non-zero height, there is no error
 * boundary, and no new console/page errors were emitted. We then require the
 * real heading to appear (cold chunks can take longer than 3s on Slow 4G).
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
    if (/\/matches\/current$/.test(path)) return json(route, match);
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

type Target = {
  label: string;
  path: string;
  heading?: string;
  button?: string;
  text?: RegExp;
};

const SIDEBAR: Target[] = [
  { label: 'Overview', path: '/overview', heading: 'Match-day launchpad' },
  { label: 'Matches', path: '/matches', heading: 'Matches' },
  { label: 'Teams', path: '/teams', heading: 'Teams' },
  { label: 'Players', path: '/players', heading: 'Players' },
  { label: 'Competitions', path: '/competitions', heading: 'Competitions' },
  { label: 'Leaderboard', path: '/leaderboard', heading: 'Leaderboard' },
  { label: 'Leaderboard Hub', path: '/leaderboards', heading: 'Leaderboard Hub' },
  { label: 'Fixtures', path: '/fixtures', heading: 'Fixtures' },
  { label: 'Live Control', path: '/live', button: 'Score' },
  { label: 'Scorebug Designer', path: '/design/scorebug', text: /Scorebug Designer/ },
  { label: 'Leaderboard Designer', path: '/design/leaderboard', heading: 'Leaderboard Designer' },
  { label: 'Statistics', path: '/statistics', heading: 'Statistics' },
  { label: 'Match Archive', path: '/archive', heading: 'Match Archive' },
  { label: 'Reports', path: '/reports', heading: 'Reports' },
  { label: 'Settings', path: '/settings', heading: 'Settings' },
  { label: 'Users', path: '/users', heading: 'User Management' },
];

const SOURCE_LABELS = ['Overview', 'Live Control', 'Teams', 'Fixtures', 'Settings'];
const REPEATS = Math.max(1, Number(process.env.BLANK_PAGE_REPEATS || 3));
const DESIGNER_REPEATS = Math.max(1, Number(process.env.BLANK_PAGE_DESIGNER_REPEATS || 20));

const ERROR_NOISE = /favicon|websocket|socket\.io|download the react devtools|\[vite\]|net::ERR_ABORTED|Failed to load resource|WebSocket connection/i;

function createErrorTracker(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (ERROR_NOISE.test(text)) return;
    errors.push(`console: ${text}`);
  });
  return {
    mark: () => errors.length,
    since: (mark: number) => errors.slice(mark),
  };
}

async function enableSlowConditions(page: Page, reducedMotion: boolean) {
  if (reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  // Slow 4G: ~1.6 Mbps down, ~750 kbps up, 150 ms RTT.
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: Math.round((1.6 * 1024 * 1024) / 8),
    uploadThroughput: Math.round((750 * 1024) / 8),
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}

function markerLocator(page: Page, target: Target): Locator {
  const wrapper = page.locator('[data-route-content]');
  if (target.heading) return wrapper.getByRole('heading', { name: target.heading, exact: true }).first();
  if (target.button) return wrapper.getByRole('button', { name: target.button, exact: true }).first();
  return wrapper.getByText(target.text!).first();
}

async function expectNoErrorBoundary(page: Page, label: string) {
  const body = page.locator('body');
  await expect(body, `${label}: route error boundary`).not.toContainText('Something went wrong');
  await expect(body, `${label}: chunk error boundary`).not.toContainText('Page failed to load');
  await expect(body, `${label}: unexpected application error`).not.toContainText('Unexpected Application Error');
  await expect(body, `${label}: provider crash`).not.toContainText('must be used within');
}

async function expectContentVisible(
  page: Page,
  target: Target,
  errors: ReturnType<typeof createErrorTracker>,
  mark: number,
  label: string,
) {
  const escaped = target.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await expect(page, `${label}: URL`).toHaveURL(new RegExp(`${escaped}(\\?|$)`), { timeout: 10_000 });

  const wrapper = page.locator('[data-route-content]');
  const skeleton = page.getByTestId('page-skeleton');
  const marker = markerLocator(page, target);

  // Within 3s the content area must be alive. React Router keeps the previous
  // page visible during a transition, so accept: the in-shell skeleton, the
  // target heading, or the still-visible previous page. A blank area at
  // opacity 0 / zero height fails here.
  await expect
    .poll(
      async () => {
        if (await skeleton.isVisible().catch(() => false)) return 'skeleton';
        if (await marker.isVisible().catch(() => false)) return 'target';
        const state = await wrapper
          .evaluate((el) => {
            const style = window.getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            return {
              opacity: style.opacity,
              height: rect.height,
              textLength: (el as HTMLElement).innerText.trim().length,
            };
          })
          .catch(() => null);
        if (state && state.opacity === '1' && state.height > 0 && state.textLength > 0) return 'previous-content';
        return 'blank';
      },
      { timeout: 3_000, message: `${label}: blank content area` },
    )
    .not.toBe('blank');

  await expect(marker, `${label}: heading/content did not render`).toBeVisible({ timeout: 15_000 });

  const readMetrics = () =>
    wrapper.evaluate((el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        opacity: style.opacity,
        height: rect.height,
        width: rect.width,
        textLength: (el as HTMLElement).innerText.trim().length,
      };
    });

  // The enter animation is 180ms; wait for it to settle, but never longer than
  // the 3s budget. A stuck opacity < 1 fails.
  await expect
    .poll(async () => (await readMetrics()).opacity, { timeout: 3_000, message: `${label}: wrapper opacity` })
    .toBe('1');

  const metrics = await readMetrics();
  expect(metrics.opacity, `${label}: wrapper opacity`).toBe('1');
  expect(metrics.height, `${label}: wrapper height`).toBeGreaterThan(0);
  expect(metrics.width, `${label}: wrapper width`).toBeGreaterThan(0);
  expect(metrics.textLength, `${label}: wrapper has no text`).toBeGreaterThan(0);

  await expectNoErrorBoundary(page, label);

  // Give React a tick to flush late console errors, then assert none appeared.
  await page.waitForTimeout(150);
  expect(errors.since(mark), `${label}: console/page errors`).toEqual([]);
}

async function dismissUnsavedIfPresent(page: Page): Promise<boolean> {
  const dialog = page.getByTestId('unsaved-changes-dialog');
  if (!(await dialog.isVisible().catch(() => false))) return false;
  await dialog.getByRole('button', { name: 'Leave without saving' }).click();
  await dialog.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
  return true;
}

async function clickSidebar(page: Page, label: string) {
  const click = async () => {
    const aside = page.locator('aside');
    if (await aside.isVisible().catch(() => false)) {
      await aside.locator('nav').getByRole('link', { name: label, exact: true }).click();
    } else {
      // Narrow viewport: use the horizontal nav in the header.
      await page.locator('header').getByRole('link', { name: label, exact: true }).first().click();
    }
  };

  // Clear a guard left open by a previous navigation first.
  await dismissUnsavedIfPresent(page);
  await click();

  // The designers start dirty (their in-memory config differs from the saved
  // theme), so leaving one raises the shared unsaved-changes guard. Dismiss it
  // and wait for it to detach; the blocked navigation then proceeds. Re-click
  // the intended link once because a second click may have replaced the pending
  // navigation while the guard was open.
  const dialog = page.getByTestId('unsaved-changes-dialog');
  try {
    await dialog.waitFor({ state: 'visible', timeout: 750 });
  } catch {
    return; // No guard: navigation was not blocked.
  }
  await dismissUnsavedIfPresent(page);
  await click().catch(() => {});
  await dismissUnsavedIfPresent(page);
}

test.describe('blank page navigation', () => {
  test.describe.configure({ timeout: 1_800_000 });

  test('matrix: every console page to every sidebar item (Slow 4G, 4x CPU, no cache)', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 1920, height: 1080 });
    await setup(page);
    const errors = createErrorTracker(page);
    await enableSlowConditions(page, false);

    await page.goto('/overview', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await expect(page.locator('aside')).toBeVisible({ timeout: 30_000 });

    for (const sourceLabel of SOURCE_LABELS) {
      const source = SIDEBAR.find((item) => item.label === sourceLabel)!;
      for (let repeat = 0; repeat < REPEATS; repeat += 1) {
        for (const target of SIDEBAR) {
          if (target.label === source.label) continue;

          // Return to the source with a client-side click so every pair is a
          // real in-app navigation, not a full reload.
          if (!(await page.url()).includes(source.path)) {
            await clickSidebar(page, source.label);
            await expect(page).toHaveURL(new RegExp(`${source.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\?|$)`), { timeout: 15_000 });
          }

          const mark = errors.mark();
          await clickSidebar(page, target.label);
          await expectContentVisible(page, target, errors, mark, `${source.label} -> ${target.label} (repeat ${repeat + 1})`);
        }
      }
    }
  });

  test('matrix with prefers-reduced-motion', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 1920, height: 1080 });
    await setup(page);
    const errors = createErrorTracker(page);
    await enableSlowConditions(page, true);

    await page.goto('/overview', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await expect(page.locator('aside')).toBeVisible({ timeout: 30_000 });

    for (const sourceLabel of SOURCE_LABELS) {
      const source = SIDEBAR.find((item) => item.label === sourceLabel)!;
      for (let repeat = 0; repeat < REPEATS; repeat += 1) {
        for (const target of SIDEBAR) {
          if (target.label === source.label) continue;

          if (!(await page.url()).includes(source.path)) {
            await clickSidebar(page, source.label);
            await expect(page).toHaveURL(new RegExp(`${source.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\?|$)`), { timeout: 15_000 });
          }

          const mark = errors.mark();
          await clickSidebar(page, target.label);
          await expectContentVisible(page, target, errors, mark, `reduced-motion ${source.label} -> ${target.label} (repeat ${repeat + 1})`);
        }
      }
    }
  });

  test('designers open 20 times each from Overview', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 1920, height: 1080 });
    await setup(page);
    const errors = createErrorTracker(page);
    await enableSlowConditions(page, false);

    await page.goto('/overview', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await expect(page.locator('aside')).toBeVisible({ timeout: 30_000 });

    const designers = SIDEBAR.filter((item) => item.path === '/design/scorebug' || item.path === '/design/leaderboard');

    for (let repeat = 0; repeat < DESIGNER_REPEATS; repeat += 1) {
      for (const target of designers) {
        await clickSidebar(page, 'Overview');
        await expect(page).toHaveURL(/\/overview(\?|$)/, { timeout: 15_000 });

        const mark = errors.mark();
        await clickSidebar(page, target.label);
        await expectContentVisible(page, target, errors, mark, `${target.label} open ${repeat + 1}`);
      }
    }
  });
});
