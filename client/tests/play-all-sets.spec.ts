import { test, expect } from '@playwright/test';

/**
 * Play-all-sets format (Play all 3 sets).
 * Requires a running backend+DB and a match configured with ruleset PLAY_ALL_3.
 * Set BASE_PLAYALL_MATCH_ID to a match id ready for live scoring.
 */
test.describe('Play all 3 sets format', () => {
  const matchId = process.env.BASE_PLAYALL_MATCH_ID;
  test.skip(!matchId, 'Set BASE_PLAYALL_MATCH_ID to run play-all-sets flow');

  test('2-0 lead still offers Set 3, flow bar shows Set 3 then Final', async ({ browser, baseURL }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${baseURL}/live/${matchId}`, { waitUntil: 'domcontentloaded' });

    // Win set 1 for team A
    const plusA = page.getByRole('button', { name: '+1' }).first();
    await expect(plusA).toBeVisible({ timeout: 20000 });
    for (let i = 0; i < 30; i++) {
      const endSet = page.getByRole('button', { name: /End Set 1/i }).first();
      if (await endSet.isVisible().catch(() => false)) break;
      if (await plusA.isEnabled().catch(() => false)) await plusA.click({ delay: 350 }).catch(() => {});
      await page.waitForTimeout(120);
    }
    await page.getByRole('button', { name: /End Set 1/i }).first().click();
    // Start set 2
    const startSet2 = page.getByRole('button', { name: /Start Set 2/i }).first();
    if (await startSet2.isVisible().catch(() => false)) await startSet2.click();

    // Win set 2 for team A
    for (let i = 0; i < 30; i++) {
      const endSet = page.getByRole('button', { name: /End Set 2/i }).first();
      if (await endSet.isVisible().catch(() => false)) break;
      if (await plusA.isEnabled().catch(() => false)) await plusA.click({ delay: 350 }).catch(() => {});
      await page.waitForTimeout(120);
    }
    await page.getByRole('button', { name: /End Set 2/i }).first().click();

    // Key acceptance: 2-0 should NOT be Final; Set 3 must be offered
    await expect(page.getByRole('button', { name: /Start Set 3/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('body')).toContainText(/Set 3/);
    await expect(page.locator('body')).not.toContainText(/Final\s*$/);

    // Flow bar shows Set 3
    await expect(page.getByText(/Set 3/).first()).toBeVisible();

    // Play Set 3 and finish
    await page.getByRole('button', { name: /Start Set 3/i }).first().click();
    for (let i = 0; i < 30; i++) {
      const endSet = page.getByRole('button', { name: /End Set 3/i }).first();
      if (await endSet.isVisible().catch(() => false)) break;
      if (await plusA.isEnabled().catch(() => false)) await plusA.click({ delay: 350 }).catch(() => {});
      await page.waitForTimeout(120);
    }
    await page.getByRole('button', { name: /End Set 3/i }).first().click();

    // After set 3, match becomes Final
    await expect(page.getByText(/Final/).first()).toBeVisible({ timeout: 15000 });

    await context.close();
  });
});
