import { COURT_LAYOUT_BY_POS, type RotationPos, type SetLineup } from '@qwesie/shared';

/** Broadcast design tokens used by the Starting Six graphic. */
export const STARTING_SIX_COLORS = {
  background: '#06080d', // --broadcast-bg
  panel: '#0b0f17', // --broadcast-surface
  panelRaised: '#121826', // --broadcast-surface-2
  text: '#f4f7fb', // --broadcast-text
  muted: '#b6c0d4', // --broadcast-muted
  plate: '#ffffff',
  plateText: '#0b0f17',
  plateMuted: '#4b5563',
  ring: '#ffffff',
  themeAccent: '#f59e0b', // dark-theme --app-accent
} as const;

export type StartingSixCourtStyle = 'wood' | 'blue' | 'glass';
export type StartingSixPlateShape = 'slanted' | 'square';
export type StartingSixAccentSource = 'team' | 'theme';

export const STARTING_SIX_COURT_STYLES: StartingSixCourtStyle[] = ['wood', 'blue', 'glass'];

export function asCourtStyle(value: unknown): StartingSixCourtStyle {
  return STARTING_SIX_COURT_STYLES.includes(value as StartingSixCourtStyle)
    ? (value as StartingSixCourtStyle)
    : 'wood';
}

export function asPlateShape(value: unknown): StartingSixPlateShape {
  return value === 'square' ? 'square' : 'slanted';
}

export function asAccentSource(value: unknown): StartingSixAccentSource {
  return value === 'theme' ? 'theme' : 'team';
}

/** Last whitespace-separated token of a display name, e.g. "K. Mensah" -> "Mensah". */
export function surnameOf(name?: string | null): string {
  const value = String(name || '').trim();
  if (!value) return '';
  const parts = value.split(/\s+/).filter(Boolean);
  return (parts[parts.length - 1] || value).replace(/[.,]$/, '');
}

/** Jersey badges are always two digits (1 -> 01, 7 -> 07, 100 -> 100). */
export function formatJersey(value?: number | string | null): string {
  if (value == null || value === '') return '—';
  const raw = String(value).trim();
  if (!/^\d+$/.test(raw)) return raw.slice(0, 3).toUpperCase();
  return raw.padStart(2, '0');
}

/**
 * Shrink long surnames so they fit the fixed-width name plate before ellipsis
 * becomes necessary. 6 characters keep the full size, longer names taper.
 */
export function fitSurnameSize(surname: string, base = 30, min = 15): number {
  const len = Math.max(1, String(surname || '').length);
  if (len <= 6) return base;
  const scale = Math.pow(6 / len, 0.55);
  return Math.max(min, Math.round(base * scale * 10) / 10);
}

