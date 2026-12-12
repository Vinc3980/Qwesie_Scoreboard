import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Real, end-to-end Starting Six scenario against a live backend.
 *
 * This spec is opt-in because it creates a match, writes rosters/lineups,
 * drives substitutions/libero/undo/set transitions through the real API and
 * renders the real public output page. Run it with:
 *
 *   $env:STARTING_SIX_LIVE_E2E='1'; npx playwright test starting-six-live-e2e --project=chromium-1920x1080
 *
 * The local backend must be running (the Vite dev server proxies /api and
 * /socket.io) and the database must contain the two demo teams.
 */
const LIVE = process.env.STARTING_SIX_LIVE_E2E === '1';
const SHOT_DIR = path.resolve(process.cwd(), '..', 'docs', 'graphics', 'screenshots');

type Json = any;

async function api(page: Page, method: 'GET' | 'POST' | 'PUT', url: string, data?: Json): Promise<Json> {
  const res = await page.request.fetch(url, {
    method,
    data: data === undefined ? undefined : data,
    headers: data === undefined ? undefined : { 'content-type': 'application/json' },
  });
  const text = await res.text();
  let json: Json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text.slice(0, 400) }; }
  if (!res.ok() || json?.success === false) {
    throw new Error(`${method} ${url} -> ${res.status()} ${JSON.stringify(json?.error || json).slice(0, 600)}`);
  }
  return json.data;
}

function normalizeJersey(value: any): string {
  const n = Number(value);
  return Number.isFinite(n) ? String(n).padStart(2, '0') : String(value || '');
}

async function outputJerseys(page: Page, testId = 'starting-six-graphic'): Promise<string[]> {
  return page.getByTestId(testId).getByTestId('starting-six-player').evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('data-jersey') || ''),
  );
}

async function resolvedSix(page: Page, matchId: string, side: 'home' | 'away', key: 'slots' | 'activeOnCourt' = 'slots'): Promise<string[]> {
  const state = await api(page, 'GET', `/api/v1/broadcast/${matchId}/graphic`);
  const rows = state?.payload?.resolved?.[side]?.[key] || [];
  return rows.map((row: any) => normalizeJersey(row?.jerseyNumber));
}

async function outputBoxes(page: Page) {
  return page.getByTestId('starting-six-player').evaluateAll((nodes) =>
    nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    }),
  );
}

