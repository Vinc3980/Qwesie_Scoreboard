import { test, expect } from '@playwright/test';

/**
 * Manual set results UI, driven against a mocked API so it is deterministic and
 * does not need a running backend/DB. Covers the operator-facing flows:
 *  - sets-won override + revert to computed
 *  - current set points editing
 *  - completed set result correction (exact points)
 *  - audit log
 */

const matchId = 'm1';

test.describe('Manual set results', () => {
  test('override/revert sets won, edit current points, correct a set, and read the audit log', async ({ page }) => {
    test.setTimeout(90_000);

    const captured: Record<string, any> = {};

    let revision = 1;
    const match: any = {
      id: matchId,
      status: 'LIVE',
      winner: null,
      current_set: 3,
      max_sets: 5,
      server: 'A',
      tournament: 'Test Cup',
      competitionName: 'Test Cup',
      division: 'Open',
      court: '1',
      match_no: '1',
      match_date: '2026-12-05',
      referee1: '',
      referee2: '',
      started_at: new Date().toISOString(),
      ended_at: null,
      server_time: new Date().toISOString(),
      setsWonOverride: null,
      setsWonComputed: { home: 1, away: 1 },
      teams: {
        A: {
          name: 'ALPHA VOLLEYBALL CLUB', shortName: 'ALP', logoUrl: null,
          primaryColor: '#0ea5e9', secondaryColor: '#0369a1', textColor: '#fff',
          score: 10, sets: 1, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2,
          lineup: [
            { id: 'a1', jerseyNumber: 1, name: 'Alpha One', position: 'OH' },
            { id: 'a2', jerseyNumber: 2, name: 'Alpha Two', position: 'MB' },
            { id: 'a3', jerseyNumber: 3, name: 'Alpha Three', position: 'OPP' },
            { id: 'a4', jerseyNumber: 4, name: 'Alpha Four', position: 'S' },
            { id: 'a5', jerseyNumber: 5, name: 'Alpha Five', position: 'OH' },
            { id: 'a6', jerseyNumber: 6, name: 'Alpha Six', position: 'L', isLibero: true },
          ],
          bench: [], rotationOrder: [1, 2, 3, 4, 5, 6], serverPosition: 1,
          stats: { kill: 0, error: 0, ace: 0, block: 0, dig: 0, assist: 0, side_out: 0 },
        },
        B: {
          name: 'BETA VOLLEYBALL CLUB', shortName: 'BET', logoUrl: null,
          primaryColor: '#1d4ed8', secondaryColor: '#0f172a', textColor: '#fff',
          score: 8, sets: 1, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2,
          lineup: [
            { id: 'b1', jerseyNumber: 1, name: 'Beta One', position: 'OH' },
            { id: 'b2', jerseyNumber: 2, name: 'Beta Two', position: 'MB' },
            { id: 'b3', jerseyNumber: 3, name: 'Beta Three', position: 'OPP' },
            { id: 'b4', jerseyNumber: 4, name: 'Beta Four', position: 'S' },
            { id: 'b5', jerseyNumber: 5, name: 'Beta Five', position: 'OH' },
            { id: 'b6', jerseyNumber: 6, name: 'Beta Six', position: 'L', isLibero: true },
          ],
          bench: [], rotationOrder: [1, 2, 3, 4, 5, 6], serverPosition: null,
          stats: { kill: 0, error: 0, ace: 0, block: 0, dig: 0, assist: 0, side_out: 0 },
        },
      },
      set_scores: { A: [25, 22, 10, 0, 0], B: [20, 25, 8, 0, 0] },
      setHistory: [
        { number: 1, scoreA: 25, scoreB: 20, winner: 'A' },
        { number: 2, scoreA: 22, scoreB: 25, winner: 'B' },
        { number: 3, scoreA: 10, scoreB: 8, winner: null },
        { number: 4, scoreA: 0, scoreB: 0, winner: null },
        { number: 5, scoreA: 0, scoreB: 0, winner: null },
      ],
      events: [],
      flags: { setPoint: null, matchPoint: null, setWon: null, matchWon: null, courtSwitchDue: false, isDecidingSet: false, technicalTimeoutDue: false },
      revision,
      lastEvent: null,
      rules: { bestOfSets: 5, setsToWin: 3, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, rallyScoring: true, timeoutsPerSet: 2, substitutionsPerSet: 6 },
      rotationLocked: false,
      alerts: [],
    };

    const bump = () => { revision += 1; match.revision = revision; return match; };

    const json = (route: any, data: any, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(status >= 400
          ? { success: false, error: { message: data?.message || 'Error' }, timestamp: new Date().toISOString() }
          : { success: true, data, timestamp: new Date().toISOString() }),
      });

    await page.route('**/api/v1/auth/bootstrap-status', route => json(route, { needsBootstrap: false, setupTokenRequired: false }));
    await page.route('**/api/v1/auth/smtp-status', route => json(route, { enabled: false }));
    await page.route('**/api/v1/auth/me', route => json(route, { user: { id: 'u1', username: 'admin', displayName: 'Admin', role: 'ADMIN', mustChangePassword: false } }));

    await page.route(`**/api/v1/matches/${matchId}`, route => {
      if (route.request().method() === 'GET') return json(route, match);
      return route.fallback();
    });
    await page.route(`**/api/v1/matches/${matchId}/report`, route => json(route, { matchId, sets: match.setHistory }));

    // --- Sets-won override ---
    await page.route(`**/api/v1/matches/${matchId}/sets-won/override`, route => {
      captured.setsWonOverride = route.request().postDataJSON();
      match.setsWonOverride = { ...captured.setsWonOverride, at: new Date().toISOString() };
      match.teams.A.sets = captured.setsWonOverride.home;
      match.teams.B.sets = captured.setsWonOverride.away;
      return json(route, bump());
    });
    await page.route(`**/api/v1/matches/${matchId}/sets-won/revert`, route => {
      captured.setsWonRevert = route.request().postDataJSON();
      match.setsWonOverride = null;
      match.teams.A.sets = match.setsWonComputed.home;
      match.teams.B.sets = match.setsWonComputed.away;
      return json(route, bump());
    });

    // --- Current set points ---
    await page.route(`**/api/v1/matches/${matchId}/sets/current/points`, route => {
      captured.currentPoints = route.request().postDataJSON();
      match.teams.A.score = captured.currentPoints.homePoints;
      match.teams.B.score = captured.currentPoints.awayPoints;
      const h = match.setHistory.find((s: any) => s.number === match.current_set);
      if (h) { h.scoreA = captured.currentPoints.homePoints; h.scoreB = captured.currentPoints.awayPoints; }
      return json(route, bump());
    });

    // --- Completed set correction ---
    await page.route(`**/api/v1/matches/${matchId}/sets/1/correct`, route => {
      captured.correct = route.request().postDataJSON();
      const h = match.setHistory.find((s: any) => s.number === 1);
      if (h) { h.scoreA = captured.correct.homePoints; h.scoreB = captured.correct.awayPoints; h.winner = captured.correct.homePoints > captured.correct.awayPoints ? 'A' : 'B'; }
      return json(route, bump());
    });
    await page.route(`**/api/v1/matches/${matchId}/sets/1/reopen`, route => json(route, bump()));
    await page.route(`**/api/v1/matches/${matchId}/sets/revert-all`, route => json(route, bump()));

    // --- Audit ---
    await page.route(`**/api/v1/matches/${matchId}/audit`, route => json(route, [
      {
        id: 'audit1', action: 'CORRECTION', entityType: 'MatchSet', entityId: 's1', eventId: 'ev1',
        before: { homePoints: 25, awayPoints: 20 }, after: { homePoints: 25, awayPoints: 23 },
        metadata: { reason: 'scorekeeping correction' }, createdAt: new Date().toISOString(),
        actor: { id: 'u1', name: 'Admin', username: 'admin', role: 'ADMIN' },
      },
    ]));

    // --- Broadcast / system scaffolding ---
    await page.route('**/api/v1/broadcast/templates', route => json(route, []));
    await page.route(`**/api/v1/broadcast/${matchId}/scene`, route => json(route, {
      matchId, scene: 'PLAY', template: null, payload: {}, startedAt: null,
      scorebug: { visible: true, variant: 'classic', position: 'top-left', scale: 1, showSetHistory: false, showPreMatch: true, showLogos: true, showTournament: true, tournamentLabel: null },
      lock: false, timerEndsAt: null, autoTriggers: {}, version: 1, revision: 1,
    }));
    await page.route(`**/api/v1/broadcast/${matchId}/preview`, route => json(route, { matchId, cue: null, version: 0, updatedAt: null }));
    await page.route(`**/api/v1/broadcast/${matchId}/graphic`, route => json(route, { activeTemplate: null, visible: false, breakState: { active: false } }));
    await page.route(`**/api/v1/broadcast/${matchId}/sequence`, route => json(route, { steps: [], status: 'idle', runDuringBreak: false, preload: [] }));
    await page.route('**/api/v1/system/info', route => json(route, { connectedClients: { total: 0, byType: { scorebug: 0, graphics: 0, console: 0, other: 0 } }, lanIpv4: [], port: 5000, isDevUi: true }));
    await page.route('**/api/v1/system/courts/**', route => json(route, { court: '1', courtKey: '1', matchId, status: 'LIVE', match }));
    await page.route('**/api/v1/scorebug-themes**', route => json(route, []));
    await page.route('**/socket.io/**', route => route.abort());

    await page.goto(`/live/${matchId}?tab=score`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toContainText(/SET 3/i, { timeout: 20000 });
    await expect(page.locator('body')).toContainText(/SETS 1-1/i);

    // --- Override sets won ---
    await page.locator('[title="Edit sets won"]').first().click();
    const setsDialog = page.getByRole('dialog', { name: 'Edit sets won' });
    await expect(setsDialog).toBeVisible();
    await setsDialog.getByRole('button', { name: '+', exact: true }).first().click();
    await setsDialog.getByPlaceholder(/forfeited set/i).fill('forfeit recorded incorrectly');
    await setsDialog.getByRole('button', { name: 'Save override' }).click();
    await expect(setsDialog).toBeHidden();
    expect(captured.setsWonOverride).toMatchObject({ home: 2, away: 1, reason: 'forfeit recorded incorrectly' });
    await expect(page.locator('body')).toContainText(/SETS 2-1/i);
    await expect(page.getByText('OVR').first()).toBeVisible();

    // --- Revert to computed ---
    await page.locator('[title="Edit sets won"]').first().click();
    await expect(setsDialog).toBeVisible();
    await setsDialog.getByRole('button', { name: 'Revert to computed' }).click();
    await expect(setsDialog).toBeHidden();
    expect(captured.setsWonRevert).toBeTruthy();
    await expect(page.locator('body')).toContainText(/SETS 1-1/i);
    await expect(page.getByText('OVR')).toHaveCount(0);

    // --- Edit current set points ---
    await page.locator('[title="Edit current set points"]').first().click();
    const pointsDialog = page.getByRole('dialog', { name: /Edit current set points/i });
    await expect(pointsDialog).toBeVisible();
    const pointInputs = pointsDialog.locator('input[type="number"]');
    await pointInputs.nth(0).fill('15');
    await pointInputs.nth(1).fill('10');
    await pointsDialog.getByPlaceholder(/scoreboard was behind/i).fill('scoreboard was behind');
    await pointsDialog.getByRole('button', { name: 'Save points' }).click();
    await expect(pointsDialog).toBeHidden();
    expect(captured.currentPoints).toMatchObject({ homePoints: 15, awayPoints: 10, reason: 'scoreboard was behind' });

    // --- Correct a completed set ---
    await page.locator('span.cursor-pointer').filter({ hasText: /^Set 1/ }).first().click();
    const setMenu = page.getByRole('dialog', { name: 'Set 1' });
    await expect(setMenu).toBeVisible();
    await setMenu.getByRole('button', { name: 'Edit exact points' }).click();
    const correctDialog = page.getByRole('dialog', { name: /Edit Set 1 result/i });
    await expect(correctDialog).toBeVisible();
    const correctInputs = correctDialog.locator('input[type="number"]');
    await correctInputs.nth(0).fill('25');
    await correctInputs.nth(1).fill('23');
    await correctDialog.getByPlaceholder(/scorekeeping correction/i).fill('scorekeeping correction');
    await correctDialog.getByRole('button', { name: 'Save correction' }).click();
    await expect(correctDialog).toBeHidden();
    expect(captured.correct).toMatchObject({ homePoints: 25, awayPoints: 23, reason: 'scorekeeping correction' });

    // --- Audit log ---
    await page.locator('span.cursor-pointer').filter({ hasText: /^Set 1/ }).first().click();
    await expect(setMenu).toBeVisible();
    await setMenu.getByRole('button', { name: 'Audit log' }).click();
    const auditDialog = page.getByRole('dialog', { name: 'Match audit log' });
    await expect(auditDialog).toBeVisible();
    await expect(auditDialog).toContainText('CORRECTION');
    await expect(auditDialog).toContainText('scorekeeping correction');
    await expect(auditDialog).toContainText('Admin');
  });
});
