import { test, expect } from '@playwright/test';

/**
 * The professional photo Starting Six is the primary cue. The old court
 * presentation still exists as a legacy cue, so these tests target the new
 * renderer explicitly (STARTING_SIX / STARTING_SIX_BOTH).
 */
const scenarios = [
  'six-full',
  'six-no-photos',
  'six-long-names',
  'six-two-liberos',
  'six-no-coach',
  'six-team-b',
];

async function openStartingSix(page: any, scenario: string, template = 'STARTING_SIX', extra: Record<string, any> = {}) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addStyleTag({
    content: `*,*::before,*::after{animation-duration:0s !important;animation-delay:0s !important;transition-duration:0s !important;transition-delay:0s !important;scroll-behavior:auto !important;caret-color:transparent !important;}`,
  });
  const qs = new URLSearchParams({ preview: '1', template, scenario, ...extra });
  await page.goto(`/broadcast/preview/graphics?${qs.toString()}`, { waitUntil: 'networkidle' });
  const testId = template === 'STARTING_SIX_BOTH' ? 'starting-six-both-graphic' : 'starting-six-graphic';
  await expect(page.getByTestId(testId)).toBeVisible({ timeout: 15000 });
  await page.evaluate(async () => {
    // @ts-ignore
    if (document.fonts?.ready) await document.fonts.ready;
  });
  await page.waitForTimeout(450);
}

// Screenshot baselines are refreshed explicitly on the broadcast workstation.
test.describe('Starting Six visual baselines', () => {
  for (const scenario of scenarios) {
    test(`starting six ${scenario}`, async ({ page }, testInfo) => {
      test.skip(process.env.STARTING_SIX_VISUALS !== '1', 'Set STARTING_SIX_VISUALS=1 to compare/refresh baselines.');
      test.skip(testInfo.project.name !== 'chromium-1920x1080', 'Baseline is the 1920x1080 broadcast frame.');
      await openStartingSix(page, scenario);
      await expect(page).toHaveScreenshot(`starting-six-${scenario}.png`, {
        fullPage: false,
        animations: 'disabled',
      });
    });
  }
});

test('renders six photo cards with jersey, full name and position', async ({ page }) => {
  await openStartingSix(page, 'six-full');
  const root = page.getByTestId('starting-six-graphic');
  const cards = root.getByTestId('starting-six-player');
  await expect(cards).toHaveCount(6);
  await expect(cards.filter({ hasText: 'Kwesi Mensah' })).toBeVisible();
  await expect(cards.filter({ hasText: 'Kwesi Mensah' })).toContainText('OH');
  await expect(cards.filter({ hasText: 'Kwesi Mensah' })).toContainText('04');
  await expect(root.getByText('ELWAK WINGS', { exact: false })).toBeVisible();
  await expect(root.getByText('Set 3', { exact: true })).toBeVisible();
});

test('shows the libero separately from the rotational six', async ({ page }) => {
  await openStartingSix(page, 'six-full');
  const root = page.getByTestId('starting-six-graphic');
  await expect(root.getByTestId('starting-six-libero')).toHaveCount(2);
  await expect(root.getByTestId('starting-six-libero').first()).toContainText('Akosua Boateng');
  // The libero must not occupy one of the six rotational cards.
  await expect(root.getByTestId('starting-six-player').filter({ hasText: 'Akosua Boateng' })).toHaveCount(0);
});

test('shows manager, assistant manager and coaching staff', async ({ page }) => {
  await openStartingSix(page, 'six-full');
  const root = page.getByTestId('starting-six-graphic');
  await expect(root.getByTestId('starting-six-staff').filter({ hasText: 'Nana Adjei' })).toBeVisible();
  await expect(root.getByTestId('starting-six-staff').filter({ hasText: 'Yaa Frimpong' })).toBeVisible();
  await expect(root.getByTestId('starting-six-staff').filter({ hasText: 'Kwame Osei' })).toBeVisible();
  await expect(root.getByTestId('starting-six-staff').filter({ hasText: 'Abena Nyarko' })).toBeVisible();
});

test('set 1 keeps its historical six; later sets inherit the bench substitution', async ({ page }) => {
  const payload = JSON.stringify({ setNumber: 1, team: 'A', mode: 'home' });
  await openStartingSix(page, 'six-full', 'STARTING_SIX', { payload });
  const setOne = page.getByTestId('starting-six-graphic');
  await expect(setOne.getByTestId('starting-six-player').filter({ hasText: 'Nana Owusu' })).toBeVisible();
  await expect(setOne.getByTestId('starting-six-player').filter({ hasText: 'Daniel Ofori' })).toHaveCount(0);

  await openStartingSix(page, 'six-full', 'STARTING_SIX', { payload: JSON.stringify({ setNumber: 3, team: 'A', mode: 'home' }) });
  const setThree = page.getByTestId('starting-six-graphic');
  await expect(setThree.getByTestId('starting-six-player').filter({ hasText: 'Daniel Ofori' })).toBeVisible();
  await expect(setThree.getByTestId('starting-six-player').filter({ hasText: 'Nana Owusu' })).toHaveCount(0);
});

test('away-only mode renders the away team', async ({ page }) => {
  await openStartingSix(page, 'six-team-b', 'STARTING_SIX', { payload: JSON.stringify({ team: 'B', mode: 'away', setNumber: 4 }) });
  const root = page.getByTestId('starting-six-graphic');
  await expect(root.getByText('GHANA NAVY', { exact: false })).toBeVisible();
  await expect(root.getByText('Set 4', { exact: true })).toBeVisible();
  await expect(root.getByTestId('starting-six-player').filter({ hasText: 'Joseph Tetteh' })).toBeVisible();
});

test('combined mode renders both teams with six players each and no duplicate team panels', async ({ page }) => {
  await openStartingSix(page, 'six-both', 'STARTING_SIX_BOTH');
  const root = page.getByTestId('starting-six-both-graphic');
  await expect(root.getByTestId('starting-six-player')).toHaveCount(12);
  const teams = root.getByTestId('starting-six-team');
  await expect(teams).toHaveCount(2);
  await expect(teams.nth(0)).toContainText('ELWAK WINGS');
  await expect(teams.nth(1)).toContainText('GHANA NAVY');
  await expect(root.getByText('Set 3', { exact: true })).toBeVisible();
});

test('long names truncate without overlapping the next card', async ({ page }) => {
  await openStartingSix(page, 'six-long-names');
  const cards = page.getByTestId('starting-six-graphic').getByTestId('starting-six-player');
  await expect(cards.filter({ hasText: 'Kwesi Adjei-Mensah' })).toBeVisible();
  const boxes = await cards.evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect()).map((r) => ({ left: r.left, right: r.right, width: r.width })));
  for (let i = 1; i < boxes.length; i += 1) {
    expect(boxes[i].left).toBeGreaterThanOrEqual(boxes[i - 1].right - 0.5);
  }
});

test('hides the head coach role when it is not set, without leaving an empty panel', async ({ page }) => {
  await openStartingSix(page, 'six-no-coach');
  const root = page.getByTestId('starting-six-graphic');
  await expect(root.getByTestId('starting-six-staff').filter({ hasText: 'Head Coach' })).toHaveCount(0);
  await expect(root.getByText('Team Management & Staff')).toBeVisible();
});
