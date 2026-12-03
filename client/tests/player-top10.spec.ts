import { test, expect } from '@playwright/test';

const json = (route: any, data: any, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString(), ...(status >= 400 ? { error: { message: data?.message || 'Error' } } : {}) }),
  });

const THEME = {
  id: 'lt-top10', name: 'Top 10 Dark', kind: 'leaderboard', isBuiltIn: false,
  config: {
    colors: { background: '#0b1220', headerBg: '#111827', rowBg: 'rgba(255,255,255,0.04)', rowAltBg: 'rgba(255,255,255,0.08)', leaderHighlight: 'rgba(255,209,102,0.12)', text: '#ffffff', mutedText: '#9fb0c8', accent: '#ff0000', rankBadgeBg: '#1f2937', rankBadgeText: '#ffffff', zoneText: '#d1d5db' },
    zones: [],
    typography: { fontFamily: 'Inter, system-ui, sans-serif', weight: 800, uppercase: false, titleSize: 48, rowSize: 28, headerSize: 16 },
    logos: { show: true, size: 44, shape: 'rounded', placement: 'left' },
    names: { mode: 'full' },
    columns: ['played', 'won', 'lost', 'matchPoints'],
    showRankMovement: true,
    layout: { mode: 'full', rowsPerPage: 10, fitAll: true, rowHeight: 70, backgroundMode: 'solid', backgroundImage: null, showTitle: true, showSubtitle: true, showCompetitionLogo: false, sponsorText: null, title: 'LEADERBOARD', subtitle: null, safeArea: true },
    animation: { enabled: true, staggerMs: 40, durationMs: 450, easing: 'easeOut', pageTransition: 'fade', pageDwellSec: 8 },
  },
};

const FIRST_NAMES = ['Alice', 'Bob', 'Cara', 'Dana', 'Eve', 'Finn', 'Gina', 'Hugo', 'Ivy', 'Jill'];
const LAST_NAMES = ['Ace', 'Block', 'Dig', 'Serve', 'Spike', 'Setter', 'Middle', 'Opposite', 'Libero', 'Tenth'];
const POSITIONS = ['OH', 'MB', 'OPP', 'S', 'L', 'OH', 'MB', 'OPP', 'L', 'OH'];

function rows() {
  return FIRST_NAMES.map((first, i) => ({
    rank: i + 1,
    playerId: `p${i + 1}`,
    name: `${first} ${LAST_NAMES[i]}`,
    photoUrl: null,
    position: POSITIONS[i],
    teamId: `t${i + 1}`,
    teamName: `Team ${i + 1}`,
    teamShortName: `T${i + 1}`,
    teamLogoUrl: null,
    index: Number((25.4 - i * 1.7).toFixed(2)),
    indexPerSet: Number((8.4 - i * 0.4).toFixed(2)),
    matchesPlayed: 5 - Math.floor(i / 3),
    setsPlayed: 15 - i,
    trend: i % 3 === 0 ? 0.8 : i % 3 === 1 ? -0.4 : 0,
    trendDirection: i % 3 === 0 ? 'up' : i % 3 === 1 ? 'down' : 'flat',
  }));
}

const BOARD = {
  category: 'performanceIndex',
  rows: rows(),
  totalPlayers: 14,
  coverage: { attributed: 25, total: 40, pct: 62.5, low: true, threshold: 70 },
  lowCoverage: true,
  config: { preset: 'balanced', weights: { kills: 1, aces: 1.5, blocks: 1.5, digs: 0.3, assists: 0.4, attackErrors: 1, serveErrors: 0.5, receptionErrors: 0.5 }, minMatches: 1, minSets: 1 },
  formula: [
    { key: 'kills', label: 'Kills', weight: 1, sign: 1 },
    { key: 'aces', label: 'Aces', weight: 1.5, sign: 1 },
    { key: 'blocks', label: 'Blocks', weight: 1.5, sign: 1 },
    { key: 'digs', label: 'Digs', weight: 0.3, sign: 1 },
    { key: 'assists', label: 'Assists', weight: 0.4, sign: 1 },
    { key: 'attackErrors', label: 'Attack errors', weight: 1, sign: -1 },
    { key: 'serveErrors', label: 'Serve errors', weight: 0.5, sign: -1 },
    { key: 'receptionErrors', label: 'Reception errors', weight: 0.5, sign: -1 },
  ],
  generatedAt: new Date().toISOString(),
};

