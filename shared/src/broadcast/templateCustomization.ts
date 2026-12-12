/**
 * Structured, reusable customisation model for broadcast templates.
 *
 * The renderer reads a flat payload (kept for backwards compatibility with
 * older saved cues), while the Template Designer edits this structured object.
 * `customizationToPayload` is the single conversion point, so a saved preset
 * always produces the same keys the real output reads.
 */

export const TEMPLATE_CUSTOMIZATION_VERSION = 1;

export type TemplateBackgroundMode = 'solid' | 'image' | 'transparent';
export type TemplateImageShape = 'rounded' | 'square' | 'circle' | 'cutout';
export type TemplateImageFit = 'cover' | 'contain';
export type TemplateTextAlign = 'left' | 'center' | 'right';
export type TemplateCardStyle = 'glass' | 'solid' | 'outline' | 'minimal';
export type StartingSixDesignStyle = 'shield' | 'wood';
export type StartingSixAccentMode = 'theme' | 'brand' | 'team';
export type StartingSixCardInfoMode = 'none' | 'physical' | 'season';
export type StartingSixAnimationSpeed = 'fast' | 'normal' | 'slow';

export interface TemplateBackgroundCustomization {
  mode: TemplateBackgroundMode;
  color: string;
  imageUrl: string;
  imageFit: TemplateImageFit;
  imagePosition: string;
  /** When false, an image background is configured but not drawn. */
  showImage: boolean;
  overlayColor: string;
  overlayOpacity: number;
}

export interface TemplateColorCustomization {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  text: string;
  heading: string;
  muted: string;
  card: string;
  panel: string;
  border: string;
  separator: string;
  libero: string;
  teamA: string;
  teamB: string;
}

export interface TemplateTypographyCustomization {
  fontFamily: string;
  headingFontFamily: string;
  playerNameFontFamily: string;
  headingSize: number | null;
  bodySize: number | null;
  playerNameSize: number | null;
  fontWeight: number;
  headingWeight: number;
  align: TemplateTextAlign;
  letterSpacing: number | null;
  headingLetterSpacing: number | null;
  lineHeight: number | null;
}

export interface TemplateImageCustomization {
  showLogos: boolean;
  showPhotos: boolean;
  shape: TemplateImageShape;
  fit: TemplateImageFit;
  position: string;
  frameColor: string;
  frameWidth: number;
  radius: number;
}

export interface TemplateLayoutCustomization {
  cardStyle: TemplateCardStyle;
  cardBackground: string;
  cardBorderColor: string;
  cardBorderWidth: number;
  cardRadius: number;
  panelBackground: string;
  padding: number | null;
  gap: number;
  columns: 3 | 6;
  align: TemplateTextAlign;
  showHeading: boolean;
  showTeamNames: boolean;
  showLibero: boolean;
  showStaff: boolean;
  design?: StartingSixDesignStyle;
  accentSource?: StartingSixAccentMode;
  showCoach?: boolean;
  showCaptainBadge?: boolean;
  cardInfo?: StartingSixCardInfoMode;
  animationSpeed?: StartingSixAnimationSpeed;
  courtStyle?: 'wood' | 'blue' | 'glass';
}

export interface TemplateTextCustomization {
  title: string;
  subtitle: string;
  note: string;
  footer: string;
}

export interface TemplateCustomization {
  version: number;
  background: TemplateBackgroundCustomization;
  colors: TemplateColorCustomization;
  typography: TemplateTypographyCustomization;
  images: TemplateImageCustomization;
  layout: TemplateLayoutCustomization;
  text: TemplateTextCustomization;
}

export interface TemplatePreset {
  id: string;
  template: string;
  label: string;
  customization: TemplateCustomization;
  /** Flattened renderer payload. Kept in the saved document for portability. */
  payload: Record<string, any>;
  updatedAt: string;
  createdAt?: string;
}

export interface TemplatePresetState {
  version: 2;
  presets: TemplatePreset[];
  /** template id -> preset id currently applied to cues and outputs */
  active: Record<string, string | null>;
  updatedAt?: string;
}

export interface TemplateCustomizationSupport {
  background: boolean;
  colors: boolean;
  typography: boolean;
  images: boolean;
  layout: boolean;
  startingSix: boolean;
}

