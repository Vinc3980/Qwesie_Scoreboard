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

export const SHIELD_COLORS = {
  // Spec background: radial-gradient(ellipse at 20% 45%, #094f6b 0%, #053b53 35%, #001f2a 80%)
  bgTop: '#094f6b',
  bgMid: '#053b53',
  bgBottom: '#001f2a',
  bgBottomRight: '#021d29',
  // Shield card fill gradient: #0f5a75 top, #03354a 55%, #02263a bottom
  cardTop: '#0f5a75',
  cardMid: '#03354a',
  cardBottom: '#02263a',
  // Spec accents
  accentGreen: '#2fbf62',
  captainGold: '#e6c43a',
  captainGoldDeep: '#b8921a',
  // Court
  courtFloorTop: '#0a4a62',
  courtFloorBottom: '#053246',
  courtLine: '#1e84ac',
  netMesh: 'rgba(120,200,225,0.35)',
  netFrame: '#0c3b4d',
  netTape: '#cfe9f2',
  postDark: '#0b3a52',
  postLight: '#1b6a8a',
  text: '#ffffff',
  muted: '#cfe3ea',
  labelMuted: '#9fc3d1',
} as const;

export type StartingSixCourtStyle = 'wood' | 'blue' | 'glass';
export type StartingSixPlateShape = 'slanted' | 'square';
export type StartingSixAccentSource = 'team' | 'theme' | 'brand';
export type StartingSixDesign = 'shield' | 'wood';
export type StartingSixCardInfo = 'none' | 'physical' | 'season';
export type StartingSixAnimationSpeed = 'fast' | 'normal' | 'slow';

export const STARTING_SIX_COURT_STYLES: StartingSixCourtStyle[] = ['wood', 'blue', 'glass'];

export function asDesign(value: unknown): StartingSixDesign {
  return String(value || '').toLowerCase() === 'wood' ? 'wood' : 'shield';
}

export function asCourtStyle(value: unknown): StartingSixCourtStyle {
  return STARTING_SIX_COURT_STYLES.includes(value as StartingSixCourtStyle)
    ? (value as StartingSixCourtStyle)
    : 'wood';
}

export function asPlateShape(value: unknown): StartingSixPlateShape {
  return value === 'square' ? 'square' : 'slanted';
}

export function asAccentSource(value: unknown, fallback: StartingSixAccentSource = 'theme'): StartingSixAccentSource {
  const s = String(value || '').toLowerCase();
  if (s === 'theme' || s === 'brand' || s === 'team') return s;
  return fallback;
}

export function asCardInfo(value: unknown): StartingSixCardInfo {
  const s = String(value || '').toLowerCase();
  if (s === 'physical' || s === 'season') return s;
  return 'none';
}

export function animationSpeedMultiplier(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.max(0.25, Math.min(3, value));
  }
  const s = String(value || '').toLowerCase();
  if (s === 'fast') return 0.65;
  if (s === 'slow') return 1.45;
  return 1;
}

/** Split full name into first name(s) and surname for stacked card typography. */
export function splitDisplayName(name?: string | null): { firstName: string; surname: string } {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  if (!clean) return { firstName: '', surname: '' };
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length === 1) return { firstName: '', surname: parts[0] };
  return {
    firstName: parts.slice(0, -1).join(' '),
    surname: parts[parts.length - 1],
  };
}

/** True when text contains RTL script characters (Arabic, Hebrew, etc.). */
export function isRtlText(text?: string | null): boolean {
  return /[\u0590-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC]/.test(String(text || ''));
}

const POSITION_FULL_NAMES: Record<string, string> = {
  OH: 'Outside hitter',
  MB: 'Middle blocker',
  S: 'Setter',
  OPP: 'Opposite',
  L: 'Libero',
  DS: 'Defensive specialist',
};

export function formatShieldPositionLabel(
  pos?: number | null,
  position?: string | null,
  opts?: { isLibero?: boolean; isDefensiveSpecialist?: boolean },
): string {
  if (opts?.isLibero) return 'LIBERO';
  if (opts?.isDefensiveSpecialist) return 'DEFENSIVE SPECIALIST';
  const rawPos = String(position || '').trim();
  const code = rawPos.toUpperCase();
  const full = POSITION_FULL_NAMES[code] || rawPos;
  if (pos && pos >= 1 && pos <= 6) {
    return full ? `P${pos} - ${full}` : `P${pos}`;
  }
  return full || '';
}

export function computeAgeYears(dob?: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age >= 0 && age <= 100 ? age : null;
}

export function formatPhysicalInfo(player: any): { heightLabel: string | null; ageLabel: string | null; line: string | null } {
  const h = Number(player?.heightCm);
  const heightLabel = Number.isFinite(h) && h > 0 ? `${Math.round(h)} cm` : null;
  const age = computeAgeYears(player?.dateOfBirth);
  const ageLabel = age != null ? `${age} yrs` : null;
  const parts = [heightLabel, ageLabel].filter(Boolean) as string[];
  return { heightLabel, ageLabel, line: parts.length ? parts.join(' · ') : null };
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