const PERFORMANCE_CONFIG = {
  config: BOARD.config,
  presets: {
    balanced: { kills: 1, aces: 1.5, blocks: 1.5, digs: 0.3, assists: 0.4, attackErrors: 1, serveErrors: 0.5, receptionErrors: 0.5 },
    attacker: { kills: 1.4, aces: 1.6, blocks: 1.2, digs: 0.15, assists: 0.2, attackErrors: 1, serveErrors: 0.4, receptionErrors: 0.3 },
    defensive: { kills: 0.8, aces: 1.2, blocks: 1.8, digs: 0.7, assists: 0.5, attackErrors: 0.8, serveErrors: 0.6, receptionErrors: 0.7 },
  },
  formula: BOARD.formula,
};

const MATCH = {
  id: 'm1', status: 'COMPLETED', competitionId: 'c1', competition: { id: 'c1', name: 'League' },
  current_set: 3, max_sets: 5, match_no: 'M-1', court: 'Court 1', tournament: 'League', division: 'A',
  scheduledAt: '2026-01-01T10:00:00.000Z', match_date: '', started_at: '', ended_at: new Date().toISOString(),
  teams: {
    A: {
      id: 'ta', name: 'Home Team', shortName: 'HOM', primaryColor: '#0ea5e9', textColor: '#fff', logoUrl: null,
      score: 25, sets: 3, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionsUsed: 0,
      lineup: [{ id: 'p1', name: 'Alice Ace', jerseyNumber: 1, position: 'OH', isCaptain: false, isLibero: false, thumbUrl: null, photoUrl: null }],
      bench: [], rotationOrder: [1, 2, 3, 4, 5, 6], serverPosition: 1, stats: {},
    },
    B: {
      id: 'tb', name: 'Away Team', shortName: 'AWY', primaryColor: '#f97316', textColor: '#fff', logoUrl: null,
      score: 20, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionsUsed: 0,
      lineup: [{ id: 'p2', name: 'Bob Block', jerseyNumber: 2, position: 'MB', isCaptain: false, isLibero: false }],
      bench: [], rotationOrder: [1, 2, 3, 4, 5, 6], serverPosition: null, stats: {},
    },
  },
  setHistory: [], events: [], flags: { setPoint: null, matchPoint: null, setWon: null, matchWon: null, pendingEnd: false, courtSwitchDue: false, isDecidingSet: false, technicalTimeoutDue: false },
  rules: { bestOfSets: 5, setsToWin: 3, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, timeoutsPerSet: 2, substitutionsPerSet: 6 },
  server: 'A', referee1: '', referee2: '', revision: 10,
};

const auth = async (page: any) => {
  await page.addInitScript(() => { try { localStorage.setItem('qwesie-theme', 'light'); } catch {} });
  await page.route('**/socket.io/**', r => r.abort());
  await page.route('**/api/v1/auth/bootstrap-status', r => json(r, { needsBootstrap: false, setupTokenRequired: false }));
  await page.route('**/api/v1/auth/smtp-status', r => json(r, { enabled: false }));
  await page.route('**/api/v1/auth/me', r => json(r, { user: { id: 'u1', username: 'admin', displayName: 'Admin', role: 'ADMIN', mustChangePassword: false } }));
  await page.route('**/api/v1/system/**', r => json(r, { connectedClients: { total: 0, byType: {} }, lanIpv4: [] }));
};