const STARTING_SIX_TEMPLATES = new Set([
  'STARTING_SIX',
  'STARTING_SIX_BOTH',
  'STARTING_SIX_COURT',
  'COURT_LINEUP_BOTH',
]);

const IMAGE_TEMPLATES = new Set([
  ...STARTING_SIX_TEMPLATES,
  'STARTING_LINEUP',
  'TEAM_INTRO',
  'MATCH_INTRO',
  'TEAM_ROSTER_GRID',
  'TEAM_SQUAD_PROFILES',
  'PLAYER_SPOTLIGHT',
]);

const DEFAULT_CUSTOMIZATION: TemplateCustomization = {
  version: TEMPLATE_CUSTOMIZATION_VERSION,
  background: {
    mode: 'solid',
    color: '#06080d',
    imageUrl: '',
    imageFit: 'cover',
    imagePosition: 'center',
    showImage: true,
    overlayColor: '#000000',
    overlayOpacity: 0.48,
  },
  colors: {
    primary: '',
    secondary: '',
    accent: '',
    background: '',
    text: '',
    heading: '',
    muted: '',
    card: '',
    panel: '',
    border: '',
    separator: '',
    libero: '',
    teamA: '',
    teamB: '',
  },
  typography: {
    fontFamily: '',
    headingFontFamily: '',
    playerNameFontFamily: '',
    headingSize: null,
    bodySize: null,
    playerNameSize: null,
    fontWeight: 0,
    headingWeight: 0,
    align: 'left',
    letterSpacing: null,
    headingLetterSpacing: null,
    lineHeight: null,
  },
  images: {
    showLogos: true,
    showPhotos: true,
    shape: 'rounded',
    fit: 'cover',
    position: '',
    frameColor: '',
    frameWidth: 0,
    radius: 0,
  },
  layout: {
    cardStyle: 'glass',
    cardBackground: '',
    cardBorderColor: '',
    cardBorderWidth: 0,
    cardRadius: 0,
    panelBackground: '',
    padding: null,
    gap: 0,
    columns: 3,
    align: 'left',
    showHeading: true,
    showTeamNames: true,
    showLibero: true,
    showStaff: true,
    design: 'shield',
    accentSource: 'theme',
    showCoach: true,
    showCaptainBadge: true,
    cardInfo: 'none',
    animationSpeed: 'normal',
    courtStyle: 'wood',
  },
  text: { title: '', subtitle: '', note: '', footer: '' },
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export function defaultTemplateCustomization(template?: string | null): TemplateCustomization {
  const next = clone(DEFAULT_CUSTOMIZATION);
  if (template && STARTING_SIX_TEMPLATES.has(String(template).toUpperCase())) {
    next.layout.columns = 6;
    next.layout.gap = 14;
    next.layout.cardRadius = 14;
    next.images.shape = 'rounded';
    next.images.radius = 0;
  }
  return next;
}

function str(value: unknown, fallback = '', max = 300): string {
  if (value == null) return fallback;
  const s = String(value).trim();
  if (!s) return fallback;
  return s.slice(0, max);
}

function safeColor(value: unknown, fallback = ''): string {
  const s = str(value, fallback, 120);
  if (!s) return '';
  // Accept hex, rgb(a), hsl(a), named colour and simple gradients. Reject
  // anything that could turn into a script/url payload.
  if (/url\s*\(|javascript:|expression\s*\(|@import/i.test(s)) return fallback;
  if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) return s;
  if (/^(?:rgb|rgba|hsl|hsla)\([^)]*\)$/i.test(s)) return s;
  if (/^(?:transparent|currentcolor|inherit|initial|unset|none)$/i.test(s)) return s;
  if (/^[a-z]{3,24}$/i.test(s)) return s;
  return fallback;
}

function safeUrl(value: unknown): string {
  const s = str(value, '', 1200);
  if (!s) return '';
  if (/^data:image\//i.test(s)) return s;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^\/[a-z0-9._~!$&'()*+,;=:@%/?#[\]-]*$/i.test(s)) return s;
  return '';
}

function numOrNull(value: unknown, min: number, max: number): number | null {
  if (value === '' || value == null) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
}

function bool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === 'true' || value === 1 || value === '1') return true;
  if (value === false || value === 'false' || value === 0 || value === '0') return false;
  return fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const s = String(value || '').toLowerCase() as T;
  return allowed.includes(s) ? s : fallback;
}