function hexToRgb(hex?: string | null) {
  if (!hex) return null;
  const value = String(hex).trim().replace('#', '');
  if (![3, 4, 6, 8].includes(value.length)) return null;
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value.slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return null;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function relativeLuminance(rgb: { r: number; g: number; b: number }) {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

export function contrastOnWhite(hex?: string | null): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 1;
  return 1.05 / (relativeLuminance(rgb) + 0.05);
}

/** Contrast of a colour against the dark broadcast background. */
export function contrastOnDark(hex?: string | null, background = STARTING_SIX_COLORS.background): number {
  const a = hexToRgb(hex);
  const b = hexToRgb(background);
  if (!a || !b) return 1;
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function toHex(rgb: { r: number; g: number; b: number }) {
  const part = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${part(rgb.r)}${part(rgb.g)}${part(rgb.b)}`;
}

/** Safe rgba() for a hex color; used for radial glows and translucent accents. */
export function colorWithAlpha(hex: string | null | undefined, alpha: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(255, 255, 255, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

/**
 * Darken an accent until it is readable when used as text on the white name
 * plate. Light team colours (e.g. sky blue) otherwise fail contrast on white.
 */
export function readablePlateAccent(hex?: string | null, min = 4.5): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return STARTING_SIX_COLORS.plateText;
  if (contrastOnWhite(hex) >= min) return String(hex);
  let next = { ...rgb };
  for (let i = 0; i < 24; i += 1) {
    next = { r: next.r * 0.86, g: next.g * 0.86, b: next.b * 0.86 };
    if (contrastOnWhite(toHex(next)) >= min) break;
  }
  return toHex(next);
}

/**
 * Lighten a dark accent until it is readable on the broadcast background or a
 * dark translucent panel. Dark team colours (e.g. navy) otherwise disappear.
 */
export function readableAccentOnDark(hex?: string | null, min = 4.5, background = STARTING_SIX_COLORS.background): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return STARTING_SIX_COLORS.text;
  if (contrastOnDark(hex, background) >= min) return String(hex);
  let next = { ...rgb };
  for (let i = 0; i < 24; i += 1) {
    next = {
      r: next.r + (255 - next.r) * 0.16,
      g: next.g + (255 - next.g) * 0.16,
      b: next.b + (255 - next.b) * 0.16,
    };
    if (contrastOnDark(toHex(next), background) >= min) break;
  }
  return toHex(next);
}

function slotsFrom(source: any[]): Map<number, any> {
  const byPosition = new Map<number, any>();
  source.forEach((player, index) => {
    const pos = Number(player?.rotationPos) || index + 1;
    if (pos >= 1 && pos <= 6 && !byPosition.has(pos)) byPosition.set(pos, player);
  });
  return byPosition;
}

/**
 * Resolve a starting six for a set. Prefers the per-set lineup from the server
 * (rotationPos is authoritative) and falls back to the current on-court lineup,
 * which is already sorted by rotation position.
 */
export function startingSixLineup(team: any, setNumber?: number): Array<{ pos: RotationPos; player: any | null }> {
  const setLineups: SetLineup[] = Array.isArray(team?.setLineups) ? team.setLineups : [];
  let source: any[] | null = null;
  const requested = Number(setNumber);
  if (Number.isFinite(requested) && requested > 0) {
    const entry = setLineups.find((row) => Number(row?.setNumber) === requested);
    if (entry?.slots?.length) source = entry.slots;
  }
  if (!source) {
    const current = Array.isArray(team?.lineup) ? team.lineup : [];
    source = current.length ? current : Array.isArray(team?.bench) ? team.bench : [];
  }
  const byPosition = slotsFrom(source || []);
  return ([1, 2, 3, 4, 5, 6] as RotationPos[]).map((pos) => ({
    pos,
    player: byPosition.get(pos) || null,
  }));
}

/** Visual entrance order: front row left-to-right, then back row left-to-right. */
export const STARTING_SIX_ENTER_ORDER: RotationPos[] = [4, 3, 2, 5, 6, 1];

export function slotPoint(pos: RotationPos): { left: number; top: number } {
  const slot = COURT_LAYOUT_BY_POS[pos];
  const left = slot.gridCol === 1 ? 16.6 : slot.gridCol === 2 ? 50 : 83.4;
  const top = slot.gridRow === 1 ? 26 : 72;
  return { left, top };
}


export type CourtPoint = { x: number; y: number };

/** Shared position map for both-teams-on-one-court graphic.
 *  Net is vertical in the middle. Home (A) is on the left facing right.
 *  Away (B) is on the right facing left (180° mirror).
 *  Coordinates are percentages of the court container.
 */
export const BOTH_TEAMS_HOME_POS: Record<number, CourtPoint> = {
  // Front row (near net, right side of home half)
  4: { x: 42, y: 20 },
  3: { x: 42, y: 50 },
  2: { x: 42, y: 80 },
  // Back row (toward end line, left side of home half)
  5: { x: 18, y: 20 },
  6: { x: 18, y: 50 },
  1: { x: 18, y: 80 },
};

export const BOTH_TEAMS_AWAY_POS: Record<number, CourtPoint> = {
  // Front row (near net, left side of away half) - mirror of home
  4: { x: 58, y: 80 },
  3: { x: 58, y: 50 },
  2: { x: 58, y: 20 },
  // Back row (toward end line, right side of away half)
  5: { x: 82, y: 80 },
  6: { x: 82, y: 50 },
  1: { x: 82, y: 20 },
};

export function clampCourtPoint(p: CourtPoint, pad = 8): CourtPoint {
  return { x: Math.max(pad, Math.min(100 - pad, p.x)), y: Math.max(pad, Math.min(100 - pad, p.y)) };
}

export function getBothTeamsCourtPoint(side: 'A' | 'B', pos: number): CourtPoint {
  const map = side === 'A' ? BOTH_TEAMS_HOME_POS : BOTH_TEAMS_AWAY_POS;
  return clampCourtPoint(map[pos] || { x: 50, y: 50 }, 8);
}
