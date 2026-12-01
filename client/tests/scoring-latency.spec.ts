import { expect, Page, test } from '@playwright/test';

/**
 * Acceptance test for rapid scoring under a slow, jittery connection.
 *
 * Requires a running backend with a LIVE match. Provide BASE_MATCH_ID (same as
 * the other full-flow specs) to enable it; skipped otherwise.
 *
 * It proves:
 *  - 10 rapid +1 taps display 7 -> 17 and never drop back while responses land.
 *  - 10 rapid -1 taps display 17 -> 7 without bouncing up.
 *  - interleaved +1 for both teams keeps both counters exact.
 *  - two consoles watching the same match stay in sync.
 */

const matchId = process.env.BASE_MATCH_ID;

async function readScore(page: Page, side: 'A' | 'B'): Promise<number> {
  const txt = await page.locator(`span.font-bold.text-team${side}`).first().textContent();
  return Number((txt || '0').trim()) || 0;
}

function scoreStrip(page: Page) {
  return page.locator('div.min-w-max').first();
}
function plusButton(page: Page, side: 'A' | 'B') {
  return scoreStrip(page).getByRole('button', { name: '+1' }).nth(side === 'A' ? 0 : 1);
}
function minusButton(page: Page, side: 'A' | 'B') {
  return scoreStrip(page).getByRole('button', { name: '-1' }).nth(side === 'A' ? 0 : 1);
}

async function waitForScore(page: Page, side: 'A' | 'B', target: number, timeout = 20000) {
  await expect
    .poll(async () => readScore(page, side), { timeout, intervals: [25, 50, 100, 200] })
    .toBe(target);
}

/**
 * Taps `count` times at roughly 10 taps/second. The cadence is deliberately
 * above the 80ms same-tap de-dupe window: every tap is a distinct intent and
 * none of them may be dropped.
 */
async function rapidTap(page: Page, side: 'A' | 'B', count: number, delta: 1 | -1) {
  const btn = delta === 1 ? plusButton(page, side) : minusButton(page, side);
  for (let i = 0; i < count; i++) {
    await btn.dispatchEvent('click');
    await page.waitForTimeout(98);
  }
}

/**
 * Samples the score for `ms` and fails if it ever moves backwards.
 * When `hold` is given, also asserts the value equals it.
 */
async function assertNoRegression(page: Page, side: 'A' | 'B', dir: 1 | -1, ms = 3000, hold?: number) {
  const start = Date.now();
  let previous = await readScore(page, side);
  while (Date.now() - start < ms) {
    await page.waitForTimeout(50);
    const current = await readScore(page, side);
    if (dir === 1) expect(current, `score ${side} dropped from ${previous} to ${current}`).toBeGreaterThanOrEqual(previous);
    else expect(current, `score ${side} rose from ${previous} to ${current}`).toBeLessThanOrEqual(previous);
    if (hold != null) expect(current).toBe(hold);
    previous = current;
  }
}

async function setScoreTo(page: Page, side: 'A' | 'B', target: number) {
  for (let guard = 0; guard < 40; guard++) {
    const cur = await readScore(page, side);
    if (cur === target) return;
    const btn = cur < target ? plusButton(page, side) : minusButton(page, side);
    await btn.click();
    await page.waitForTimeout(250);
  }
  await waitForScore(page, side, target);
}

test.describe('rapid scoring under injected latency', () => {
  test.skip(!matchId, 'Set BASE_MATCH_ID to run scoring latency acceptance');

  test('ten fast taps never drop back (+1, -1, interleaved, two consoles)', async ({ browser, baseURL }) => {
    test.setTimeout(300_000);

    const contextA = await browser.newContext();
    const pageA = await contextA.newPage();

    // Inject 200-800ms jitter on scoring responses.
    await contextA.route(/\/api\/v1\/matches\/[^/]+\/point$/, async (route) => {
      const delay = 200 + Math.floor(Math.random() * 600);
      try {
        const response = await route.fetch();
        await new Promise((r) => setTimeout(r, delay));
        await route.fulfill({ response });
      } catch {
        await route.continue();
      }
    });

    await pageA.goto(`${baseURL}/live/${matchId}`, { waitUntil: 'domcontentloaded' });
    await expect(scoreStrip(pageA)).toBeVisible({ timeout: 30000 });

    // Normalise the starting score, then burst +1.
    await setScoreTo(pageA, 'A', 7);
    await rapidTap(pageA, 'A', 10, 1);

    // Optimistic UI must hit 17 immediately...
    await waitForScore(pageA, 'A', 17, 5000);
    // ...and must stay 17 while the delayed responses arrive one by one.
    await assertNoRegression(pageA, 'A', 1, 4000, 17);
    await expect(pageA.getByText(/syncing/i)).toHaveCount(0, { timeout: 30000 });

    // Burst -1 back to 7.
    await rapidTap(pageA, 'A', 10, -1);
    await waitForScore(pageA, 'A', 7, 5000);
    await assertNoRegression(pageA, 'A', -1, 4000, 7);

    // Interleaved +1 on both teams.
    const beforeA = await readScore(pageA, 'A');
    const beforeB = await readScore(pageA, 'B');
    for (let i = 0; i < 5; i++) {
      await plusButton(pageA, 'A').dispatchEvent('click');
      await plusButton(pageA, 'B').dispatchEvent('click');
    }
    await waitForScore(pageA, 'A', beforeA + 5, 15000);
    await waitForScore(pageA, 'B', beforeB + 5, 15000);
    await assertNoRegression(pageA, 'A', 1, 2000, beforeA + 5);

    // Second console (no latency injection) must converge to the same values.
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    await pageB.goto(`${baseURL}/live/${matchId}`, { waitUntil: 'domcontentloaded' });
    await expect(scoreStrip(pageB)).toBeVisible({ timeout: 30000 });

    const expectA = await readScore(pageA, 'A');
    await plusButton(pageA, 'A').dispatchEvent('click');
    await waitForScore(pageA, 'A', expectA + 1, 15000);
    await waitForScore(pageB, 'A', expectA + 1, 20000);

    await contextB.close();
    await contextA.close();
  });
});