/**
 * Convert a structured customisation object to the flat payload keys the
 * renderer already understands. Empty values are omitted so team colours and
 * built-in template defaults keep working.
 */
export function customizationToPayload(input?: Partial<TemplateCustomization> | null): Record<string, any> {
  const c = normalizeTemplateCustomization(input as any);
  const p: Record<string, any> = {};
  const put = (key: string, value: any) => {
    if (value === '' || value == null) return;
    p[key] = value;
  };
  const putBool = (key: string, value: boolean, fallback: boolean) => {
    if (value !== fallback) p[key] = value;
  };

  put('bgMode', c.background.mode !== 'solid' ? c.background.mode : '');
  put('bgColor', c.background.mode === 'solid' || c.background.mode === 'image' ? c.background.color : '');
  put('backgroundColor', c.background.mode === 'transparent' ? 'transparent' : '');
  put('bgImage', c.background.mode === 'image' ? c.background.imageUrl : '');
  put('showBgImage', c.background.mode === 'image' ? c.background.showImage : '');
  put('bgImageFit', c.background.imageFit);
  put('bgImagePosition', c.background.imagePosition);
  put('overlayColor', c.background.overlayColor);
  put('overlayOpacity', c.background.overlayOpacity);

  put('primaryColor', c.colors.primary);
  put('secondaryColor', c.colors.secondary);
  put('accentColor', c.colors.accent);
  put('textColor', c.colors.text);
  put('headingColor', c.colors.heading);
  put('mutedColor', c.colors.muted);
  put('cardBg', c.colors.card || c.layout.cardBackground);
  put('staffPanelBg', c.colors.panel || c.layout.panelBackground);
  put('cardBorder', c.colors.border || c.layout.cardBorderColor);
  put('separatorColor', c.colors.separator);
  put('liberoHighlightColor', c.colors.libero);
  put('teamAColor', c.colors.teamA);
  put('teamBColor', c.colors.teamB);

  put('fontFamily', c.typography.fontFamily);
  put('headingFontFamily', c.typography.headingFontFamily);
  put('playerNameFontFamily', c.typography.playerNameFontFamily);
  put('headingSize', c.typography.headingSize);
  put('bodySize', c.typography.bodySize);
  put('playerNameSize', c.typography.playerNameSize);
  put('fontWeight', c.typography.fontWeight || '');
  put('headingWeight', c.typography.headingWeight || '');
  put('textAlign', c.typography.align !== 'left' ? c.typography.align : '');
  put('letterSpacing', c.typography.letterSpacing);
  put('headingLetterSpacing', c.typography.headingLetterSpacing);
  put('lineHeight', c.typography.lineHeight);

  putBool('showLogos', c.images.showLogos, true);
  putBool('showPhotos', c.images.showPhotos, true);
  put('imageShape', c.images.shape !== 'rounded' ? c.images.shape : '');
  put('imageFit', c.images.fit);
  put('imagePosition', c.images.position);
  put('imageFrameColor', c.images.frameColor);
  put('imageFrameWidth', c.images.frameWidth || '');
  put('imageRadius', c.images.radius || '');

  put('cardStyle', c.layout.cardStyle !== 'glass' ? c.layout.cardStyle : '');
  put('cardBg', c.layout.cardBackground);
  put('cardBorder', c.layout.cardBorderColor);
  put('cardBorderWidth', c.layout.cardBorderWidth || '');
  put('cardRadius', c.layout.cardRadius || '');
  put('staffPanelBg', c.layout.panelBackground);
  put('contentPadding', c.layout.padding);
  put('cardGap', c.layout.gap || '');
  put('cardColumns', c.layout.columns !== 3 ? c.layout.columns : '');
  put('cardAlign', c.layout.align !== 'left' ? c.layout.align : '');
  putBool('showHeading', c.layout.showHeading, true);
  putBool('showTeamNames', c.layout.showTeamNames, true);
  putBool('showLibero', c.layout.showLibero, true);
  putBool('showStaff', c.layout.showStaff, true);
  put('design', c.layout.design && c.layout.design !== 'shield' ? c.layout.design : '');
  put('accentSource', c.layout.accentSource && c.layout.accentSource !== 'theme' ? c.layout.accentSource : '');
  putBool('showCoach', c.layout.showCoach ?? true, true);
  putBool('showCaptainBadge', c.layout.showCaptainBadge ?? true, true);
  put('cardInfo', c.layout.cardInfo && c.layout.cardInfo !== 'none' ? c.layout.cardInfo : '');
  put('animationSpeed', c.layout.animationSpeed && c.layout.animationSpeed !== 'normal' ? c.layout.animationSpeed : '');
  put('courtStyle', c.layout.courtStyle && c.layout.courtStyle !== 'wood' ? c.layout.courtStyle : '');

  put('title', c.text.title);
  put('subtitle', c.text.subtitle);
  put('note', c.text.note);
  put('footer', c.text.footer);
  return p;
}

