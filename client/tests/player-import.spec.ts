import { test, expect } from '@playwright/test';
import path from 'path';
import fs from 'fs';

const json = (route: any, data: any, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString(), ...(status >= 400 ? { error: { message: data?.message || 'Error', ...(data?.details ? { details: data.details } : {}) } } : {}) }) });

test('imports roster CSV, flags invalid rows, and saves valid players', async ({ page }) => {
  const teams = [{ id: 't1', name: 'Home Team', shortName: 'HOM' }];
  let players: any[] = [];
  await page.route('**/socket.io/**', r => r.abort());
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = req.url();
    if (/\/teams(\?|$)/.test(url)) return json(route, teams);
    if (/\/players\/import$/.test(url) && req.method() === 'POST') {
      const body = req.postDataJSON() as any;
      const dryRun = !!body.dryRun;
      const rows = [
        { rowNumber: 2, raw: {}, teamId: 't1', team: 'Home Team', data: { firstName: 'Jane', lastName: 'Doe', jerseyNumber: 7, position: 'OH', isCaptain: false, isLibero: false, heightCm: 180, dateOfBirth: '2005-06-15' }, errors: [], warnings: [], valid: true },
        { rowNumber: 3, raw: {}, teamId: 't1', team: 'Home Team', data: null, errors: [{ field: 'jerseyNumber', message: 'Jersey number must be 1-99' }], warnings: [], valid: false },
      ];
      if (!dryRun) players = [{ id: 'p1', teamId: 't1', firstName: 'Jane', lastName: 'Doe', jerseyNumber: 7, position: 'OH', dateOfBirth: '2005-06-15', team: teams[0] }];
      return json(route, { rows, summary: { total: 2, valid: 1, invalid: 1, created: dryRun ? 0 : 1, updated: 0, deleted: 0, dryRun, mode: 'merge' }, headers: ['teamCode','firstName','lastName','jerseyNumber','position','dateOfBirth'] });
    }
    if (/\/players(\?|$)/.test(url) && req.method() === 'GET') return json(route, players);
    return json(route, {});
  });

  const csvPath = path.join(process.cwd(), 'tests', 'fixtures', 'sample-roster.csv');
  fs.mkdirSync(path.dirname(csvPath), { recursive: true });
  fs.writeFileSync(csvPath, 'teamCode,firstName,lastName,jerseyNumber,position,dateOfBirth\nHOM,Jane,Doe,7,OH,2005-06-15\nHOM,Bad,Row,0,XX,2099-01-01\n', 'utf8');

  // Auth/session mocks must be registered after the catch-all so they win.
  await page.route('**/api/v1/auth/bootstrap-status', r => json(r, { needsBootstrap: false, setupTokenRequired: false }));
  await page.route('**/api/v1/auth/smtp-status', r => json(r, { enabled: false }));
  await page.route('**/api/v1/auth/me', r => json(r, { user: { id: 'u1', username: 'admin', displayName: 'Admin', role: 'ADMIN', mustChangePassword: false } }));
  await page.route('**/api/v1/system/**', r => json(r, { connectedClients: { total: 0, byType: {} }, lanIpv4: [] }));

  await page.goto('/players', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles(csvPath);
  await expect(page.getByText('Jersey number must be 1-99')).toBeVisible();
  await expect(page.getByText('1 included row(s) are invalid')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Import \d+ row/i })).toBeDisabled();
});
