import { z } from 'zod';

export const TEAM_COLOR_PROMINENCE_VALUES = ['none', 'thin', 'chip', 'medium', 'full'] as const;
export type TeamColorProminence = typeof TEAM_COLOR_PROMINENCE_VALUES[number];

/**
 * How team colours are applied to the scorebug.
 * - `full`            legacy: the whole team block is filled with the team colour.
 * - `separatorStripe` competition brand surface + a slanted team-colour stripe at the name/score cut.
 * - `leftBar`         brand surface + a team-colour bar on the outer edge.
 * - `both`            brand surface + outer bar + separator stripe.
 * - `logoRing`        brand surface + a team-colour ring around the logo.
 * - `underline`       brand surface + a team-colour underline beneath the name.
 * - `none`            brand surface only.
 */
export const TEAM_COLOR_PLACEMENT_VALUES = ['full', 'separatorStripe', 'leftBar', 'both', 'logoRing', 'underline', 'none'] as const;
export type TeamColorPlacement = typeof TEAM_COLOR_PLACEMENT_VALUES[number];

export const STRIPE_POSITION_VALUES = ['inner', 'outer', 'both'] as const;
export type StripePosition = typeof STRIPE_POSITION_VALUES[number];

export const BRAND_FONT_VALUES = ['Inter', 'Barlow Condensed', 'Oswald', 'Roboto Condensed', 'Montserrat', 'Poppins', 'Bebas Neue', 'system-ui'] as const;
export type BrandFont = typeof BRAND_FONT_VALUES[number];

const hex = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Invalid hex color');

export const brandKitSchema = z.object({
  primary: hex.optional().nullable(),
  secondary: hex.optional().nullable(),
  accent: hex.optional().nullable(),
  background: hex.optional().nullable(),
  surface: hex.optional().nullable(),
  text: hex.optional().nullable(),
  muted: hex.optional().nullable(),
  gradient: z.string().max(300).optional().nullable(),
  logoLightKey: z.string().max(500).optional().nullable(),
  logoDarkKey: z.string().max(500).optional().nullable(),
  logoLightUrl: z.string().max(1000).optional().nullable(),
  logoDarkUrl: z.string().max(1000).optional().nullable(),
  fontFamily: z.enum(BRAND_FONT_VALUES).optional().nullable(),
  teamColorProminence: z.enum(TEAM_COLOR_PROMINENCE_VALUES).default('full'),
  teamColorPlacement: z.enum(TEAM_COLOR_PLACEMENT_VALUES).optional(),
  stripeWidth: z.number().int().min(6).max(24).optional(),
  stripePosition: z.enum(STRIPE_POSITION_VALUES).optional(),
});

export type BrandKit = z.infer<typeof brandKitSchema>;

export type ResolvedBrand = {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
  muted: string;
  gradient: string | null;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  fontFamily: string;
  teamColorProminence: TeamColorProminence;
  teamColorPlacement: TeamColorPlacement;
  stripeWidth: number;
  stripePosition: StripePosition;
  source: 'match' | 'theme' | 'competition' | 'global' | 'default';
};

export const DEFAULT_BRAND: ResolvedBrand = {
  primary: '#0ea5e9',
  secondary: '#1d4ed8',
  accent: '#f59e0b',
  background: '#0b1220',
  surface: '#111827',
  text: '#ffffff',
  muted: '#9fb0c8',
  gradient: null,
  logoLightUrl: null,
  logoDarkUrl: null,
  fontFamily: 'Inter',
  teamColorProminence: 'full',
  teamColorPlacement: 'full',
  stripeWidth: 12,
  stripePosition: 'inner',
  source: 'default',
};

// Legacy/unbranded competitions keep today's look until configured.
export const LEGACY_COMPETITION_BRAND: ResolvedBrand = {
  ...DEFAULT_BRAND,
  teamColorProminence: 'full',
  source: 'default',
};