/**
 * Migrate a flat renderer payload (including old localStorage presets) into
 * the structured model. Unknown keys stay in the payload for the template but
 * are ignored by the designer.
 */
export function customizationFromPayload(payload?: Record<string, any> | null, template?: string | null): TemplateCustomization {
  const p = payload || {};
  const d = defaultTemplateCustomization(template);
  const read = (key: string) => p[key];
  const mode = oneOf(read('bgMode'), ['solid', 'image', 'transparent'] as const, read('backgroundColor') === 'transparent' ? 'transparent' : read('bgImage') ? 'image' : 'solid');
  const columnsRaw = Number(read('cardColumns'));
  return normalizeTemplateCustomization({
    version: TEMPLATE_CUSTOMIZATION_VERSION,
    background: {
      mode,
      color: str(read('bgColor'), d.background.color),
      imageUrl: str(read('bgImage'), ''),
      imageFit: oneOf(read('bgImageFit') || read('imageFit'), ['cover', 'contain'] as const, 'cover'),
      imagePosition: str(read('bgImagePosition'), d.background.imagePosition),
      showImage: bool(read('showBgImage'), true),
      overlayColor: safeColor(read('overlayColor'), d.background.overlayColor),
      overlayOpacity: numOrNull(read('overlayOpacity'), 0, 0.95) ?? d.background.overlayOpacity,
    },
    colors: {
      primary: safeColor(read('primaryColor')),
      secondary: safeColor(read('secondaryColor')),
      accent: safeColor(read('accentColor')),
      background: safeColor(read('backgroundColor') === 'transparent' ? '' : ''),
      text: safeColor(read('textColor')),
      heading: safeColor(read('headingColor')),
      muted: safeColor(read('mutedColor')),
      card: safeColor(read('cardBg')),
      panel: safeColor(read('staffPanelBg')),
      border: safeColor(read('cardBorder')),
      separator: safeColor(read('separatorColor')),
      libero: safeColor(read('liberoHighlightColor')),
      teamA: safeColor(read('teamAColor')),
      teamB: safeColor(read('teamBColor')),
    },
    typography: {
      fontFamily: str(read('fontFamily')),
      headingFontFamily: str(read('headingFontFamily')),
      playerNameFontFamily: str(read('playerNameFontFamily')),
      headingSize: numOrNull(read('headingSize'), 12, 220),
      bodySize: numOrNull(read('bodySize'), 8, 120),
      playerNameSize: numOrNull(read('playerNameSize'), 8, 120),
      fontWeight: numOrNull(read('fontWeight'), 100, 900) ?? 0,
      headingWeight: numOrNull(read('headingWeight'), 100, 900) ?? 0,
      align: oneOf(read('textAlign'), ['left', 'center', 'right'] as const, 'left'),
      letterSpacing: numOrNull(read('letterSpacing'), -2, 20),
      headingLetterSpacing: numOrNull(read('headingLetterSpacing'), -2, 20),
      lineHeight: numOrNull(read('lineHeight'), 0.6, 2.4),
    },
    images: {
      showLogos: bool(read('showLogos'), true),
      showPhotos: bool(read('showPhotos'), true),
      shape: oneOf(read('imageShape'), ['rounded', 'square', 'circle', 'cutout'] as const, 'rounded'),
      fit: oneOf(read('imageFit'), ['cover', 'contain'] as const, 'cover'),
      position: str(read('imagePosition')),
      frameColor: safeColor(read('imageFrameColor')),
      frameWidth: numOrNull(read('imageFrameWidth'), 0, 20) ?? 0,
      radius: numOrNull(read('imageRadius'), 0, 80) ?? 0,
    },
    layout: {
      cardStyle: oneOf(read('cardStyle'), ['glass', 'solid', 'outline', 'minimal'] as const, 'glass'),
      cardBackground: safeColor(read('cardBg')),
      cardBorderColor: safeColor(read('cardBorder')),
      cardBorderWidth: numOrNull(read('cardBorderWidth'), 0, 12) ?? 0,
      cardRadius: numOrNull(read('cardRadius'), 0, 80) ?? 0,
      panelBackground: safeColor(read('staffPanelBg')),
      padding: numOrNull(read('contentPadding'), 0, 120),
      gap: numOrNull(read('cardGap'), 0, 80) ?? 0,
      columns: columnsRaw === 6 ? 6 : 3,
      align: oneOf(read('cardAlign'), ['left', 'center', 'right'] as const, 'left'),
      showHeading: bool(read('showHeading'), true),
      showTeamNames: bool(read('showTeamNames'), true),
      showLibero: bool(read('showLibero'), true),
      showStaff: bool(read('showStaff'), true),
      design: oneOf(read('design'), ['shield', 'wood'] as const, 'shield'),
      accentSource: oneOf(read('accentSource'), ['theme', 'brand', 'team'] as const, 'theme'),
      showCoach: bool(read('showCoach'), true),
      showCaptainBadge: bool(read('showCaptainBadge'), true),
      cardInfo: oneOf(read('cardInfo'), ['none', 'physical', 'season'] as const, 'none'),
      animationSpeed: oneOf(read('animationSpeed'), ['fast', 'normal', 'slow'] as const, 'normal'),
      courtStyle: oneOf(read('courtStyle'), ['wood', 'blue', 'glass'] as const, 'wood'),
    },
    text: {
      title: str(read('title')),
      subtitle: str(read('subtitle')),
      note: str(read('note')),
      footer: str(read('footer')),
    },
  }, template);
}

