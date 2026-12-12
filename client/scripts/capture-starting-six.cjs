const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const outDir = path.join(root, 'docs', 'graphics', 'screenshots');
fs.mkdirSync(outDir, { recursive: true });
const base = 'http://127.0.0.1:4173';

async function settle(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addStyleTag({ content: `*,*::before,*::after{animation-duration:0s !important;animation-delay:0s !important;transition-duration:0s !important;transition-delay:0s !important;caret-color:transparent !important;}` }).catch(() => {});
  await page.evaluate(async () => { if (document.fonts && document.fonts.ready) await document.fonts.ready; });
  await page.waitForTimeout(500);
}

(async () => {
  const browser = await chromium.launch();
  const shots = [
    ['starting-six-home-set3', '/broadcast/preview/graphics?preview=1&template=STARTING_SIX&scenario=six-full'],
    ['starting-six-away-set4', '/broadcast/preview/graphics?preview=1&template=STARTING_SIX&scenario=six-team-b&payload=' + encodeURIComponent(JSON.stringify({ team: 'B', mode: 'away', setNumber: 4 }))],
    ['starting-six-both-teams', '/broadcast/preview/graphics?preview=1&template=STARTING_SIX_BOTH&scenario=six-both'],
    ['starting-six-two-liberos', '/broadcast/preview/graphics?preview=1&template=STARTING_SIX&scenario=six-two-liberos'],
  ];
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  for (const [name, url] of shots) {
    await page.goto(base + url, { waitUntil: 'networkidle' });
    const testId = name.includes('both') ? 'starting-six-both-graphic' : 'starting-six-graphic';
    await page.getByTestId(testId).waitFor({ state: 'visible', timeout: 20000 });
    await settle(page);
    await page.screenshot({ path: path.join(outDir, name + '.png') });
  }
  await page.close();

  const designer = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  await designer.route('**/api/v1/auth/bootstrap-status', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { needsBootstrap: false, setupTokenRequired: false } }) }));
  await designer.route('**/api/v1/auth/smtp-status', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { enabled: false } }) }));
  await designer.route('**/api/v1/auth/me', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { user: { id: 'u1', username: 'admin', displayName: 'Admin', role: 'ADMIN', mustChangePassword: false } } }) }));
  await designer.route('**/api/v1/system/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { connectedClients: { total: 0, byType: {} }, lanIpv4: [] } }) }));
  await designer.route('**/api/v1/broadcast/templates', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [
    { id: 'STARTING_SIX', name: 'Starting Six (photo)', description: 'Home or away team, six photo cards, libero and staff.' },
    { id: 'STARTING_SIX_BOTH', name: 'Starting Six — Both Teams', description: 'Both teams balanced on one frame.' },
    { id: 'MATCH_STATISTICS', name: 'Match Statistics', description: 'Team statistics comparison.' },
  ] }) }));
  await designer.route('**/api/v1/matches', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) }));
  await designer.route('**/api/v1/broadcast/template-presets', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { version: 2, presets: [], active: {} } }) }));
  await designer.route('**/socket.io/**', (r) => r.abort());
  await designer.goto(base + '/design/templates', { waitUntil: 'domcontentloaded' });
  await designer.getByTestId('starting-six-graphic').first().waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
  await designer.waitForTimeout(2500);
  await designer.screenshot({ path: path.join(outDir, 'template-designer.png'), fullPage: false });

  await browser.close();
  console.log('Wrote', shots.length + 1, 'screenshots to', outDir);
})();
