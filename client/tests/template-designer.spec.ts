import { test, expect } from '@playwright/test';

const json = (route: any, data: any, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString() }) });

const templates = [
  { id: 'STARTING_SIX', name: 'Starting Six (photo)', description: 'Home or away team, six photo cards, libero and staff.' },
  { id: 'STARTING_SIX_BOTH', name: 'Starting Six — Both Teams', description: 'Both teams balanced on one frame.' },
  { id: 'MATCH_STATISTICS', name: 'Match Statistics', description: 'Team statistics comparison.' },
];

test.describe('Template Designer', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
    await page.route('**/api/v1/auth/bootstrap-status', (r) => json(r, { needsBootstrap: false, setupTokenRequired: false }));
    await page.route('**/api/v1/auth/smtp-status', (r) => json(r, { enabled: false }));
    await page.route('**/api/v1/auth/me', (r) => json(r, { user: { id: 'u1', username: 'admin', displayName: 'Admin', role: 'ADMIN', mustChangePassword: false } }));
    await page.route('**/api/v1/system/**', (r) => json(r, { connectedClients: { total: 0, byType: {} }, lanIpv4: [] }));
    await page.route('**/api/v1/broadcast/templates', (r) => json(r, templates));
    await page.route('**/api/v1/matches', (r) => json(r, []));
    await page.route('**/socket.io/**', (r) => r.abort());
  });

  test('edits the live preview, saves a preset and reloads it from the server', async ({ page }) => {
    test.setTimeout(60000);
    let saved: any = { version: 2, presets: [], active: {} };
    let putBody: any = null;
    await page.route('**/api/v1/broadcast/template-presets', async (route) => {
      if (route.request().method() === 'PUT') {
        putBody = route.request().postDataJSON();
        saved = { ...putBody, updatedAt: new Date().toISOString() };
        return json(route, saved);
      }
      return json(route, saved);
    });

    await page.goto('/design/templates', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Template Designer' })).toBeVisible({ timeout: 15000 });

    const frame = page.frameLocator('iframe[title="Template preview"]');
    await expect(frame.getByTestId('starting-six-graphic')).toBeVisible({ timeout: 20000 });

    // Live preview via same-origin postMessage, no iframe reload.
    await page.locator('summary').filter({ hasText: 'Text overrides' }).click();
    await page.getByPlaceholder('Starting Six').fill('Championship Six');
    await expect(frame.getByText('Championship Six')).toBeVisible({ timeout: 10000 });
    await expect(frame.getByTestId('starting-six-graphic')).toBeVisible();

    // Transparent background reaches the real renderer, not just the controls.
    await page.getByLabel('Background treatment').selectOption('transparent');
    await expect.poll(async () => frame.getByTestId('starting-six-graphic').evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe('rgba(0, 0, 0, 0)');

    // Save + apply. The server document must contain the structured preset.
    await page.getByPlaceholder('e.g. Home team — Championship night').fill('Championship look');
    await page.getByRole('button', { name: 'Save preset', exact: true }).click();
    await expect(page.getByText('Preset applied to output', { exact: false }).first()).toBeVisible({ timeout: 10000 });
    expect(putBody).toBeTruthy();
    expect(putBody.presets).toHaveLength(1);
    expect(putBody.presets[0]).toMatchObject({ template: 'STARTING_SIX', label: 'Championship look' });
    expect(putBody.presets[0].customization.text.title).toBe('Championship Six');
    expect(putBody.presets[0].customization.background.mode).toBe('transparent');
    expect(putBody.active.STARTING_SIX).toBe(putBody.presets[0].id);

    // Reload: the server copy is authoritative and is applied automatically.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Template Designer' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByLabel('Preset')).toContainText('Championship look');
    await expect(page.getByPlaceholder('Starting Six')).toHaveValue('Championship Six');
    await expect(page.getByText('Preset applied to output').first()).toBeVisible();
  });

  test('hides colour and layout controls for templates that do not read them', async ({ page }) => {
    let saved: any = { version: 2, presets: [], active: {} };
    await page.route('**/api/v1/broadcast/template-presets', async (route) => {
      if (route.request().method() === 'PUT') {
        saved = { ...route.request().postDataJSON(), updatedAt: new Date().toISOString() };
        return json(route, saved);
      }
      return json(route, saved);
    });

    await page.goto('/design/templates', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Template Designer' })).toBeVisible({ timeout: 15000 });
    const section = (name: string) => page.locator('summary').filter({ hasText: name });
    await expect(section('Colours')).toBeVisible();
    await expect(section('Layout & sections')).toBeVisible();

    await page.getByLabel('Template').selectOption('MATCH_STATISTICS');
    await expect(section('Colours')).toHaveCount(0);
    await expect(section('Layout & sections')).toHaveCount(0);
    await expect(section('Background')).toBeVisible();
    await expect(section('Typography')).toBeVisible();
  });

  test('deletes a preset and clears the applied look', async ({ page }) => {
    let saved: any = {
      version: 2,
      presets: [{
        id: 'old-look', template: 'STARTING_SIX', label: 'Old look',
        customization: {
          background: { mode: 'solid', color: '#06080d', imageUrl: '', imageFit: 'cover', imagePosition: 'center', showImage: true, overlayColor: '#000000', overlayOpacity: 0.48 },
          typography: { fontFamily: '"Barlow Condensed", Inter, sans-serif', headingFontFamily: '', playerNameFontFamily: '', headingSize: null, bodySize: null, playerNameSize: null, fontWeight: 0, headingWeight: 0, align: 'left', letterSpacing: null, headingLetterSpacing: null, lineHeight: null },
          layout: { cardStyle: 'glass', cardBackground: '', cardBorderColor: '', cardBorderWidth: 0, cardRadius: 0, panelBackground: '', padding: null, gap: 0, columns: 6, align: 'left', showHeading: true, showTeamNames: true, showLibero: true, showStaff: true },
          images: { showLogos: true, showPhotos: true, shape: 'rounded', fit: 'cover', position: '', frameColor: '', frameWidth: 0, radius: 0 },
          colors: { primary: '', secondary: '', accent: '', background: '', text: '', heading: '', muted: '', card: '', panel: '', border: '', separator: '', libero: '', teamA: '', teamB: '' },
          text: { title: '', subtitle: '', note: '', footer: '' },
        },
        payload: {},
        updatedAt: new Date().toISOString(),
      }],
      active: { STARTING_SIX: 'old-look' },
    };
    await page.route('**/api/v1/broadcast/template-presets', async (route) => {
      if (route.request().method() === 'PUT') {
        saved = { ...route.request().postDataJSON(), updatedAt: new Date().toISOString() };
        return json(route, saved);
      }
      return json(route, saved);
    });

    await page.goto('/design/templates', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Template Designer' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Preset applied to output').first()).toBeVisible();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('Preset deleted', { exact: false }).first()).toBeVisible({ timeout: 10000 });
    expect(saved.presets).toHaveLength(0);
    expect(saved.active.STARTING_SIX).toBeNull();
  });
});
