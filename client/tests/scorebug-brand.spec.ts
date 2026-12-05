import { test, expect } from '@playwright/test';
import sharp from 'sharp';

type Placement = 'full' | 'separatorStripe' | 'leftBar' | 'both' | 'logoRing' | 'underline' | 'none';
type Variant = 'classic' | 'compact' | 'wide' | 'stacked' | 'mini' | 'pill' | 'set-table' | 'bottom-bar' | 'top-bar' | 'side-panel';

const MATCH_ID = 'm1';

const COLOR_SETS = {
  dark: {
    brand: { primary: '#1d4ed8', secondary: '#1e40af', accent: '#facc15', background: '#050b16', surface: '#0b1220', text: '#f8fafc', muted: '#94a3b8' },
    teamA: '#22d3ee',
    teamB: '#a3e635',
  },
  light: {
    brand: { primary: '#0f172a', secondary: '#334155', accent: '#0ea5e9', background: '#e2e8f0', surface: '#f8fafc', text: '#0f172a', muted: '#475569' },
    teamA: '#0284c7',
    teamB: '#ea580c',
  },
  similar: {
    brand: { primary: '#7f1d1d', secondary: '#991b1b', accent: '#fbbf24', background: '#120708', surface: '#1f1113', text: '#fff7ed', muted: '#fca5a5' },
    teamA: '#e11d48',
    teamB: '#be123c',
  },
} as const;

const PLACEMENTS: Placement[] = ['full', 'separatorStripe', 'leftBar', 'both', 'logoRing', 'underline', 'none'];
const VARIANTS: Variant[] = ['classic', 'compact', 'wide', 'stacked', 'mini', 'pill', 'set-table', 'bottom-bar', 'top-bar', 'side-panel'];

function hexToRgb(hex: string) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function themeFor(variant: Variant, placement: Placement) {
  return {
    schemaVersion: 1,
    layout: { variant, anchor: 'top-left', offsetX: 0, offsetY: 0, scale: 1, safeAreaGuides: false },
    shape: { preset: 'slanted', cornerRadius: 8, slantLeft: 14, slantRight: 0, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', shadow: 'strong', blockGap: 0 },
    colors: {
      background: '#0b101a',
      teamA: { source: 'team', customBackground: '#22d3ee', customText: '#ffffff' },
      teamB: { source: 'team', customBackground: '#a3e635', customText: '#0b101a' },
      scoreBackground: '#0f1625',
      scoreText: '#ffffff',
      setsBackground: '#1a2233',
      setsText: '#ffffff',
      setBadgeBackground: '#e5e7eb',
      setBadgeText: '#0b101a',
      servingIndicator: 'currentColor',
      accent: '#38bdf8',
      pointFlashA: 'rgba(56,189,248,0.22)',
      pointFlashB: 'rgba(192,132,252,0.22)',
      setPointAccent: '#f59e0b',
      matchPointAccent: '#ef4444',
      teamColorPlacement: placement,
      stripeWidth: 12,
      stripePosition: 'inner',
      opacity: 1,
    },
    typography: { fontFamily: '"Barlow Condensed", Inter, sans-serif', weight: 800, case: 'upper', letterSpacing: 0.03, nameMax: 40, nameMin: 22, scoreSize: 56, setsSize: 46, labelSize: 32 },
    content: { showLogos: false, showTournament: false, tournamentLabel: null, showSetHistory: false, showTimeoutPips: true, showServeIndicator: true, nameDisplay: 'auto', sponsorLogoUrl: null, sponsorSlot: 'none' },
    animation: { inOut: 'fade', durationMs: 100, easing: 'linear', scoreChange: 'none', pointFlash: false },
    sizing: { widthMode: 'auto', widthPx: 1100, maxWidthPercent: 100, rowHeight: 74, teamBlockWidth: 400, nameWidth: 200, logoSize: 40, setsBoxWidth: 72, pointsBoxWidth: 124, setBadgeWidth: 132, competitionWidth: 220, fontScale: 1, padding: 12, gap: 0 },
    stacked: { rowHeight: 52, width: 380, infoStripPosition: 'below', showCompetitionLogo: false, showCompetitionName: true, showSetLabel: true, showRound: false, showMatchNumber: false, showCourt: false, previousSets: 'pips', serveIndicator: 'dot', teamNameStyle: 'short', logoSize: 34, logoShape: 'rounded', teamAccent: 'bar', textAlign: 'left', anchorCorner: 'top-left', compactness: 'standard', expandStripOnSetBreak: true },
  };
}

function brandFor(colorSet: keyof typeof COLOR_SETS, placement: Placement) {
  const c = COLOR_SETS[colorSet].brand;
  return {
    ...c,
    teamColorPlacement: placement,
    stripeWidth: 12,
    stripePosition: 'inner',
    source: 'competition',
  };
}

function matchFor(colorSet: keyof typeof COLOR_SETS) {
  const c = COLOR_SETS[colorSet];
  const team = (name: string, shortName: string, color: string, textColor: string, score: number, sets: number) => ({
    id: `t-${shortName}`,
    name,
    shortName,
    primaryColor: color,
    textColor,
    logoUrl: null,
    score,
    sets,
    timeoutsUsed: 0,
    timeoutsPerSet: 2,
    lineup: [],
    bench: [],
    onCourt: [],
    rotationOrder: [1, 2, 3, 4, 5, 6],
    stats: {},
  });
  return {
    id: MATCH_ID,
    status: 'LIVE',
    competitionId: 'c1',
    competitionName: 'National League',
    tournament: 'National League',
    current_set: 2,
    max_sets: 5,
    match_no: 'M-1',
    court: 'Court 1',
    scheduledAt: '2026-01-01T10:00:00.000Z',
    started_at: '2026-01-01T10:00:00.000Z',
    ended_at: null,
    teams: {
      A: team('Elwak Wings', 'ELW', c.teamA, '#ffffff', 18, 1),
      B: team('Ghana Navy', 'NAVY', c.teamB, '#ffffff', 16, 0),
    },
    setHistory: [{ number: 1, scoreA: 25, scoreB: 20, winner: 'A' }],
    events: [],
    flags: {},
    rules: { bestOfSets: 5, setsToWin: 3, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, timeoutsPerSet: 2, substitutionsPerSet: 6 },
    server: 'A',
    servingPlayerId: null,
    servingPos: 1,
    referee1: '',
    referee2: '',
    revision: 5,
    alerts: [],
  };
}

const json = (route: any, data: any) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data, timestamp: new Date().toISOString() }) });