async function openOutput(page: Page, matchId: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/broadcast/${matchId}/graphics`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('starting-six-graphic')).toBeVisible({ timeout: 25_000 });
  await page.addStyleTag({
    content: `*,*::before,*::after{animation-duration:0s !important;animation-delay:0s !important;transition-duration:0s !important;transition-delay:0s !important;caret-color:transparent !important;}`,
  });
  await page.evaluate(async () => {
    // @ts-ignore
    if (document.fonts?.ready) await document.fonts.ready;
  });
}

async function cue(page: Page, matchId: string, template: string, payload: Json = {}) {
  await api(page, 'POST', `/api/v1/broadcast/${matchId}/graphic`, { template, visible: true, payload });
}

function screenshotPath(project: string, name: string) {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  return path.join(SHOT_DIR, `starting-six-live-${project}-${name}.png`);
}

test.describe('Starting Six live scenario', () => {
  test.skip(!LIVE, 'Set STARTING_SIX_LIVE_E2E=1 to run against the live local backend.');

  test('set 1 substitution -> libero -> undo -> set 2 inheritance, both-team and combined output', async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const project = testInfo.project.name;
    const evidence: Json = { project, startedAt: new Date().toISOString(), steps: [] };
    const step = (name: string, data: Json = {}) => evidence.steps.push({ name, at: new Date().toISOString(), ...data });

    const login = await page.request.post('/api/v1/auth/login', {
      data: { username: process.env.E2E_USERNAME || 'admin', password: process.env.E2E_PASSWORD || 'admin123' },
      headers: { 'content-type': 'application/json' },
    });
    expect(login.ok(), 'live admin login').toBeTruthy();

    const teams = await api(page, 'GET', '/api/v1/teams');
    const home = teams.find((t: any) => /ELWAK/i.test(t.name || ''));
    const away = teams.find((t: any) => /NAVY/i.test(t.name || ''));
    expect(home, 'ELWAK WINGS team exists').toBeTruthy();
    expect(away, 'GHANA NAVY team exists').toBeTruthy();
    step('teams', { home: { id: home.id, name: home.name }, away: { id: away.id, name: away.name } });

    // Staff: intentionally include the primary roles both as top-level fields
    // and inside staffJson. The resolver must de-duplicate them.
    await api(page, 'PUT', `/api/v1/teams/${home.id}`, {
      managerName: 'Akosua Boateng',
      assistantManagerName: 'Kwesi Appiah',
      coachName: 'Daniel Owusu',
      assistantCoachName: 'Yaw Frimpong',
      staffJson: [
        { role: 'Team Manager', name: 'Akosua Boateng' },
        { role: 'Assistant Manager', name: 'Kwesi Appiah' },
        { role: 'Head Coach', name: 'Daniel Owusu' },
        { role: 'Assistant Coach', name: 'Yaw Frimpong' },
        { role: 'Statistician', name: 'Efua Mensah' },
      ],
    });
    await api(page, 'PUT', `/api/v1/teams/${away.id}`, {
      managerName: 'Comfort Addo',
      assistantManagerName: 'Isaac Tetteh',
      coachName: 'Samuel Quaye',
      assistantCoachName: 'Grace Amoah',
      staffJson: [
        { role: 'Team Manager', name: 'Comfort Addo' },
        { role: 'Assistant Manager', name: 'Isaac Tetteh' },
        { role: 'Head Coach', name: 'Samuel Quaye' },
        { role: 'Assistant Coach', name: 'Grace Amoah' },
      ],
    });

    const homePlayers = await api(page, 'GET', `/api/v1/teams/${home.id}/players`);
    const awayPlayers = await api(page, 'GET', `/api/v1/teams/${away.id}/players`);
    expect(homePlayers.length).toBeGreaterThanOrEqual(7);
    expect(awayPlayers.length).toBeGreaterThanOrEqual(7);

    const homeStarters = homePlayers.filter((p: any) => !p.isLibero).slice(0, 6);
    const awayStarters = awayPlayers.filter((p: any) => !p.isLibero).slice(0, 6);
    const homeBench = homePlayers.find((p: any) => !p.isLibero && !homeStarters.some((s: any) => s.id === p.id));
    const homeLibero = homePlayers.find((p: any) => p.isLibero);
    expect(homeBench, 'home bench player').toBeTruthy();
    expect(homeLibero, 'home libero').toBeTruthy();

    const stamp = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const match = await api(page, 'POST', '/api/v1/matches', {
      homeTeamId: home.id,
      awayTeamId: away.id,
      match_no: `E2E${stamp}`.slice(0, 20),
      match_date: new Date().toISOString().slice(0, 10),
      bestOfSets: 5,
      setsToWin: 3,
      regularSetPoints: 25,
      finalSetPoints: 15,
      minPointDifference: 2,
      court: `E2E ${stamp}`.slice(0, 40),
      venueType: 'indoor',
      substitutionPairing: 'lenient',
      setTransitionMode: 'MANUAL',
    });
    const matchId = match.id;
    evidence.matchId = matchId;
    evidence.matchNumber = match.match_number || match.matchNumber || null;
    step('match-created', { matchId, court: match.court, status: match.status });

    const roster = (players: any[]) => players.slice(0, 12).map((p: any) => ({
      playerId: p.id,
      jerseyNumber: p.jerseyNumber,
      position: p.position || null,
      isCaptain: !!p.isCaptain,
      isLibero: !!p.isLibero,
    }));
    await api(page, 'PUT', `/api/v1/matches/${matchId}/roster/A`, { players: roster(homePlayers) });
    await api(page, 'PUT', `/api/v1/matches/${matchId}/roster/B`, { players: roster(awayPlayers) });

    const lineup = (players: any[]) => players.map((p: any, i: number) => ({ rotationPos: i + 1, playerId: p.id }));
    await api(page, 'PUT', `/api/v1/matches/${matchId}/lineup/A/1`, { players: lineup(homeStarters), liberoId: homeLibero.id });
    await api(page, 'PUT', `/api/v1/matches/${matchId}/lineup/B/1`, { players: lineup(awayStarters), liberoId: awayPlayers.find((p: any) => p.isLibero)?.id ?? null });
    step('rosters-and-set-1-lineups', {
      homeStarters: homeStarters.map((p: any) => normalizeJersey(p.jerseyNumber)),
      awayStarters: awayStarters.map((p: any) => normalizeJersey(p.jerseyNumber)),
      homeBench: normalizeJersey(homeBench.jerseyNumber),
      homeLibero: normalizeJersey(homeLibero.jerseyNumber),
    });

    await api(page, 'POST', `/api/v1/matches/${matchId}/start-set`, { setNumber: 1 });
    await cue(page, matchId, 'STARTING_SIX', { team: 'A', bgMode: 'solid', bgColor: '#0b1220', title: 'Starting Six' });
    step('set-1-started-and-cued', { slots: await resolvedSix(page, matchId, 'home') });

    await openOutput(page, matchId);
    const root = page.getByTestId('starting-six-graphic');
    await expect(root.getByTestId('starting-six-player')).toHaveCount(6);
    await expect.poll(() => outputJerseys(page)).toEqual(['01', '02', '03', '04', '05', '06']);
    await expect(root.getByText('ELWAK WINGS', { exact: false })).toBeVisible();
    await expect(root.getByText('Set 1', { exact: true })).toBeVisible();
    await expect(root.getByTestId('starting-six-staff').filter({ hasText: 'Akosua Boateng' })).toBeVisible();
    await expect(root.getByTestId('starting-six-staff').filter({ hasText: 'Kwesi Appiah' })).toBeVisible();
    await expect(root.getByTestId('starting-six-staff').filter({ hasText: 'Efua Mensah' })).toBeVisible();
    // The duplicated primary role entries must be rendered exactly once.
    await expect(root.getByTestId('starting-six-staff').filter({ hasText: 'Team Manager' })).toHaveCount(1);
    await expect(root.getByTestId('starting-six-libero').filter({ hasText: normalizeJersey(homeLibero.jerseyNumber) })).toBeVisible();
    await page.screenshot({ path: screenshotPath(project, '01-set-1'), animations: 'disabled' });
    step('set-1-rendered', { jerseys: await outputJerseys(page), screenshot: '01-set-1' });

    // Substitution: out the P6 starter, in the first bench player.
    await api(page, 'POST', `/api/v1/matches/${matchId}/substitution`, {
      team: 'A',
      playerOutId: homeStarters[5].id,
      playerInId: homeBench.id,
    });
    const afterSub = ['01', '02', '03', '04', '05', normalizeJersey(homeBench.jerseyNumber)];
    await expect.poll(() => resolvedSix(page, matchId, 'home')).toEqual(afterSub);
    await expect.poll(() => outputJerseys(page)).toEqual(afterSub);
    await expect(root.getByTestId('starting-six-player').filter({ hasText: 'Nana Adjei' })).toHaveCount(0);
    await page.screenshot({ path: screenshotPath(project, '02-substitution'), animations: 'disabled' });
    step('substitution', { out: '06', in: normalizeJersey(homeBench.jerseyNumber), jerseys: afterSub, screenshot: '02-substitution' });

    // Libero replacement for the P1 back-row starter. The libero must stay out
    // of the six rotational cards but appear as the active P1 player.
    await api(page, 'POST', `/api/v1/matches/${matchId}/libero-replacement`, {
      team: 'A',
      playerOutId: homeStarters[0].id,
      playerInId: homeLibero.id,
    });
    await expect.poll(() => resolvedSix(page, matchId, 'home', 'activeOnCourt')).toEqual([normalizeJersey(homeLibero.jerseyNumber), '02', '03', '04', '05', normalizeJersey(homeBench.jerseyNumber)]);
    await expect.poll(() => outputJerseys(page)).toEqual(afterSub);
    await expect(root.getByTestId('starting-six-libero').filter({ hasText: 'LIBERO' }).first()).toBeVisible();
    await page.screenshot({ path: screenshotPath(project, '03-libero'), animations: 'disabled' });
    step('libero-replacement', { libero: normalizeJersey(homeLibero.jerseyNumber), six: afterSub, screenshot: '03-libero' });

    // Undo the libero replacement: it must leave the court again, while the
    // inherited substitution remains in the six.
    await api(page, 'POST', `/api/v1/matches/${matchId}/undo`, {});
    await expect.poll(() => resolvedSix(page, matchId, 'home', 'activeOnCourt')).toEqual(afterSub);
    await expect.poll(() => outputJerseys(page)).toEqual(afterSub);
    step('undo-libero', { activeOnCourt: afterSub });

    // End set 1 with the substitution still active. Set 2 must inherit it and
    // set 1's saved lineup must remain untouched.
    await api(page, 'POST', `/api/v1/matches/${matchId}/sets/current/points`, { homePoints: 25, awayPoints: 0, reason: 'E2E set end' });
    await api(page, 'POST', `/api/v1/matches/${matchId}/end-set`, { force: true, reason: 'E2E set end' });
    const afterSet = await api(page, 'GET', `/api/v1/matches/${matchId}`);
    expect(afterSet.current_set).toBe(2);
    const sets = (afterSet.teams?.A?.setLineups || []).map((row: any) => ({
      setNumber: row.setNumber,
      jerseys: (row.slots || []).sort((a: any, b: any) => a.rotationPos - b.rotationPos).map((s: any) => normalizeJersey(s.jerseyNumber)),
    }));
    expect(sets.find((s: any) => s.setNumber === 1)?.jerseys).toEqual(['01', '02', '03', '04', '05', '06']);
    expect(sets.find((s: any) => s.setNumber === 2)?.jerseys).toEqual(afterSub);
    step('set-2-inheritance', { currentSet: afterSet.current_set, sets });

    await api(page, 'POST', `/api/v1/matches/${matchId}/start-set`, { setNumber: 2 });
    await cue(page, matchId, 'STARTING_SIX', { team: 'A', bgMode: 'solid', bgColor: '#0b1220', title: 'Starting Six' });
    await openOutput(page, matchId);
    await expect.poll(() => outputJerseys(page)).toEqual(afterSub);
    await expect(page.getByTestId('starting-six-graphic').getByText('Set 2', { exact: true })).toBeVisible();
    await page.screenshot({ path: screenshotPath(project, '04-set-2-inherited'), animations: 'disabled' });
    step('set-2-rendered', { jerseys: await outputJerseys(page), screenshot: '04-set-2-inherited' });

    // Away-only output for the other team.
    await cue(page, matchId, 'STARTING_SIX', { team: 'B', bgMode: 'solid', bgColor: '#0b1220', title: 'Starting Six' });
    await openOutput(page, matchId);
    const awayJerseys = awayStarters.map((p: any) => normalizeJersey(p.jerseyNumber));
    await expect.poll(() => outputJerseys(page)).toEqual(awayJerseys);
    await expect(page.getByTestId('starting-six-graphic').getByText('GHANA NAVY', { exact: false })).toBeVisible();
    await page.screenshot({ path: screenshotPath(project, '05-away-team'), animations: 'disabled' });
    step('away-rendered', { jerseys: awayJerseys, screenshot: '05-away-team' });

    // Combined two-team frame.
    await cue(page, matchId, 'STARTING_SIX_BOTH', { bgMode: 'solid', bgColor: '#0b1220', title: 'Starting Six — Both Teams' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/broadcast/${matchId}/graphics`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('starting-six-both-graphic')).toBeVisible({ timeout: 25_000 });
    const bothRoot = page.getByTestId('starting-six-both-graphic');
    await expect(bothRoot.getByTestId('starting-six-player')).toHaveCount(12);
    const panels = bothRoot.getByTestId('starting-six-team');
    await expect(panels).toHaveCount(2);
    await expect(panels.nth(0)).toContainText('ELWAK WINGS');
    await expect(panels.nth(1)).toContainText('GHANA NAVY');
    const viewport = page.viewportSize() || { width: 1920, height: 1080 };
    const boxes = await outputBoxes(page);
    for (const b of boxes) {
      expect(b.left).toBeGreaterThanOrEqual(-1);
      expect(b.top).toBeGreaterThanOrEqual(-1);
      expect(b.right).toBeLessThanOrEqual(viewport.width + 1);
      expect(b.bottom).toBeLessThanOrEqual(viewport.height + 1);
    }
    const panelBoxes = await panels.evaluateAll((nodes) => nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return { left: r.left, right: r.right };
    }));
    expect(panelBoxes[0].right).toBeLessThanOrEqual(panelBoxes[1].left + 2);
    await page.screenshot({ path: screenshotPath(project, '06-combined'), animations: 'disabled' });
    step('combined-rendered', { players: boxes.length, panels: panelBoxes, screenshot: '06-combined' });

    // Reconnect recovery: a fresh page load must recover the on-air graphic.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('starting-six-both-graphic')).toBeVisible({ timeout: 25_000 });
    step('reconnect-recovered', { visible: true });

    // Preview / take round trip.
    await api(page, 'POST', `/api/v1/broadcast/${matchId}/preview`, {
      template: 'STARTING_SIX',
      payload: { team: 'B', bgMode: 'solid', bgColor: '#0b1220', title: 'Starting Six' },
    });
    await api(page, 'POST', `/api/v1/broadcast/${matchId}/take`, {});
    const taken = await api(page, 'GET', `/api/v1/broadcast/${matchId}/graphic`);
    expect(taken.activeTemplate).toBe('STARTING_SIX');
    expect(taken.payload?.resolved?.mode).toBe('away');
    await openOutput(page, matchId);
    await expect.poll(() => outputJerseys(page)).toEqual(awayJerseys);
    await page.screenshot({ path: screenshotPath(project, '07-preview-take'), animations: 'disabled' });
    step('preview-take', { template: taken.activeTemplate, mode: taken.payload?.resolved?.mode, screenshot: '07-preview-take' });

    // Saved presets must change real output (transparent background, colour
    // and title) without a designer preview. Run once, on the 1920 project.
    if (project === 'chromium-1920x1080') {
      const previous = await api(page, 'GET', '/api/v1/broadcast/template-presets');
      const preset = {
        id: 'e2e-transparent',
        template: 'STARTING_SIX',
        label: 'E2E transparent',
        customization: {
          background: { mode: 'transparent' },
          colors: { heading: '#ff2d55' },
          text: { title: 'E2E PRESET TITLE' },
        },
      };
      try {
        await api(page, 'PUT', '/api/v1/broadcast/template-presets', {
          version: 2,
          presets: [...(previous?.presets || []).filter((p: any) => p.id !== preset.id), preset],
          active: { ...(previous?.active || {}), STARTING_SIX: preset.id },
        });
        await cue(page, matchId, 'STARTING_SIX', { team: 'A' });
        await openOutput(page, matchId);
        await expect(page.getByText('E2E PRESET TITLE', { exact: true })).toBeVisible({ timeout: 20_000 });
        const bg = await page.getByTestId('starting-six-graphic').evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(bg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
        const heading = await page.getByText('E2E PRESET TITLE', { exact: true }).evaluate((el) => getComputedStyle(el).color);
        expect(heading).toBe('rgb(255, 45, 85)');
        await page.screenshot({ path: screenshotPath(project, '08-preset-transparent'), animations: 'disabled' });
        step('preset-affects-output', { background: bg, heading, screenshot: '08-preset-transparent' });
      } finally {
        await api(page, 'PUT', '/api/v1/broadcast/template-presets', previous || { version: 2, presets: [], active: {} });
        await cue(page, matchId, 'STARTING_SIX', { team: 'A', bgMode: 'solid', bgColor: '#0b1220', title: 'Starting Six' });
      }

      // The designer itself must load real templates and render its preview.
      await page.goto('/template-designer', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Template Designer' })).toBeVisible({ timeout: 20_000 });
      const previewFrame = page.frameLocator('iframe[title="Template preview"]');
      await expect(previewFrame.getByTestId('starting-six-graphic')).toBeVisible({ timeout: 25_000 });
      await page.screenshot({ path: screenshotPath(project, '09-designer'), animations: 'disabled' });
      step('designer-preview', { visible: true, screenshot: '09-designer' });
    }

    evidence.finishedAt = new Date().toISOString();
    evidence.ok = true;
    const evidenceFile = screenshotPath(project, 'evidence').replace(/\.png$/, '.json');
    fs.writeFileSync(evidenceFile, JSON.stringify(evidence, null, 2));
    await testInfo.attach('starting-six-live-evidence.json', { body: JSON.stringify(evidence, null, 2), contentType: 'application/json' });
  });
});
