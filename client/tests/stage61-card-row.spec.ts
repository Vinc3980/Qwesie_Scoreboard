import { test, expect, type Page } from '@playwright/test';

const json = (route: any, data: any, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ success: status < 400, data, timestamp: new Date().toISOString() }) });

const match = {
  id: 'm1', status: 'LIVE', competitionId: 'c1', current_set: 1, max_sets: 5, match_no: 'M-1', court: 'Court 1', tournament: 'League', division: 'A', divisionId: 'd1',
  scheduledAt: '2026-01-01T10:00:00.000Z', started_at: '2026-01-01T10:00:00.000Z', ended_at: null,
  teams: {
    A: { id: 'ta', name: 'Home', shortName: 'HOM', primaryColor: '#0ea5e9', textColor: '#fff', logoUrl: null, score: 10, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionsUsed: 0, lineup: [], bench: [], onCourt: [], rotationOrder: [1, 2, 3, 4, 5, 6], serverPosition: 1, stats: {} },
    B: { id: 'tb', name: 'Away', shortName: 'AWY', primaryColor: '#f97316', textColor: '#fff', logoUrl: null, score: 8, sets: 0, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2, substitutionsPerSet: 6, substitutionsUsed: 0, lineup: [], bench: [], onCourt: [], rotationOrder: [1, 2, 3, 4, 5, 6], serverPosition: 1, stats: {} },
  },
  setHistory: [], events: [], flags: {},
  rules: { bestOfSets: 5, setsToWin: 3, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, timeoutsPerSet: 2, substitutionsPerSet: 6 },
  server: 'A', servingPlayerId: null, servingPos: 1, revision: 1, alerts: [],
};

async function mockApi(page: Page) {
  await page.addInitScript(() => { try { localStorage.setItem('qwesie-theme', 'light'); } catch {} });
  await page.route('**/socket.io/**', r => r.abort());
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/me')) return json(route, { user: { id: 'u1', username: 'admin', displayName: 'Admin', role: 'ADMIN', mustChangePassword: false } });
    if (url.includes('/auth/bootstrap-status')) return json(route, { needsBootstrap: false, setupTokenRequired: false });
    if (url.includes('/broadcast/m1/scene')) return json(route, { matchId: 'm1', scene: 'PLAY', template: null, payload: {}, scorebug: { visible: true }, version: 1 });
    if (url.includes('/broadcast/m1/graphic')) return json(route, { activeTemplate: 'SCOREBUG' });
    if (url.includes('/broadcast/m1/preview')) return json(route, { cue: null });
    if (url.includes('/broadcast/m1/sequence')) return json(route, { status: 'idle', index: 0, steps: [], preload: [] });
    if (url.includes('/scorebug-themes')) return json(route, []);
    if (url.includes('/broadcast/templates')) return json(route, []);
    if (url.includes('/broadcast')) return json(route, []);
    if (/\/matches\/m1(\?|$)/.test(url)) return json(route, match);
    if (/\/matches(\?|$)/.test(url)) return json(route, [match]);
    if (url.includes('/teams')) return json(route, []);
    if (url.includes('/players')) return json(route, []);
    return json(route, {});
  });
}

type CardRect = { title: string; x: number; y: number; w: number; h: number; right: number; bottom: number };

async function readRow(page: Page) {
  return page.evaluate(() => {
    const row = document.querySelector('.card-row') as HTMLElement | null;
    if (!row) return null;
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    return {
      row: rect(row),
      cards: Array.from(row.children).map((el) => ({
        title: (el.querySelector('[data-card-title], h3')?.textContent || '').trim(),
        ...rect(el),
      })),
    };
  });
}

const overlapArea = (a: CardRect, b: CardRect) => {
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
  return x * y;
};

const SIZES = [
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
] as const;

