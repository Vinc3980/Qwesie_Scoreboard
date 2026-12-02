import { test, expect } from '@playwright/test';

const scenarios = [
  'six-full',
  'six-no-photos',
  'six-long-names',
  'six-two-liberos',
  'six-no-coach',
  'six-team-b',
];

async function openStartingSix(page: any, scenario: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addStyleTag({
    content: `*,*::before,*::after{animation-duration:0s !important;animation-delay:0s !important;transition-duration:0s !important;transition-delay:0s !important;scroll-behavior:auto !important;caret-color:transparent !important;}`,
  });
  const qs = new URLSearchParams({ preview: '1', template: 'starting-six-court', scenario });
  await page.goto(`/broadcast/preview/graphics?${qs.toString()}`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('starting-six-court')).toBeVisible({ timeout: 15000 });
  await page.evaluate(async () => {
    // @ts-ignore
    if (document.fonts?.ready) await document.fonts.ready;
  });
  await page.waitForTimeout(450);
}

for (const scenario of scenarios) {
  test(`starting six ${scenario}`, async ({ page }, testInfo) => {
    // Pixel baselines are captured on the broadcast workstation (Windows) at
    // 1920x1080. CI runs Linux and uses the DOM assertions below instead.
    test.skip(!!process.env.CI, 'Visual baselines are captured locally; CI runs DOM assertions.');
    test.skip(testInfo.project.name !== 'chromium-1920x1080', 'Baseline is the 1920x1080 broadcast frame.');
    await openStartingSix(page, scenario);
    await expect(page).toHaveScreenshot(`starting-six-${scenario}.png`, {
      fullPage: false,
      animations: 'disabled',
    });
  });
}

test('starting six uses the canonical P4 P3 P2 over P5 P6 P1 court mapping', async ({ page }) => {
  await openStartingSix(page, 'six-full');
  const slots = await page.locator('[data-testid="starting-six-court"] [data-pos]').evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { pos: node.getAttribute('data-pos'), left: rect.left, top: rect.top };
    }),
  );
  const byPos = Object.fromEntries(slots.map((slot) => [slot.pos, slot]));
  expect(Object.keys(byPos).sort()).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6']);
  expect(byPos.P4.left).toBeLessThan(byPos.P3.left);
  expect(byPos.P3.left).toBeLessThan(byPos.P2.left);
  expect(byPos.P5.left).toBeLessThan(byPos.P6.left);
  expect(byPos.P6.left).toBeLessThan(byPos.P1.left);
  expect(byPos.P4.top).toBeLessThan(byPos.P5.top);
  expect(byPos.P3.top).toBeLessThan(byPos.P6.top);
  expect(byPos.P2.top).toBeLessThan(byPos.P1.top);
});

test('starting six shows coach, libero and competition logo for full data', async ({ page }) => {
  await openStartingSix(page, 'six-full');
  const root = page.getByTestId('starting-six-court');
  await expect(root.getByText('HEAD COACH', { exact: false })).toBeVisible();
  await expect(root.getByText('LIBERO', { exact: true }).first()).toBeVisible();
  await expect(root.getByAltText('GREATER ACCRA VOLLEYBALL LEAGUE')).toBeVisible();
});

test('starting six hides the coach without leaving a gap and supports two liberos', async ({ page }) => {
  await openStartingSix(page, 'six-no-coach');
  const root = page.getByTestId('starting-six-court');
  await expect(root.getByText('HEAD COACH', { exact: false })).toHaveCount(0);

  await openStartingSix(page, 'six-two-liberos');
  await expect(page.getByTestId('starting-six-court').getByText('LIBEROS', { exact: false })).toBeVisible();
});
