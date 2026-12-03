import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const json = (route: any, data: any, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString() }) });

const baseMatch = {
  id: 'm1', status: 'LIVE', current_set: 1, max_sets: 5, match_no: 'M-1', court: 'Court 1', tournament: 'League', division: 'A',
  scheduledAt: '2026-01-01T10:00:00.000Z', started_at: '2026-01-01T10:00:00.000Z', ended_at: null,
  teams: { A: { id:'ta', name:'Home', shortName:'HOM', primaryColor:'#0ea5e9', textColor:'#fff', logoUrl:null, score:10, sets:0, timeouts:2, timeoutsUsed:0, timeoutsPerSet:2, substitutionsPerSet:6, substitutionsUsed:0, lineup:[], bench:[], onCourt:[], rotationOrder:[1,2,3,4,5,6], serverPosition:1, stats:{} }, B: { id:'tb', name:'Away', shortName:'AWY', primaryColor:'#f97316', textColor:'#fff', logoUrl:null, score:8, sets:0, timeouts:2, timeoutsUsed:0, timeoutsPerSet:2, substitutionsPerSet:6, substitutionsUsed:0, lineup:[], bench:[], onCourt:[], rotationOrder:[1,2,3,4,5,6], serverPosition:1, stats:{} } },
  setHistory: [], events: [], flags: {}, rules: { bestOfSets:5, setsToWin:3, regularSetPoints:25, finalSetPoints:15, minPointDifference:2, timeoutsPerSet:2, substitutionsPerSet:6 }, server: 'A', servingPlayerId: null, servingPos: 1, revision:1, alerts: [],
};

async function setup(page: any) {
  await page.route('**/socket.io/**', (r: any) => r.abort());
  await page.route('**/api/v1/**', async (route: any) => {
    const url = route.request().url();
    if (url.includes('/broadcast/m1/scene')) return json(route, { matchId:'m1', scene:'PLAY', template:null, payload:{}, scorebug:{ visible:true }, version:1, timerEndsAt:null, startedAt:null });
    if (url.includes('/broadcast/m1/graphic')) return json(route, { activeTemplate:'SCOREBUG' });
    if (url.includes('/broadcast/templates')) return json(route, []);
    if (/\/matches\/m1(\\?|$)/.test(url)) return json(route, baseMatch);
    if (/\/matches(\\?|$)/.test(url)) return json(route, [baseMatch]);
    if (url.includes('/teams')) return json(route, [{ id:'t1', name:'Team One', shortName:'T1', primaryColor:'#0ea5e9', textColor:'#fff', _count:{ players: 5 } }]);
    if (url.includes('/players')) return json(route, []);
    if (url.includes('/competitions')) return json(route, [{ id:'c1', name:'Comp 1', season:'2026', _count:{ matches: 0 }, pointsRule:{ preset:'fivb' } }]);
    if (url.includes('/venues') || url.includes('/courts')) return json(route, []);
    return json(route, {});
  });
}

async function snap(page: any, name: string) {
  const dir = path.join(process.cwd(), 'test-results', 'stage35');
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name), fullPage: true });
}

test('graphics tab: monitors above controls, no side-column form layout', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await setup(page);
  await page.goto('/live/m1?tab=graphics', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Monitors')).toBeVisible();
  await expect(page.getByText('Cue strip')).toBeVisible();
  const monitors = page.getByText('Monitors').first();
  const cueStrip = page.getByText('Cue strip').first();
  const mBox = await monitors.boundingBox();
  const cBox = await cueStrip.boundingBox();
  expect(mBox!.y).toBeLessThan(cBox!.y);
  await expect(page.locator('body')).not.toHaveCSS('overflow-x', 'scroll');
  await snap(page, 'graphics-1366x768.png');
  await page.setViewportSize({ width: 1920, height: 1080 });
  await snap(page, 'graphics-1920x1080.png');
});

test('players: list full width and register/edit modal, not side column', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await setup(page);
  await page.goto('/players', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Player Registry')).toBeVisible();
  await page.getByRole('button', { name: /Add Player/i }).click();
  await expect(page.getByText('Register Player')).toBeVisible();
  await expect(page.locator('.xl\\:grid-cols-3')).toHaveCount(0);
  await snap(page, 'players-1366x768.png');
});

test('teams/competitions: full-width lists and dedicated edit pages', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await setup(page);
  await page.goto('/teams', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Team Directory')).toBeVisible();
  await expect(page.locator('.xl\\:grid-cols-3')).toHaveCount(0);
  await snap(page, 'teams-1366x768.png');
  await page.goto('/teams/new', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Register Team')).toBeVisible();
  await snap(page, 'team-edit-1366x768.png');

  await page.goto('/competitions', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Competition & Tournament List')).toBeVisible();
  await expect(page.locator('.xl\\:grid-cols-3')).toHaveCount(0);
  await snap(page, 'competitions-1366x768.png');
  await page.goto('/competitions/new', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Create Competition')).toBeVisible();
  await snap(page, 'competition-edit-1366x768.png');
});