test.describe('Stage 61 - Graphics card row', () => {
  for (const { width, height } of SIZES) {
    test(`graphics cards align at ${width}x${height}`, async ({ page }) => {
      await mockApi(page);
      await page.setViewportSize({ width, height });
      await page.goto('/live/m1?tab=graphics', { waitUntil: 'domcontentloaded' });
      await page.getByText('Cue library & graphics').first().waitFor({ state: 'visible', timeout: 20000 });

      const measured = await readRow(page);
      expect(measured, '.card-row should exist on the Graphics tab').not.toBeNull();
      const { row, cards } = measured!;

      expect(cards.map((c) => c.title)).toEqual([
        'Cue library & graphics',
        'Break controls',
        'Rundown / Intro Sequence',
      ]);

      // Existing controls and hotkeys stay in place.
      if (width === 1440) {
        await expect(page.getByRole('button', { name: /Activate \/ Replace/ })).toBeVisible();
        await expect(page.getByRole('button', { name: /Start break/ })).toBeVisible();
        await expect(page.getByRole('button', { name: /^Start$/ })).toBeVisible();
        await expect(page.getByText('Run during set break')).toBeVisible();
        await expect(page.getByRole('button', { name: /TAKE \(Enter\)/ })).toBeVisible();
      }

      // No card may overlap another in any viewport.
      for (let i = 0; i < cards.length; i++) {
        for (let j = i + 1; j < cards.length; j++) {
          expect(overlapArea(cards[i], cards[j]), `cards ${i}/${j} overlap at ${width}px`).toBeLessThanOrEqual(0.5);
        }
      }

      if (width >= 1280) {
        // Three columns: shared top line, equal heights, row fully used.
        const maxTop = Math.max(...cards.map((c) => c.y));
        const minTop = Math.min(...cards.map((c) => c.y));
        expect(maxTop - minTop, 'card tops should align within 2px').toBeLessThanOrEqual(2);

        const maxH = Math.max(...cards.map((c) => c.h));
        const minH = Math.min(...cards.map((c) => c.h));
        expect(maxH - minH, 'card heights should be equal within 2px').toBeLessThanOrEqual(2);

        cards.forEach((c) => {
          expect(c.w, `card "${c.title}" narrower than 300px`).toBeGreaterThan(300);
          expect(c.w, `card "${c.title}" should be a column, not full width`).toBeLessThan(row.w * 0.6);
        });

        const span = Math.max(...cards.map((c) => c.right)) - Math.min(...cards.map((c) => c.x));
        expect(span, 'three cards + gaps should fill the row').toBeGreaterThan(row.w - 4);

        const lastRight = Math.max(...cards.map((c) => c.right));
        expect(row.right - lastRight, 'no unused strip on the right').toBeLessThanOrEqual(row.w * 0.05);
        const firstLeft = Math.min(...cards.map((c) => c.x));
        expect(firstLeft - row.x, 'no unused strip on the left').toBeLessThanOrEqual(row.w * 0.05);
      } else if (width >= 768) {
        // Two columns: first two share the top row, Rundown spans the second row.
        expect(Math.abs(cards[0].y - cards[1].y), 'first two cards share a row').toBeLessThanOrEqual(2);
        expect(Math.abs(cards[0].w - cards[1].w), 'first two cards are equal width').toBeLessThanOrEqual(2);
        expect(cards[2].y, 'Rundown starts below the first row').toBeGreaterThanOrEqual(Math.max(cards[0].bottom, cards[1].bottom) - 2);
        expect(Math.abs(cards[2].w - row.w), 'Rundown spans the full row').toBeLessThanOrEqual(2);
        expect(Math.abs(cards[2].x - row.x), 'Rundown is left-aligned with the row').toBeLessThanOrEqual(2);
        const lastRight = Math.max(cards[0].right, cards[1].right);
        expect(row.right - lastRight, 'no unused strip beside the two columns').toBeLessThanOrEqual(row.w * 0.05);
      } else {
        // One column: every card is full width and stacked in order.
        cards.forEach((c) => {
          expect(Math.abs(c.x - row.x), 'single column is left-aligned').toBeLessThanOrEqual(2);
          expect(Math.abs(c.w - row.w), 'single column fills the row').toBeLessThanOrEqual(2);
        });
        for (let i = 1; i < cards.length; i++) {
          expect(cards[i].y, 'cards stack in DOM order').toBeGreaterThanOrEqual(cards[i - 1].bottom - 2);
        }
      }

      // Capture the card row itself so the screenshots are reviewable.
      await page.evaluate(() => {
        const row = document.querySelector('.card-row');
        row?.scrollIntoView({ block: 'start', inline: 'nearest' });
      });
      await page.waitForTimeout(150);
      await page.screenshot({ path: `test-results/stage61/graphics-${width}x${height}.png` });
    });
  }

  test('collapsed card keeps siblings aligned and remembers state', async ({ page }) => {
    await mockApi(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/live/m1?tab=graphics', { waitUntil: 'domcontentloaded' });
    await page.getByText('Cue library & graphics').first().waitFor({ state: 'visible', timeout: 20000 });

    const before = await readRow(page);
    expect(before).not.toBeNull();

    await page.getByRole('button', { name: /Break controls/i }).click();
    const collapsed = await readRow(page);
    expect(collapsed).not.toBeNull();

    // Widths and relative tops are unchanged; only the collapsed card shrinks.
    // (Playwright scrolls the clicked header into view, so compare tops relative to the row.)
    expect(collapsed!.cards[0].w).toBeCloseTo(before!.cards[0].w, 0);
    expect(collapsed!.cards[2].w).toBeCloseTo(before!.cards[2].w, 0);
    expect(collapsed!.cards[0].y - collapsed!.row.y).toBeCloseTo(before!.cards[0].y - before!.row.y, 0);
    expect(collapsed!.cards[2].y - collapsed!.row.y).toBeCloseTo(before!.cards[2].y - before!.row.y, 0);
    expect(collapsed!.cards[1].h).toBeLessThan(before!.cards[1].h - 40);

    // Reload: the closed state is restored from localStorage.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('Cue library & graphics').first().waitFor({ state: 'visible', timeout: 20000 });
    const expanded = await page.getByRole('button', { name: /Break controls/i }).getAttribute('aria-expanded');
    expect(expanded).toBe('false');

    // Restore for any later run in the same browser profile.
    await page.getByRole('button', { name: /Break controls/i }).click();
  });
});