export function normalizeTemplateCustomization(input: any, template?: string | null): TemplateCustomization {
  const d = defaultTemplateCustomization(template);
  const c = input && typeof input === 'object' ? input : {};
  const bg = c.background || {};
  const colors = c.colors || {};
  const typo = c.typography || {};
  const images = c.images || {};
  const layout = c.layout || {};
  const text = c.text || {};

  return {
    version: TEMPLATE_CUSTOMIZATION_VERSION,
    background: {
      mode: oneOf(bg.mode, ['solid', 'image', 'transparent'] as const, d.background.mode),
      color: safeColor(bg.color, d.background.color),
      imageUrl: safeUrl(bg.imageUrl),
      imageFit: oneOf(bg.imageFit, ['cover', 'contain'] as const, d.background.imageFit),
      imagePosition: str(bg.imagePosition, d.background.imagePosition, 80),
      showImage: bool(bg.showImage, d.background.showImage),
      overlayColor: safeColor(bg.overlayColor, d.background.overlayColor),
      overlayOpacity: numOrNull(bg.overlayOpacity, 0, 0.95) ?? d.background.overlayOpacity,
    },
    colors: {
      primary: safeColor(colors.primary),
      secondary: safeColor(colors.secondary),
      accent: safeColor(colors.accent),
      background: safeColor(colors.background),
      text: safeColor(colors.text),
      heading: safeColor(colors.heading),
      muted: safeColor(colors.muted),
      card: safeColor(colors.card),
      panel: safeColor(colors.panel),
      border: safeColor(colors.border),
      separator: safeColor(colors.separator),
      libero: safeColor(colors.libero),
      teamA: safeColor(colors.teamA),
      teamB: safeColor(colors.teamB),
    },
    typography: {
      fontFamily: str(typo.fontFamily, '', 200),
      headingFontFamily: str(typo.headingFontFamily, '', 200),
      playerNameFontFamily: str(typo.playerNameFontFamily, '', 200),
      headingSize: numOrNull(typo.headingSize, 12, 220),
      bodySize: numOrNull(typo.bodySize, 8, 120),
      playerNameSize: numOrNull(typo.playerNameSize, 8, 120),
      fontWeight: numOrNull(typo.fontWeight, 100, 900) ?? 0,
      headingWeight: numOrNull(typo.headingWeight, 100, 900) ?? 0,
      align: oneOf(typo.align, ['left', 'center', 'right'] as const, d.typography.align),
      letterSpacing: numOrNull(typo.letterSpacing, -2, 20),
      headingLetterSpacing: numOrNull(typo.headingLetterSpacing, -2, 20),
      lineHeight: numOrNull(typo.lineHeight, 0.6, 2.4),
    },
    images: {
      showLogos: bool(images.showLogos, d.images.showLogos),
      showPhotos: bool(images.showPhotos, d.images.showPhotos),
      shape: oneOf(images.shape, ['rounded', 'square', 'circle', 'cutout'] as const, d.images.shape),
      fit: oneOf(images.fit, ['cover', 'contain'] as const, d.images.fit),
      position: str(images.position, '', 80),
      frameColor: safeColor(images.frameColor),
      frameWidth: numOrNull(images.frameWidth, 0, 20) ?? 0,
      radius: numOrNull(images.radius, 0, 80) ?? 0,
    },
    layout: {
      cardStyle: oneOf(layout.cardStyle, ['glass', 'solid', 'outline', 'minimal'] as const, d.layout.cardStyle),
      cardBackground: safeColor(layout.cardBackground),
      cardBorderColor: safeColor(layout.cardBorderColor),
      cardBorderWidth: numOrNull(layout.cardBorderWidth, 0, 12) ?? d.layout.cardBorderWidth,
      cardRadius: numOrNull(layout.cardRadius, 0, 80) ?? d.layout.cardRadius,
      panelBackground: safeColor(layout.panelBackground),
      padding: numOrNull(layout.padding, 0, 120),
      gap: numOrNull(layout.gap, 0, 80) ?? d.layout.gap,
      columns: Number(layout.columns) === 6 ? 6 : 3,
      align: oneOf(layout.align, ['left', 'center', 'right'] as const, d.layout.align),
      showHeading: bool(layout.showHeading, d.layout.showHeading),
      showTeamNames: bool(layout.showTeamNames, d.layout.showTeamNames),
      showLibero: bool(layout.showLibero, d.layout.showLibero),
      showStaff: bool(layout.showStaff, d.layout.showStaff),
      design: oneOf(layout.design, ['shield', 'wood'] as const, d.layout.design || 'shield'),
      accentSource: oneOf(layout.accentSource, ['theme', 'brand', 'team'] as const, d.layout.accentSource || 'theme'),
      showCoach: bool(layout.showCoach, d.layout.showCoach ?? true),
      showCaptainBadge: bool(layout.showCaptainBadge, d.layout.showCaptainBadge ?? true),
      cardInfo: oneOf(layout.cardInfo, ['none', 'physical', 'season'] as const, d.layout.cardInfo || 'none'),
      animationSpeed: oneOf(layout.animationSpeed, ['fast', 'normal', 'slow'] as const, d.layout.animationSpeed || 'normal'),
      courtStyle: oneOf(layout.courtStyle, ['wood', 'blue', 'glass'] as const, d.layout.courtStyle || 'wood'),
    },
    text: {
      title: str(text.title, '', 120),
      subtitle: str(text.subtitle, '', 160),
      note: str(text.note, '', 200),
      footer: str(text.footer, '', 200),
    },
  };
}

export function templateCustomizationSupport(template?: string | null): TemplateCustomizationSupport {
  const id = String(template || '').toUpperCase();
  const startingSix = STARTING_SIX_TEMPLATES.has(id);
  return {
    background: true,
    // Colour tokens are wired into the Starting Six renderer. Other templates
    // keep their designed palette rather than showing controls that do nothing.
    colors: startingSix,
    typography: true,
    images: startingSix && IMAGE_TEMPLATES.has(id),
    layout: startingSix,
    startingSix,
  };
}

export function isStartingSixTemplate(template?: string | null): boolean {
  return STARTING_SIX_TEMPLATES.has(String(template || '').toUpperCase());
}

/** Empty/whitespace presets should never override a cue. */
export function hasCustomization(payload?: Record<string, any> | null): boolean {
  return !!payload && Object.keys(payload).length > 0;
}

export function newTemplatePresetState(): TemplatePresetState {
  return { version: 2, presets: [], active: {}, updatedAt: new Date().toISOString() };
}