async function setupOutput(page: any, colorSet: keyof typeof COLOR_SETS, variant: Variant, placement: Placement) {
  const theme = themeFor(variant, placement);
  const brand = brandFor(colorSet, placement);
  const match = matchFor(colorSet);
  const scene = {
    matchId: MATCH_ID,
    scene: 'PLAY',
    template: null,
    payload: {},
    startedAt: null,
    timerEndsAt: null,
    autoTriggers: {},
    lock: false,
    revision: 5,
    version: 2,
    scorebug: { visible: true, variant, position: 'top-left', scale: 1, showSetHistory: false, showPreMatch: true, showLogos: false, showTournament: false, theme },
    brand,
  };

  await page.route('**/socket.io/**', (r: any) => r.abort());
  await page.route('**/api/v1/**', async (route: any) => {
    const url = route.request().url();
    if (url.includes('/system/courts/') && url.endsWith('/active')) return json(route, { court: 'Court 1', matchId: MATCH_ID, status: 'LIVE' });
    if (url.includes(`/broadcast/${MATCH_ID}/scene`)) return json(route, scene);
    if (url.includes(`/broadcast/${MATCH_ID}/graphic`)) return json(route, { activeTemplate: null });
    if (url.includes('/broadcast/templates')) return json(route, []);
    if (new RegExp(`/matches/${MATCH_ID}(\\?|$)`).test(url)) return json(route, match);
    if (/\/matches(\?|$)/.test(url)) return json(route, [match]);
    return json(route, {});
  });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/out/court/Court%201/scorebug', { waitUntil: 'domcontentloaded' });
  const overlay = page.locator('[data-testid^="scorebug-variant-"], [data-testid="scorebug-stacked"]').first();
  await expect(overlay).toBeVisible({ timeout: 15000 });
  // Fitted team names re-measure once webfonts settle; wait for that and the
  // resulting React render before capturing.
  await page.evaluate(() => (document as any).fonts?.ready);
  // Let framer-motion finish its short enter animation before capturing.
  await page.waitForTimeout(400);
  return overlay;
}

test.describe('Scorebug brand colour placement', () => {
  for (const colorSet of Object.keys(COLOR_SETS) as Array<keyof typeof COLOR_SETS>) {
    for (const placement of PLACEMENTS) {
      test(`classic ${placement} on ${colorSet} brand`, async ({ page }) => {
        await setupOutput(page, colorSet, 'classic', placement);
        // Sub-pixel text antialiasing varies by a handful of pixels between
        // runs; exact stripe geometry is covered by the wedge pixel test below.
        await expect(page).toHaveScreenshot(`brand-classic-${placement}-${colorSet}.png`, { animations: 'disabled', maxDiffPixelRatio: 0.001 });
      });
    }
  }

  for (const variant of VARIANTS) {
    test(`${variant} renders with separator stripe`, async ({ page }) => {
      await setupOutput(page, 'dark', variant, 'separatorStripe');
      await expect(page).toHaveScreenshot(`brand-variant-${variant}-stripe.png`, { animations: 'disabled', maxDiffPixelRatio: 0.001 });
    });
  }

  test('team stripe covers the old clip-path wedge with the team colour', async ({ page }) => {
    await setupOutput(page, 'similar', 'classic', 'separatorStripe');
    const block = await page.locator('[data-testid="scorebug-team-block-A"]').boundingBox();
    const stripe = await page.locator('[data-testid="scorebug-team-stripe"]').first().boundingBox();
    expect(block).toBeTruthy();
    expect(stripe).toBeTruthy();
    if (!block || !stripe) return;

    const shot = await page.screenshot();
    const { data, info } = await sharp(shot).raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => {
      const px = Math.round(x);
      const py = Math.round(y);
      const i = (py * info.width + px) * info.channels;
      return [data[i], data[i + 1], data[i + 2]];
    };
    const expectColor = (actual: number[], expected: number[]) => {
      for (let i = 0; i < 3; i++) expect(Math.abs(actual[i] - expected[i])).toBeLessThanOrEqual(12);
    };

    const teamA = hexToRgb(COLOR_SETS.similar.teamA);
    // Centre of the separator stripe.
    expectColor(pixel(stripe.x + stripe.width / 2, stripe.y + stripe.height * 0.5), teamA);
    // Top-right corner of the old team block, where the clip-path wedge used to
    // expose the dark canvas. It must now be covered by the team stripe.
    expectColor(pixel(block.x + block.width - 3, block.y + block.height * 0.1), teamA);
  });
});