export function sanitizeBrandKit(input: unknown): BrandKit | null {
  if (input == null) return null;
  const parsed = brandKitSchema.safeParse(input);
  if (!parsed.success) {
    // Best-effort: keep valid fields, drop invalid values.
    const obj = (input && typeof input === 'object') ? { ...(input as any) } : {};
    for (const k of Object.keys(obj)) {
      if (!(k in brandKitSchema.shape)) { delete obj[k]; continue; }
      const val = obj[k];
      if (val === null || val === undefined || val === '') { obj[k] = null; continue; }
      if (['primary','secondary','accent','background','surface','text','muted'].includes(k)) {
        if (typeof val !== 'string' || !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(val)) delete obj[k];
      }
      if (k === 'teamColorProminence' && !TEAM_COLOR_PROMINENCE_VALUES.includes(val)) obj.teamColorProminence = 'full';
      if (k === 'teamColorPlacement' && !TEAM_COLOR_PLACEMENT_VALUES.includes(val)) delete obj[k];
      if (k === 'stripePosition' && !STRIPE_POSITION_VALUES.includes(val)) delete obj[k];
      if (k === 'stripeWidth') {
        const n = Number(val);
        if (!Number.isFinite(n)) delete obj[k]; else obj.stripeWidth = Math.max(6, Math.min(24, Math.round(n)));
      }
      if (k === 'fontFamily' && !BRAND_FONT_VALUES.includes(val)) delete obj[k];
    }
    const p2 = brandKitSchema.safeParse(obj);
    return p2.success ? p2.data : null;
  }
  return parsed.data;
}

export function resolveBrandKit(args: {
  matchOverride?: unknown | null;
  themeOverride?: unknown | null;
  competitionBrand?: unknown | null;
  globalBrand?: unknown | null;
}): ResolvedBrand {
  const layers = [
    { v: args.globalBrand, source: 'global' as const },
    { v: args.competitionBrand, source: 'competition' as const },
    { v: args.themeOverride, source: 'theme' as const },
    { v: args.matchOverride, source: 'match' as const },
  ];
  let out: ResolvedBrand = { ...DEFAULT_BRAND };
  let any = false;
  for (const layer of layers) {
    const b = sanitizeBrandKit(layer.v);
    if (!b) continue;
    any = true;
    out = { ...out, source: layer.source };
    if (b.primary) out.primary = b.primary;
    if (b.secondary) out.secondary = b.secondary;
    if (b.accent) out.accent = b.accent;
    if (b.background) out.background = b.background;
    if (b.surface) out.surface = b.surface;
    if (b.text) out.text = b.text;
    if (b.muted) out.muted = b.muted;
    if (b.gradient !== undefined) out.gradient = b.gradient || null;
    if (b.logoLightUrl !== undefined) out.logoLightUrl = b.logoLightUrl || null;
    if (b.logoDarkUrl !== undefined) out.logoDarkUrl = b.logoDarkUrl || null;
    if (b.logoLightKey && !b.logoLightUrl) out.logoLightUrl = null; // keys resolved by server
    if (b.logoDarkKey && !b.logoDarkUrl) out.logoDarkUrl = null;
    if (b.fontFamily) out.fontFamily = b.fontFamily;
    if (b.teamColorProminence) out.teamColorProminence = b.teamColorProminence;
    if (b.teamColorPlacement) out.teamColorPlacement = b.teamColorPlacement;
    if (typeof b.stripeWidth === 'number') out.stripeWidth = b.stripeWidth;
    if (b.stripePosition) out.stripePosition = b.stripePosition;
  }
  if (!any) return { ...LEGACY_COMPETITION_BRAND };
  return out;
}

export function brandCssVars(brand: ResolvedBrand): Record<string, string> {
  return {
    '--brand-primary': brand.primary,
    '--brand-secondary': brand.secondary,
    '--brand-accent': brand.accent,
    '--brand-background': brand.background,
    '--brand-surface': brand.surface,
    '--brand-text': brand.text,
    '--brand-muted': brand.muted,
    '--brand-font': brand.fontFamily,
    '--brand-team-placement': brand.teamColorPlacement,
    '--brand-stripe-width': `${brand.stripeWidth}px`,
    '--brand-stripe-position': brand.stripePosition,
  };
}

export function teamAccentStyle(prominence: TeamColorProminence, teamColor: string) {
  switch (prominence) {
    case 'none': return { width: 0, background: 'transparent', display: 'none' as const };
    case 'thin': return { width: 4, background: teamColor };
    case 'chip': return { width: 10, background: teamColor, borderRadius: 999 };
    case 'medium': return { width: 18, background: teamColor };
    case 'full': return { width: 28, background: teamColor };
  }
}

export function brandContrastRatio(hex1: string, hex2: string): number {
  const lum = (h: string) => {
    const c = h.replace('#', '');
    const full = c.length === 3 ? c.split('').map(x => x + x).join('') : c.slice(0, 6);
    const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  try {
    const l1 = lum(hex1), l2 = lum(hex2);
    const bright = Math.max(l1, l2), dark = Math.min(l1, l2);
    return (bright + 0.05) / (dark + 0.05);
  } catch { return 1; }
}