test.describe('Top 10 performers', () => {
  test('console hub shows the performance board, filters and formula explainer', async ({ page }) => {
    const playerRequests: string[] = [];
    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const url = req.url();
      if (url.includes('/leaderboards/competition/c1/players')) {
        playerRequests.push(url);
        return json(route, BOARD);
      }
      if (url.includes('/leaderboards/competition/c1/performance-config')) return json(route, PERFORMANCE_CONFIG);
      if (url.includes('/competitions/c1/divisions')) return json(route, [{ id: 'd1', name: 'Men' }]);
      if (url.includes('/competitions/c1/standings')) return json(route, { competitionName: 'League', rows: [] });
      if (/\/competitions(\?|$)/.test(url)) return json(route, [{ id: 'c1', name: 'League' }]);
      return json(route, {});
    });
    await auth(page);

    await page.goto('/leaderboards', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Top 10 Performers' }).click();

    await expect(page.getByText('Alice Ace')).toBeVisible();
    await expect(page.getByText('25.40').first()).toBeVisible();
    await expect(page.getByText('▲').first()).toBeVisible();
    await expect(page.getByText(/Low data coverage/i)).toBeVisible();

    // Position filter is sent to the API.
    await page.getByRole('combobox', { name: 'Position' }).selectOption('OH');
    await expect.poll(() => playerRequests.some(u => u.includes('position=OH'))).toBe(true);

    // Explainer is available to operators.
    await page.getByText('How is this calculated?').click();
    await expect(page.getByText(/Kills × 1/)).toBeVisible();

    // Weights editor exposes the balanced preset.
    await expect(page.getByText('Performance index weights')).toBeVisible();
    await expect(page.getByRole('button', { name: /Save weights/i })).toBeVisible();
  });

  test('official Top 10 graphic renders on air with theme, all ten rows and coverage', async ({ page }) => {
    await page.route('**/socket.io/**', r => r.abort());
    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const url = req.url();
      if (url.includes('/public/leaderboards/competition/c1/players')) return json(route, BOARD);
      if (url.includes('/public/leaderboards/themes/resolve')) return json(route, { theme: THEME, config: THEME.config });
      if (url.includes('/broadcast/m1/scene')) {
        return json(route, {
          matchId: 'm1', scene: 'PLAYER_SPOTLIGHT', template: 'PLAYER_TOP10',
          payload: { competitionId: 'c1', limit: 10, title: 'TOP 10 PERFORMERS' },
          scorebug: { visible: false }, version: 3, timerEndsAt: null, startedAt: new Date().toISOString(),
        });
      }
      if (url.includes('/broadcast/m1/graphic')) return json(route, { activeTemplate: 'PLAYER_TOP10' });
      if (url.includes('/broadcast/templates')) return json(route, []);
      if (/\/matches\/m1(\?|$)/.test(url)) return json(route, MATCH);
      if (/\/matches(\?|$)/.test(url)) return json(route, [MATCH]);
      return json(route, {});
    });

    await page.goto('/broadcast/m1/top-10', { waitUntil: 'domcontentloaded' });

    await expect(page.getByText('TOP 10 PERFORMERS')).toBeVisible();
    await expect(page.getByText('Alice Ace')).toBeVisible();
    await expect(page.getByText('Jill Tenth')).toBeVisible();
    await expect(page.getByText(/Data coverage 62.5%/)).toBeVisible();
    await expect(page.getByText(/Index =/)).toBeVisible();

    // Theme accent from the resolved leaderboard theme is applied.
    const accent = await page.getByText('PERFORMANCE INDEX').first().evaluate((el) => getComputedStyle(el).color);
    expect(accent).toBe('rgb(255, 0, 0)');

    // The last row must fit inside the 1080p frame.
    const box = await page.getByText('Jill Tenth').boundingBox();
    expect(box).not.toBeNull();
    expect((box!.y + box!.height)).toBeLessThanOrEqual(1080);
  });

  test('live control takes the Top 10 and Player of the Match on air in one click', async ({ page }) => {
    const graphicPosts: any[] = [];
    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const url = req.url();
      if (req.method() === 'POST' && /\/broadcast\/m1\/graphic$/.test(url)) {
        graphicPosts.push(req.postDataJSON());
        return json(route, { ok: true });
      }
      if (url.includes('/broadcast/m1/scene')) return json(route, { scene: 'PLAY', scorebug: { visible: true }, autoTriggers: {}, version: 1, cue: null });
      if (url.includes('/scorebug-themes')) return json(route, []);
      if (/\/competitions(\?|$)/.test(url)) return json(route, [{ id: 'c1', name: 'League' }]);
      if (url.includes('/broadcast/m1/graphic')) return json(route, { activeTemplate: 'SCOREBUG', breakState: null });
      if (url.includes('/broadcast/templates')) return json(route, []);
      if (url.includes('/broadcast/m1/preview')) return json(route, { previewCue: null });
      if (url.includes('/broadcast/m1')) return json(route, { scene: 'PLAY', scorebug: { visible: true }, version: 1 });
      if (/\/matches\/m1(\?|$)/.test(url)) return json(route, MATCH);
      if (/\/matches(\?|$)/.test(url)) return json(route, [MATCH]);
      return json(route, {});
    });
    await auth(page);

    await page.goto('/live/m1?tab=graphics', { waitUntil: 'domcontentloaded' });

    const top10 = page.getByRole('button', { name: 'Top 10 Performers' });
    await expect(top10).toBeVisible({ timeout: 20000 });
    await top10.click();
    await expect.poll(() => graphicPosts.length).toBeGreaterThan(0);
    expect(graphicPosts[0].template).toBe('PLAYER_TOP10');
    expect(graphicPosts[0].visible).toBe(true);
    expect(graphicPosts[0].payload?.competitionId).toBe('c1');
    expect(graphicPosts[0].payload?.limit).toBe(10);

    const pom = page.getByRole('button', { name: 'Player of the Match' });
    await expect(pom).toBeEnabled();
    await pom.click();
    await expect.poll(() => graphicPosts.length).toBeGreaterThan(1);
    const award = graphicPosts[1];
    expect(award.template).toBe('PLAYER_TOP10');
    expect(award.payload?.mode).toBe('award');
    expect(award.payload?.matchId).toBe('m1');
  });

  test('after match completion with attributed events, player appears in Top 10 and can be taken on air', async ({ page }) => {
    let completed = false;
    const graphicPosts: any[] = [];
    const leaderboardRows = [{
      rank: 1, playerId: 'p99', name: 'Mina Scorer', photoUrl: null, position: 'OH',
      teamId: 'ta', teamName: 'Home Team', teamShortName: 'HOM', teamLogoUrl: null,
      index: 12.5, indexPerSet: 4.17, matchesPlayed: 1, setsPlayed: 3,
      trend: null, trendDirection: null,
    }];
    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const url = req.url();
      if (req.method() === 'POST' && /\/matches\/m1\/(end|complete|status)/.test(url)) {
        completed = true;
        return json(route, { ...MATCH, status: 'COMPLETED' });
      }
      if (req.method() === 'POST' && /\/broadcast\/m1\/graphic$/.test(url)) {
        graphicPosts.push(req.postDataJSON());
        return json(route, { ok: true });
      }
      if (url.includes('/leaderboards/competition/c1/players')) {
        return json(route, completed ? { ...BOARD, rows: leaderboardRows, totalPlayers: 1, lowCoverage: false, coverage: { attributed: 12, total: 12, pct: 100, low: false, threshold: 70 } } : { ...BOARD, rows: [], totalPlayers: 0, lowCoverage: true, coverage: { attributed: 0, total: 0, pct: 0, low: true, threshold: 70 } });
      }
      if (url.includes('/leaderboards/competition/c1/performance-config')) return json(route, PERFORMANCE_CONFIG);
      if (url.includes('/competitions/c1/divisions')) return json(route, [{ id: 'd1', name: 'Men' }]);
      if (url.includes('/competitions/c1/standings')) return json(route, { competitionName: 'League', rows: [] });
      if (url.includes('/broadcast/m1/scene')) return json(route, { scene: 'PLAY', scorebug: { visible: true }, autoTriggers: {}, version: 1, cue: null });
      if (url.includes('/broadcast/m1/graphic')) return json(route, { activeTemplate: 'SCOREBUG', breakState: null });
      if (url.includes('/broadcast/m1/preview')) return json(route, { previewCue: null });
      if (url.includes('/broadcast/templates')) return json(route, []);
      if (url.includes('/scorebug-themes')) return json(route, []);
      if (/\/competitions(\?|$)/.test(url)) return json(route, [{ id: 'c1', name: 'League' }]);
      if (/\/matches\/m1(\?|$)/.test(url)) return json(route, completed ? { ...MATCH, status: 'COMPLETED' } : MATCH);
      if (/\/matches(\?|$)/.test(url)) return json(route, [completed ? { ...MATCH, status: 'COMPLETED' } : MATCH]);
      return json(route, {});
    });
    await auth(page);

    await page.goto('/leaderboards', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Top 10 Performers' }).click();
    await expect(page.getByText('No player data for this filter yet.')).toBeVisible();

    // Simulate a completed match with attributed events making the player eligible.
    completed = true;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Top 10 Performers' }).click();
    await expect(page.getByText('Mina Scorer')).toBeVisible();
    await expect(page.getByText('4.17').first()).toBeVisible();

    await page.goto('/live/m1?tab=graphics', { waitUntil: 'domcontentloaded' });
    const top10 = page.getByRole('button', { name: 'Top 10 Performers' });
    await expect(top10).toBeVisible({ timeout: 20000 });
    await top10.click();
    await expect.poll(() => graphicPosts.length).toBeGreaterThan(0);
    expect(graphicPosts[0].template).toBe('PLAYER_TOP10');
    expect(graphicPosts[0].payload?.competitionId).toBe('c1');
  });
});
