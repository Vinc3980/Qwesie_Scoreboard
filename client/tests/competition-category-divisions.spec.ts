import { test, expect, type Page } from '@playwright/test';

/**
 * Stage 35: competition categories, named divisions and team enrollment.
 *
 * These flows run against mocked API responses (like stage35-layout.spec.ts)
 * so they do not need Postgres. Assertions focus on the payloads the console
 * sends and on the category filters in the list screens.
 */

const json = (route: any, data: any, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString() }),
  });

const admin = { id: 'u1', username: 'admin', displayName: 'Admin One', role: 'ADMIN', mustChangePassword: false };

type Captured = { method: string; path: string; body: any };

type MockState = {
  captured: Captured[];
  competitions: any[];
  teams: any[];
  enrollments: any[];
  createdCompetition: any | null;
  createdTeam: any | null;
  createdEnrollment: any | null;
};

function createState(overrides: Partial<MockState> = {}): MockState {
  return {
    captured: [],
    competitions: [],
    teams: [],
    enrollments: [],
    createdCompetition: null,
    createdTeam: null,
    createdEnrollment: null,
    ...overrides,
  };
}

function competitionById(state: MockState, id: string): any {
  if (state.createdCompetition && state.createdCompetition.id === id) return state.createdCompetition;
  return state.competitions.find((c) => c.id === id) || null;
}

function divisionsFor(state: MockState, id: string): any[] {
  const comp = competitionById(state, id);
  return (comp?.divisions || []).map((d: any, index: number) => ({
    id: d.id || `d-${index + 1}`,
    name: d.name,
    category: d.category ?? comp?.category ?? null,
    ageGroup: d.ageGroup ?? null,
    plannedTeamCount: d.plannedTeamCount ?? 0,
    order: d.order ?? index,
    _count: { entries: 0, matches: 0 },
  }));
}

async function setup(page: Page, state: MockState) {
  await page.route('**/socket.io/**', (route) => route.abort());
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = request.method();

    let body: any = null;
    try { body = request.postDataJSON(); } catch { /* no body */ }
    state.captured.push({ method, path, body });

    if (method === 'GET' && path.endsWith('/auth/me')) return json(route, { user: admin });
    if (method === 'GET' && path.endsWith('/auth/bootstrap-status')) return json(route, { needsBootstrap: false, setupTokenRequired: false });
    if (method === 'GET' && path.endsWith('/auth/smtp-status')) return json(route, { enabled: false });
    if (method === 'GET' && path.endsWith('/system/info')) {
      return json(route, { version: 'test', port: 3000, lanIpv4: [], connectedClients: { total: 0, byType: { scorebug: 0, graphics: 0, console: 0, other: 0 } } });
    }
    if (method === 'GET' && path.includes('/system/brand/global')) return json(route, null);
    if (method === 'GET' && path.includes('/system/courts')) return json(route, { courts: [] });

    // Competitions: nested routes first (they also end with /teams or /divisions).
    const divisionList = path.match(/^\/competitions\/([^/]+)\/divisions$/);
    if (divisionList && method === 'GET') return json(route, divisionsFor(state, divisionList[1]));

    const compTeams = path.match(/^\/competitions\/([^/]+)\/teams$/);
    if (compTeams && method === 'GET') return json(route, state.enrollments);

    if (path === '/competitions' && method === 'GET') return json(route, state.competitions);
    if (path === '/competitions' && method === 'POST') {
      state.createdCompetition = {
        id: 'c-created',
        name: body?.name,
        category: body?.category ?? null,
        ageGroup: body?.ageGroup ?? null,
        divisions: (body?.divisions || []).map((d: any, index: number) => ({ ...d, id: `d-created-${index + 1}` })),
      };
      state.competitions.push(state.createdCompetition);
      return json(route, state.createdCompetition);
    }

    const compDetail = path.match(/^\/competitions\/([^/]+)$/);
    if (compDetail && method === 'GET') return json(route, competitionById(state, compDetail[1]));

    // Teams: enrollment routes before the generic /teams/:id routes.
    const teamEnroll = path.match(/^\/teams\/([^/]+)\/enrollments$/);
    if (teamEnroll && method === 'GET') return json(route, state.enrollments);
    if (teamEnroll && method === 'POST') {
      state.createdEnrollment = body;
      return json(route, { id: 'enr-1', ...body });
    }

    if (path === '/teams' && method === 'GET') return json(route, state.teams);
    if (path === '/teams' && method === 'POST') {
      state.createdTeam = { id: 't-created', ...body };
      state.teams.push(state.createdTeam);
      return json(route, state.createdTeam);
    }

    const teamDetail = path.match(/^\/teams\/([^/]+)$/);
    if (teamDetail && method === 'GET') return json(route, state.teams.find((t) => t.id === teamDetail[1]) || null);

    if (path.includes('/players')) return json(route, []);
    if (path.includes('/venues') || path.includes('/courts')) return json(route, []);
    if (path.includes('/broadcast/templates')) return json(route, []);
    if (path.includes('/leaderboards')) return json(route, []);

    return json(route, method === 'GET' ? [] : {});
  });
}

test.describe('competition categories and divisions', () => {
  test('creates a women`s competition with two divisions', async ({ page }) => {
    const state = createState({
      competitions: [{ id: 'c-existing', name: 'Existing League', category: 'MEN', divisions: [] }],
    });
    await setup(page, state);

    await page.goto('/competitions/new', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Create Competition' })).toBeVisible();

    // Name (first input on the Details section).
    await page.locator('input').first().fill("Women's League");
    await page.getByRole('radio', { name: 'Women' }).check();

    const divisionSection = page.locator('details').filter({ hasText: 'Presets:' });
    await divisionSection.getByRole('button', { name: 'Add division' }).click();

    const divisionInputs = divisionSection.locator('input');
    await expect(divisionInputs.nth(0)).toHaveValue('Division 1');
    await divisionInputs.nth(3).fill('Division 2');

    await page.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => state.createdCompetition).not.toBeNull();

    const body = state.createdCompetition;
    expect(body.category).toBe('WOMEN');
    expect(body.ageGroup).toBeNull();
    expect(body.divisions).toHaveLength(2);
    expect(body.divisions.map((d: any) => d.name)).toEqual(['Division 1', 'Division 2']);
    expect(body.divisions.map((d: any) => d.order)).toEqual([0, 1]);
    // Divisions inherit the competition category unless explicitly overridden.
    expect(body.divisions.every((d: any) => d.category === null || d.category === 'WOMEN')).toBe(true);

    const createCall = state.captured.find((c) => c.method === 'POST' && c.path === '/competitions');
    expect(createCall?.body).toMatchObject({ name: "Women's League", category: 'WOMEN' });
  });

  test('team enrollment supports a category mismatch override with a reason', async ({ page }) => {
    const state = createState({
      competitions: [
        {
          id: 'c-men',
          name: 'Men League',
          category: 'MEN',
          divisions: [{ id: 'd-men', name: 'Division 1', category: 'MEN', order: 0 }],
        },
      ],
      teams: [],
    });
    await setup(page, state);

    await page.goto('/teams/new', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Register Team' })).toBeVisible();

    await page.locator('input').first().fill('Women Team');
    // Scope to <main>: the console header also has a "Current match" select.
    const main = page.getByRole('main');
    // Details section: category select comes before the enrollment selects.
    await main.locator('select').nth(0).selectOption('WOMEN');

    await main.locator('select').nth(1).selectOption('c-men');
    await main.locator('select').nth(2).selectOption('d-men');

    await expect(page.getByText('Category mismatch')).toBeVisible();
    await page.getByRole('checkbox', { name: /Override mismatch/i }).check();
    await page.getByPlaceholder('Reason (required for friendlies)').fill('Cross-category friendly');

    await page.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => state.createdTeam).not.toBeNull();
    await expect.poll(() => state.createdEnrollment).not.toBeNull();

    expect(state.createdTeam.category).toBe('WOMEN');
    expect(state.createdEnrollment).toEqual({
      competitionId: 'c-men',
      divisionId: 'd-men',
      overrideCategory: true,
      overrideReason: 'Cross-category friendly',
    });
  });

  test('lists filter by competition and team category', async ({ page }) => {
    const state = createState({
      competitions: [
        { id: 'c-men', name: 'Men League', category: 'MEN', divisions: [], _count: { matches: 0, divisions: 0 } },
        { id: 'c-women', name: 'Women League', category: 'WOMEN', divisions: [], _count: { matches: 0, divisions: 0 } },
      ],
      teams: [
        { id: 'tm', name: 'Men Team', shortName: 'MT', category: 'MEN', _count: { players: 0 } },
        { id: 'tw', name: 'Women Team', shortName: 'WT', category: 'WOMEN', _count: { players: 0 } },
      ],
    });
    await setup(page, state);

    await page.goto('/competitions', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Men League', { exact: true })).toBeVisible();
    await expect(page.getByText('Women League', { exact: true })).toBeVisible();

    await page.getByLabel('Filter competitions by category').selectOption('WOMEN');
    await expect(page.getByText('Women League', { exact: true })).toBeVisible();
    await expect(page.getByText('Men League', { exact: true })).toHaveCount(0);

    await page.goto('/teams', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Men Team', { exact: true })).toBeVisible();
    await expect(page.getByText('Women Team', { exact: true })).toBeVisible();

    await page.getByLabel('Filter by category').selectOption('MEN');
    await expect(page.getByText('Men Team', { exact: true })).toBeVisible();
    await expect(page.getByText('Women Team', { exact: true })).toHaveCount(0);
  });
});
