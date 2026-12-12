import React, { useEffect, useId, useState } from 'react';
import { motion } from 'framer-motion';
import { TeamLogo } from '../../components/broadcast/TeamLogo.js';
import {
  SHIELD_COLORS,
  STARTING_SIX_COLORS,
  computeAgeYears,
  fitSurnameSize,
  formatJersey,
  formatPhysicalInfo,
  formatShieldPositionLabel,
  isRtlText,
  readableAccentOnDark,
  splitDisplayName,
  surnameOf,
  type StartingSixCardInfo,
  type StartingSixCourtStyle,
  type StartingSixPlateShape,
} from './startingSixModel.js';

/**
 * Shared broadcast primitives used by STARTING_SIX_COURT, TEAM_ROSTER_GRID and
 * TEAM_SQUAD_PROFILES so the line-up graphics share one design language.
 */

export const FallbackAvatar: React.FC<{
  name?: string | null;
  size: number;
  color?: string;
  textColor?: string;
  photo?: string | null;
  style?: React.CSSProperties;
}> = ({ name, size, color = 'rgba(255,255,255,0.08)', textColor = '#fff', photo, style }) => {
  const [broken, setBroken] = React.useState(false);
  React.useEffect(() => { setBroken(false); }, [photo]);
  const initials = (String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('')) || '?';
  if (photo && !broken) {
    return (
      <img
        src={photo}
        alt=""
        loading="eager"
        decoding="async"
        onError={() => setBroken(true)}
        style={{ width: size, height: size, objectFit: 'cover', background: '#111827', ...style }}
      />
    );
  }
  return (
    <div style={{ width: size, height: size, background: color, color: textColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: Math.round(size * 0.34), fontWeight: 800, ...style }}>
      {initials}
    </div>
  );
};

export const SlantedPlate: React.FC<{
  shape?: StartingSixPlateShape;
  skew?: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
  innerStyle?: React.CSSProperties;
}> = ({ shape = 'slanted', skew = -8, children, style, innerStyle }) => {
  if (shape === 'square') {
    return <div style={{ ...style }}><div style={innerStyle}>{children}</div></div>;
  }
  return (
    <div style={{ transform: `skewX(${skew}deg)`, transformOrigin: 'center', ...style }}>
      <div style={{ transform: `skewX(${-skew}deg)`, ...innerStyle }}>{children}</div>
    </div>
  );
};

export const PlayerPortrait: React.FC<{
  player?: any;
  size?: number;
  ringColor?: string;
  ringWidth?: number;
  accent?: string;
  style?: React.CSSProperties;
}> = ({ player, size = 120, ringColor = STARTING_SIX_COLORS.ring, ringWidth = 4, accent = 'var(--team-a)', style }) => {
  const photo = player?.photoUrl || player?.thumbUrl || player?.photo || player?.image || null;
  const inner = Math.max(8, size - ringWidth * 2);
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        padding: ringWidth,
        background: ringColor,
        boxShadow: '0 16px 34px rgba(0,0,0,0.48), 0 0 0 1px rgba(0,0,0,0.18)',
        overflow: 'hidden',
        flex: '0 0 auto',
        ...style,
      }}
    >
      <FallbackAvatar
        photo={photo}
        name={player?.name}
        size={inner}
        color="rgba(255,255,255,0.10)"
        textColor="#fff"
        style={{ width: '100%', height: '100%', borderRadius: '50%', background: accent }}
      />
    </div>
  );
};

export const NamePlate: React.FC<{
  player?: any;
  pos?: number;
  position?: string | null;
  accent?: string;
  shape?: StartingSixPlateShape;
  width?: number;
  showPosition?: boolean;
  nameMode?: 'surname' | 'full';
  style?: React.CSSProperties;
}> = ({ player, pos, position, accent = 'var(--team-a)', shape = 'slanted', width = 258, showPosition = true, nameMode = 'surname', style }) => {
  const full = String(player?.name || '').trim();
  const surname = nameMode === 'full' && full ? full : (surnameOf(player?.name) || (pos ? `PLAYER ${pos}` : 'PLAYER'));
  const fontSize = fitSurnameSize(surname, nameMode === 'full' ? 26 : 30);
  const jersey = formatJersey(player?.jerseyNumber ?? player?.number);
  const posLabel = String(position || (pos ? `P${pos}` : '')).trim().toUpperCase();
  return (
    <SlantedPlate
      shape={shape}
      style={{
        width,
        background: STARTING_SIX_COLORS.plate,
        borderRadius: shape === 'square' ? 5 : 2,
        boxShadow: '0 18px 32px rgba(0,0,0,0.42), 0 2px 0 rgba(255,255,255,0.35) inset',
        ...style,
      }}
    >
      <div style={{ display: 'grid', gridTemplateColumns: '46px minmax(0, 1fr) auto', alignItems: 'center', gap: 8, height: 56, padding: '0 12px 0 10px' }}>
        <span style={{ color: accent, fontSize: 30, fontWeight: 900, fontStyle: 'italic', lineHeight: 1, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>{jersey}</span>
        <span
          title={player?.name || surname}
          style={{ color: STARTING_SIX_COLORS.plateText, fontSize, fontWeight: 900, fontStyle: 'italic', textTransform: 'uppercase', lineHeight: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', letterSpacing: '-0.01em' }}
        >
          {surname}
        </span>
        {showPosition && posLabel ? (
          <span style={{ color: STARTING_SIX_COLORS.plateMuted, fontSize: 13, fontWeight: 700, letterSpacing: '0.08em', lineHeight: 1 }}>{posLabel}</span>
        ) : null}
      </div>
    </SlantedPlate>
  );
};

export const CoachCard: React.FC<{
  name?: string | null;
  photo?: string | null;
  accent?: string;
  label?: string;
  compact?: boolean;
}> = ({ name, photo, accent = 'var(--team-a)', label = 'HEAD COACH', compact = false }) => {
  if (!String(name || '').trim()) return null;
  const size = compact ? 72 : 98;
  const labelColor = readableAccentOnDark(accent);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: compact ? 14 : 18,
        padding: compact ? '11px 16px' : '15px 18px',
        minWidth: 0,
        background: 'rgba(10, 14, 22, 0.66)',
        border: '1px solid rgba(255,255,255,0.10)',
        borderLeft: `6px solid ${labelColor}`,
        boxShadow: '0 14px 30px rgba(0,0,0,0.35)',
        backdropFilter: 'blur(8px)',
      }}
    >
      <PlayerPortrait
        player={{ name, photoUrl: photo, thumbUrl: photo }}
        size={size}
        ringColor={labelColor}
        ringWidth={3}
      />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: compact ? 13 : 15, letterSpacing: '0.24em', color: labelColor, fontWeight: 700, textTransform: 'uppercase' }}>{label}</div>
        <div style={{ fontSize: compact ? 27 : 35, fontWeight: 800, textTransform: 'uppercase', lineHeight: 1.05, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: compact ? 300 : 350 }}>
          {name}
        </div>
      </div>
    </div>
  );
};

export const LiberoCard: React.FC<{
  player?: any;
  accent?: string;
}> = ({ player, accent = 'var(--team-a)' }) => {
  if (!player) return null;
  const surname = surnameOf(player?.name) || 'LIBERO';
  const labelColor = readableAccentOnDark(accent);
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '38px 54px minmax(0, 1fr)',
        alignItems: 'center',
        gap: 12,
        padding: '8px 14px',
        background: 'rgba(10, 14, 22, 0.58)',
        border: '1px solid rgba(255,255,255,0.09)',
        borderLeft: `6px solid ${labelColor}`,
      }}
    >
      <div style={{ width: 38, height: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', background: labelColor, color: '#081018', fontSize: 25, fontWeight: 900, fontStyle: 'italic', lineHeight: 1 }}>L</div>
      <PlayerPortrait player={player} size={54} ringColor={labelColor} ringWidth={3} />
      <div style={{ minWidth: 0 }}>
        <div title={player?.name || surname} style={{ fontSize: 26, fontWeight: 800, textTransform: 'uppercase', lineHeight: 1.05, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{surname}</div>
        <div style={{ fontSize: 12, letterSpacing: '0.22em', color: labelColor, fontWeight: 700 }}>LIBERO</div>
      </div>
    </div>
  );
};

type Surface = { base: string; planks: string; seam: string; line: string; vignette: string };

export const COURT_SURFACES: Record<StartingSixCourtStyle, Surface> = {
  wood: {
    base: 'linear-gradient(180deg, #c99a63 0%, #b5824b 42%, #966334 100%)',
    planks: [
      'repeating-linear-gradient(0deg, rgba(255,255,255,0.055) 0 2px, transparent 2px 30px)',
      'repeating-linear-gradient(90deg, rgba(74,42,16,0.24) 0 2px, transparent 2px 96px)',
      'repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0 48px, rgba(0,0,0,0.035) 48px 96px)',
    ].join(', '),
    seam: 'rgba(74,42,16,0.20)',
    line: 'rgba(255,255,255,0.94)',
    vignette: 'radial-gradient(ellipse at 50% 44%, transparent 38%, rgba(23,12,4,0.58) 100%)',
  },
  blue: {
    base: 'linear-gradient(180deg, #1e5fa8 0%, #164b86 48%, #0d3260 100%)',
    planks: [
      'repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0 2px, transparent 2px 120px)',
      'repeating-linear-gradient(0deg, rgba(0,0,0,0.045) 0 2px, transparent 2px 60px)',
    ].join(', '),
    seam: 'rgba(255,255,255,0.10)',
    line: 'rgba(255,255,255,0.92)',
    vignette: 'radial-gradient(ellipse at 50% 44%, transparent 40%, rgba(2,11,26,0.62) 100%)',
  },
  glass: {
    base: 'linear-gradient(135deg, #0b1220 0%, #111c31 52%, #070b14 100%)',
    planks: [
      'repeating-linear-gradient(90deg, rgba(148,163,184,0.09) 0 1px, transparent 1px 96px)',
      'repeating-linear-gradient(0deg, rgba(148,163,184,0.07) 0 1px, transparent 1px 96px)',
      'radial-gradient(circle at 50% 38%, rgba(56,189,248,0.12), transparent 62%)',
    ].join(', '),
    seam: 'rgba(148,163,184,0.14)',
    line: 'rgba(186,230,253,0.82)',
    vignette: 'radial-gradient(ellipse at 50% 44%, transparent 35%, rgba(0,0,0,0.72) 100%)',
  },
};

export const WoodCourt: React.FC<{
  variant?: StartingSixCourtStyle;
  accent?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ variant = 'wood', accent = 'var(--team-a)', children, style }) => {
  const surface = COURT_SURFACES[variant] || COURT_SURFACES.wood;
  const inner = { left: '4%', right: '4%', top: '8.5%', bottom: '8.5%' } as const;
  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: surface.base,
        boxShadow: 'inset 0 0 130px rgba(0,0,0,0.55), 0 34px 70px rgba(0,0,0,0.48)',
        ...style,
      }}
    >
      <div style={{ position: 'absolute', inset: 0, backgroundImage: surface.planks, opacity: 0.9 }} />
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(255,255,255,0.10), transparent 24%)` }} />
      <div style={{ position: 'absolute', inset: 0, background: surface.vignette }} />

      {/* Outer court rectangle + the single line that separates front and back rows. */}
      <div style={{ position: 'absolute', ...inner, border: `3px solid ${surface.line}`, boxShadow: `0 0 18px ${surface.line}22` }} />
      <div style={{ position: 'absolute', left: inner.left, right: inner.right, top: '50%', height: 3, background: surface.line, boxShadow: `0 0 16px ${surface.line}33` }} />
      <div style={{ position: 'absolute', left: inner.left, right: inner.right, top: '50%', height: 16, transform: 'translateY(-50%)', background: `linear-gradient(180deg, transparent, ${surface.seam}, transparent)`, opacity: 0.7 }} />

      <div style={{ position: 'absolute', left: 20, top: 18, width: 6, height: 54, background: accent, opacity: 0.9 }} />
      {children}
    </div>
  );
};

/** Header logo plate: white slanted plate with the team mark. */
export const TeamLogoPlate: React.FC<{
  team?: any;
  shape?: StartingSixPlateShape;
  size?: number;
  accent?: string;
  background?: string;
}> = ({ team, shape = 'slanted', size = 86, accent = 'var(--team-a)', background = '#ffffff' }) => (
  <SlantedPlate
    shape={shape}
    style={{
      width: size + 56,
      height: size + 28,
      background,
      borderRadius: shape === 'square' ? 6 : 2,
      boxShadow: '0 18px 38px rgba(0,0,0,0.45)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flex: '0 0 auto',
    }}
    innerStyle={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}
  >
    <TeamLogo
      src={String(team?.logoUrl || '') || null}
      name={team?.name || team?.shortName || 'TEAM'}
      shortName={team?.shortName || team?.name || 'TEAM'}
      color={accent}
      textColor="#081018"
      size={size}
      style={{ borderRadius: 4 }}
    />
  </SlantedPlate>
);

/* ── Stage 62: Shield-card Starting Six primitives ────────────────────────────────────────────── */

const SHIELD_EASE = [0.22, 1, 0.36, 1] as const;

/** Outer shield path in a 240×300 coordinate space: flat shoulders, raised center notch, pointed bottom. */
/**
 * Shield shape (spec): viewBox 0 0 100 118
 * M12 8 L36 8 Q40 8 41 4 Q42 0 50 0 Q58 0 59 4 Q60 8 64 8 L88 8 L100 20 L100 82 L50 118 L0 82 L0 20 Z
 * Scaled to the card's 240-wide coordinate space (x2.4) and placed with the
 * shield top at y=24 so the notch peak (~y=4.8) can break out above the card.
 */
export const SHIELD_OUTER_PATH =
  'M 28.8 43.2 L 86.4 43.2 Q 96 43.2 98.4 33.6 Q 100.8 24 120 24 Q 139.2 24 141.6 33.6 Q 144 43.2 153.6 43.2 L 211.2 43.2 L 240 72 L 240 220.8 L 120 307.2 L 0 220.8 L 0 72 Z';

/** Inner clip path inset inside the 5px shield border. */
export const SHIELD_INNER_PATH =
  'M 33 47 L 88 47 Q 97 47 100 38 Q 103 29 120 29 Q 137 29 140 38 Q 143 47 152 47 L 207 47 L 234 74 L 234 217 L 120 300 L 6 217 L 6 74 Z';

/** Breakout clip path: allows transparent cutouts to rise above the shield top while clipping sides/bottom. */
export const SHIELD_BREAKOUT_PATH =
  'M 6 -70 L 234 -70 L 234 217 L 120 300 L 6 217 Z';

type PhotoAlphaState = 'none' | 'loading' | 'alpha' | 'opaque' | 'error';

/**
 * Inspect top edge/corner alpha of a loaded player photo so PNG/WebP cutouts
 * break out above the shield top while ordinary opaque photos clip smoothly inside.
 */
function useImageAlpha(src?: string | null): PhotoAlphaState {
  const [state, setState] = useState<PhotoAlphaState>(src ? 'loading' : 'none');

  useEffect(() => {
    if (!src) { setState('none'); return; }
    let cancelled = false;
    setState('loading');
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d');
        if (!ctx) { setState('opaque'); return; }
        ctx.clearRect(0, 0, 32, 32);
        ctx.drawImage(img, 0, 0, 32, 32);
        const data = ctx.getImageData(0, 0, 32, 32).data;
        const samplePoints = [
          [0, 0], [31, 0], [15, 0], [4, 2], [27, 2], [0, 8], [31, 8], [2, 14], [29, 14],
        ];
        const hasAlpha = samplePoints.some(([x, y]) => data[(y * 32 + x) * 4 + 3] < 245);
        setState(hasAlpha ? 'alpha' : 'opaque');
      } catch {
        // Cross-origin without CORS headers: keep safely inside shield.
        setState('opaque');
      }
    };
    img.onerror = () => { if (!cancelled) setState('error'); };
    img.src = src;
    return () => { cancelled = true; };
  }, [src]);

  return state;
}

const CrownBadge: React.FC<{ scale?: number; gradId: string }> = ({ scale = 1, gradId }) => (
  <div
    data-testid="captain-badge"
    style={{
      position: 'absolute',
      left: Math.round(-12 * scale),
      top: Math.round(-2 * scale),
      zIndex: 12,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      pointerEvents: 'none',
      transform: 'rotate(-6deg)',
      filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.65))',
      width: '34%',
    }}
  >
    <svg width={Math.round(32 * scale)} height={Math.round(20 * scale)} viewBox="0 0 34 22" style={{ marginBottom: Math.round(-2 * scale) }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff3a3" />
          <stop offset="50%" stopColor="#e6c43a" />
          <stop offset="100%" stopColor="#b8921a" />
        </linearGradient>
      </defs>
      <path d="M3 19 L1 6 L10 12 L17 2 L24 12 L33 6 L31 19 Z" fill={`url(#${gradId})`} stroke="#fff7c2" strokeWidth="1" strokeLinejoin="round" />
      <circle cx="17" cy="2" r="1.6" fill="#fff7c2" />
      <circle cx="1" cy="6" r="1.4" fill="#fff7c2" />
      <circle cx="33" cy="6" r="1.4" fill="#fff7c2" />
    </svg>
    <div
      style={{
        background: 'linear-gradient(135deg, #243044 0%, #0a101a 100%)',
        border: `${Math.max(1.2, 1.6 * scale)}px solid #e6c43a`,
        borderRadius: Math.round(6 * scale),
        padding: `${Math.round(2 * scale)}px ${Math.round(8 * scale)}px`,
        color: '#f5e27a',
        fontSize: Math.max(8, Math.round(10 * scale)),
        fontWeight: 900,
        letterSpacing: '0.08em',
        lineHeight: 1.05,
        textTransform: 'uppercase',
        whiteSpace: 'nowrap',
      }}
    >
      CAPTAIN
    </div>
  </div>
);

export const ShieldPlayerCard: React.FC<{
  player?: any;
  pos?: number | null;
  isLibero?: boolean;
  isDefensiveSpecialist?: boolean;
  accent?: string;
  teamColor?: string;
  teamLogoUrl?: string | null;
  teamName?: string | null;
  showLogo?: boolean;
  showPhoto?: boolean;
  showCaptainBadge?: boolean;
  cardInfo?: StartingSixCardInfo;
  scale?: number;
  animate?: boolean;
  delay?: number;
  exitDelay?: number;
  duration?: number;
  fontFamily?: string;
  playerNameFontFamily?: string;
  testId?: string;
}> = ({
  player,
  pos = null,
  isLibero = false,
  isDefensiveSpecialist = false,
  accent = SHIELD_COLORS.accentGreen,
  teamColor,
  teamLogoUrl,
  teamName,
  showLogo = true,
  showPhoto = true,
  showCaptainBadge = true,
  cardInfo = 'none',
  scale = 1,
  animate = false,
  delay = 0,
  exitDelay = 0,
  duration = 0.48,
  fontFamily = '"Barlow Condensed", Inter, sans-serif',
  playerNameFontFamily,
  testId = 'starting-six-player',
}) => {
  const uid = useId().replace(/:/g, '');
  const W = Math.round(240 * scale);
  const H = Math.round(300 * scale);
  const breakoutTop = Math.round(52 * scale);

  const photo = showPhoto ? (player?.photoUrl || player?.thumbUrl || player?.photo || player?.image || null) : null;
  const alphaState = useImageAlpha(photo);
  const isTransparentCutout = alphaState === 'alpha';
  const hasUsablePhoto = !!photo && alphaState !== 'error';

  const isCaptain = !!player?.isCaptain && showCaptainBadge !== false;
  const borderAccent = isCaptain ? SHIELD_COLORS.captainGold : accent;
  const glowColor = isCaptain ? 'rgba(230, 196, 58, 0.55)' : 'rgba(47, 191, 98, 0.55)';

  const rawName = String(player?.name || player?.displayName || '').trim() || (pos ? `Player ${pos}` : 'Player');
  const { firstName, surname } = splitDisplayName(rawName);
  const localName = String(player?.localName || '').trim();
  const localIsRtl = isRtlText(localName);
  const jersey = formatJersey(player?.jerseyNumber ?? player?.number);

  const posLabel = formatShieldPositionLabel(pos, player?.position, { isLibero, isDefensiveSpecialist });
  const nameFont = playerNameFontFamily || fontFamily;
  const surnameFontSize = Math.max(11, Math.round(fitSurnameSize(surname || rawName, 21, 13) * scale));
  const firstFontSize = Math.max(9, Math.round(12 * scale));
  const localFontSize = Math.max(10, Math.round(fitSurnameSize(localName || 'X', 17, 11) * scale));

  // Card info block: season -> physical fallback -> none
  const season = player?.seasonStats || null;
  const hasSeason = cardInfo === 'season' && season && (
    season.points != null || season.attackPoints != null || season.kills != null || season.aces != null || season.blocks != null
  );
  const physical = formatPhysicalInfo(player);
  const showSeasonBlock = hasSeason;
  const showPhysicalBlock = !showSeasonBlock && (cardInfo === 'physical' || cardInfo === 'season') && !!physical.line;

  const initials = (rawName.split(/\s+/).filter(Boolean).slice(0, 2).map((s: string) => s[0]?.toUpperCase()).join('')) || '?';
  const ringColor = teamColor || borderAccent;
  const logoSrc = teamLogoUrl || null;
  const posFontSize = Math.max(9, Math.round((posLabel.length > 18 ? 11.2 : 12.8) * scale));

  const borderStrokeId = `shield-border-${uid}`;
  const fillGradId = `shield-fill-${uid}`;
  const innerClipId = `shield-inner-${uid}`;
  const breakoutClipId = `shield-breakout-${uid}`;
  const photoFadeId = `shield-photo-fade-${uid}`;
  const photoTopFadeId = `shield-photo-topfade-${uid}`;
  const crownGradId = `shield-crown-${uid}`;

  return (
    <motion.div
      data-testid={testId}
      data-pos={pos ? `P${pos}` : (isLibero ? 'LIBERO' : 'DS')}
      data-captain={isCaptain ? 'true' : 'false'}
      data-photo-mode={hasUsablePhoto ? (isTransparentCutout ? 'transparent' : 'opaque') : 'fallback'}
      initial={animate ? { opacity: 0, y: 28 * scale, scale: 0.95 } : { opacity: 1, y: 0, scale: 1 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={animate ? { opacity: 0, y: 24 * scale, scale: 0.96, transition: { duration: duration * 0.65, delay: exitDelay, ease: SHIELD_EASE } } : undefined}
      transition={{ duration, delay, ease: SHIELD_EASE }}
      style={{
        position: 'relative',
        width: W,
        height: H,
        flex: '0 0 auto',
        fontFamily,
        userSelect: 'none',
      }}
    >
      {/* Captain crown badge */}
      {isCaptain ? <CrownBadge scale={scale} gradId={crownGradId} /> : null}

      {/* Main SVG shield body, border, glow pulse, and clipped/breakout portrait */}
      <svg
        width={W}
        height={H + breakoutTop}
        viewBox="0 -52 240 352"
        style={{
          position: 'absolute',
          left: 0,
          top: -breakoutTop,
          overflow: 'visible',
          filter: `drop-shadow(0 ${Math.round(14 * scale)}px ${Math.round(24 * scale)}px rgba(0,0,0,0.65))`,
        }}
      >
        <defs>
          <linearGradient id={fillGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SHIELD_COLORS.cardTop} />
            <stop offset="55%" stopColor={SHIELD_COLORS.cardMid} />
            <stop offset="100%" stopColor={SHIELD_COLORS.cardBottom} />
          </linearGradient>
          {isCaptain ? (
            <linearGradient id={borderStrokeId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="45%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#ca8a04" />
            </linearGradient>
          ) : (
            <linearGradient id={borderStrokeId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={borderAccent} />
              <stop offset="100%" stopColor={borderAccent} stopOpacity="0.88" />
            </linearGradient>
          )}
          <clipPath id={innerClipId}>
            <path d={SHIELD_INNER_PATH} />
          </clipPath>
          <clipPath id={breakoutClipId}>
            <path d={SHIELD_BREAKOUT_PATH} />
          </clipPath>
          <linearGradient id={photoFadeId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#092d3b" stopOpacity="0" />
            <stop offset="66%" stopColor="#092d3b" stopOpacity="0.12" />
            <stop offset="88%" stopColor="#092d3b" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#092d3b" stopOpacity="1" />
          </linearGradient>
          <linearGradient id={photoTopFadeId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0b4a56" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#0b4a56" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Outer glow aura + single glow pulse on entrance */}
        <motion.path
          d={SHIELD_OUTER_PATH}
          fill="none"
          stroke={glowColor}
          strokeWidth="9"
          initial={{ opacity: 0.4 }}
          animate={animate ? { opacity: [0.35, 0.95, 0.45] } : { opacity: 0.45 }}
          transition={animate ? { duration: 1.0, delay: delay + duration * 0.65, times: [0, 0.45, 1] } : { duration: 0 }}
          style={{ filter: `blur(${Math.max(4, Math.round(6 * scale))}px)` }}
        />

        {/* Shield background gradient fill */}
        <path d={SHIELD_OUTER_PATH} fill={`url(#${fillGradId})`} />

        {/* Subtle inner highlight rim */}
        <path d={SHIELD_INNER_PATH} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="1" />

        {/* Portrait layer: breakout for transparent PNG/WebP, inner-clipped + soft fade for opaque, silhouette/initials when missing */}
        {hasUsablePhoto && isTransparentCutout ? (
          <g clipPath={`url(#${breakoutClipId})`}>
            <image
              href={photo!}
              x="28"
              y="-50"
              width="184"
              height="205"
              preserveAspectRatio="xMidYMin meet"
            />
            <rect x="8" y="88" width="224" height="72" fill={`url(#${photoFadeId})`} />
          </g>
        ) : hasUsablePhoto ? (
          <g clipPath={`url(#${innerClipId})`}>
            <image
              href={photo!}
              x="12"
              y="8"
              width="216"
              height="152"
              preserveAspectRatio="xMidYMin slice"
            />
            {/* Soft top + bottom fade so opaque photos blend cleanly inside the shield */}
            <rect x="8" y="8" width="224" height="154" fill={`url(#${photoFadeId})`} />
            <rect x="8" y="8" width="224" height="24" fill={`url(#${photoTopFadeId})`} />
          </g>
        ) : (
          <g clipPath={`url(#${innerClipId})`}>
            {/* Silhouette + initials avatar inside shield */}
            <circle cx="120" cy="70" r="46" fill="rgba(255,255,255,0.06)" />
            <circle cx="120" cy="58" r="22" fill="rgba(255,255,255,0.18)" />
            <path d="M68 148c6-34 26-50 52-50s46 16 52 50z" fill="rgba(255,255,255,0.14)" />
            <text
              x="120"
              y="66"
              textAnchor="middle"
              fill="rgba(255,255,255,0.72)"
              fontSize="19"
              fontWeight="800"
              fontFamily={fontFamily}
            >
              {initials}
            </text>
            <rect x="8" y="96" width="224" height="58" fill={`url(#${photoFadeId})`} />
          </g>
        )}

        {/* Glowing shield border (4.5px stroke) */}
        <path
          d={SHIELD_OUTER_PATH}
          fill="none"
          stroke={`url(#${borderStrokeId})`}
          strokeWidth="5"
          strokeLinejoin="round"
        />

        {/* Single gold shimmer sweep on the captain card */}
        {isCaptain && animate ? (
          <g clipPath={`url(#${innerClipId})`}>
            <motion.rect
              x="-140"
              y="-20"
              width="90"
              height="340"
              fill="rgba(254, 240, 138, 0.22)"
              transform="skewX(-22)"
              initial={{ x: -160, opacity: 0 }}
              animate={{ x: [ -160, 320 ], opacity: [0, 0.9, 0] }}
              transition={{ duration: 0.9, delay: delay + duration + 0.15, ease: 'easeInOut' }}
            />
          </g>
        ) : null}
      </svg>

      {/* Card foreground text/logo content (positioned inside the 240x300 shield body) */}
      <div
        style={{
          position: 'relative',
          zIndex: 4,
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingTop: Math.round(92 * scale),
          paddingLeft: Math.round(16 * scale),
          paddingRight: Math.round(16 * scale),
          paddingBottom: Math.round(20 * scale),
          boxSizing: 'border-box',
          textAlign: 'center',
        }}
      >
        {/* Team logo (left) + large bold white jersey number */}
        <div
          style={{
            width: '100%',
            display: 'grid',
            gridTemplateColumns: `${Math.round(42 * scale)}px minmax(0, 1fr) ${Math.round(42 * scale)}px`,
            alignItems: 'center',
            minHeight: Math.round(42 * scale),
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start' }}>
            {showLogo ? (
              <div
                style={{
                  width: Math.round(36 * scale),
                  height: Math.round(36 * scale),
                  borderRadius: '50%',
                  padding: Math.max(1.5, Math.round(2 * scale)),
                  background: 'rgba(6, 20, 34, 0.85)',
                  border: `${Math.max(1.5, Math.round(2 * scale))}px solid ${ringColor}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  boxShadow: '0 4px 10px rgba(0,0,0,0.45)',
                }}
              >
                <TeamLogo
                  src={logoSrc}
                  name={teamName || 'TEAM'}
                  shortName={teamName || 'TEAM'}
                  color={ringColor}
                  textColor="#fff"
                  size={Math.round(30 * scale)}
                  style={{ borderRadius: '50%' }}
                />
              </div>
            ) : null}
          </div>
          <div
            data-testid="shield-jersey"
            className="tabular-score"
            style={{
              fontSize: Math.max(18, Math.round(40 * scale)),
              fontWeight: 900,
              lineHeight: 0.9,
              color: '#ffffff',
              textShadow: '0 2px 12px rgba(0,0,0,0.9)',
              letterSpacing: '-0.02em',
            }}
          >
            {jersey}
          </div>
          <div />
        </div>

        {/* Player name: optional localName above English first name + bold uppercase surname */}
        <div
          style={{
            marginTop: Math.round(4 * scale),
            width: '100%',
            minHeight: Math.round(42 * scale),
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: Math.round(1 * scale),
          }}
        >
          {localName ? (
            <div
              data-testid="shield-local-name"
              dir={localIsRtl ? 'rtl' : 'auto'}
              style={{
                unicodeBidi: 'plaintext',
                fontSize: localFontSize,
                fontWeight: 800,
                lineHeight: 1.08,
                color: '#ffffff',
                maxWidth: '100%',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                textShadow: '0 1px 6px rgba(0,0,0,0.8)',
              }}
            >
              {localName}
            </div>
          ) : null}
          {firstName ? (
            <div
              style={{
                fontSize: firstFontSize,
                fontWeight: 600,
                lineHeight: 1.05,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: SHIELD_COLORS.muted,
                maxWidth: '100%',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {firstName}
            </div>
          ) : null}
          <div
            data-testid="shield-surname"
            title={rawName}
            style={{
              fontFamily: nameFont,
              fontSize: surnameFontSize,
              fontWeight: 900,
              lineHeight: 1.0,
              letterSpacing: '0.01em',
              textTransform: 'uppercase',
              color: '#ffffff',
              maxWidth: '100%',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              wordBreak: 'break-word',
            }}
          >
            {surname || rawName}
          </div>
        </div>

        {/* Thin divider */}
        <div
          style={{
            width: Math.round(168 * scale),
            height: 1,
            marginTop: Math.round(5 * scale),
            marginBottom: Math.round(5 * scale),
            background: `linear-gradient(90deg, transparent, ${isCaptain ? 'rgba(250,204,21,0.55)' : 'rgba(255,255,255,0.34)'}, transparent)`,
            flexShrink: 0,
          }}
        />

        {/* Info block: none | physical | season */}
        <div
          data-testid="shield-info-block"
          style={{
            flex: 1,
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 0,
          }}
        >
          {showSeasonBlock ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: Math.round(14 * scale),
                width: '100%',
              }}
            >
              <div style={{ textAlign: 'center', lineHeight: 0.95 }}>
                <div style={{ fontSize: Math.max(8, Math.round(10 * scale)), fontWeight: 700, color: SHIELD_COLORS.muted, letterSpacing: '0.08em', textTransform: 'uppercase' }}>POINTS</div>
                <div className="tabular-score" style={{ fontSize: Math.max(15, Math.round(28 * scale)), fontWeight: 900, color: '#ffffff' }}>
                  {Number(season.points ?? (Number(season.attackPoints ?? season.kills ?? 0) + Number(season.aces ?? 0) + Number(season.blocks ?? 0)))}
                </div>
              </div>
              <div style={{ textAlign: 'left', fontSize: Math.max(8.5, Math.round(11.5 * scale)), fontWeight: 700, lineHeight: 1.22, color: '#e2e8f0' }}>
                <div>{Number(season.attackPoints ?? season.kills ?? 0)} Attack pts</div>
                <div>{Number(season.blocks ?? 0)} Blocks</div>
                <div>{Number(season.aces ?? 0)} Aces</div>
              </div>
            </div>
          ) : showPhysicalBlock ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: Math.round(10 * scale),
                fontSize: Math.max(9.5, Math.round(14 * scale)),
                fontWeight: 800,
                letterSpacing: '0.06em',
                color: '#e2e8f0',
                textTransform: 'uppercase',
              }}
            >
              {physical.heightLabel ? <span>{physical.heightLabel}</span> : null}
              {physical.heightLabel && physical.ageLabel ? <span style={{ opacity: 0.5 }}>•</span> : null}
              {physical.ageLabel ? <span>{physical.ageLabel}</span> : null}
            </div>
          ) : null}
        </div>

        {/* Position label at the bottom point of the shield (always shown) */}
        <div
          data-testid="shield-position"
          style={{
            marginTop: 'auto',
            fontSize: posFontSize,
            fontWeight: 800,
            letterSpacing: '0.04em',
            color: isCaptain ? '#fef08a' : '#f8fafc',
            lineHeight: 1.1,
            maxWidth: Math.round(170 * scale),
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {posLabel}
        </div>
      </div>
    </motion.div>
  );
};

export const ShieldCoachChip: React.FC<{
  name?: string | null;
  photo?: string | null;
  accent?: string;
  label?: string;
}> = ({ name, photo, accent = SHIELD_COLORS.accentGreen, label = 'HEAD COACH' }) => {
  if (!String(name || '').trim()) return null;
  return (
    <div
      data-testid="starting-six-coach"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: '6px 14px 6px 8px',
        borderRadius: 999,
        background: 'rgba(5, 24, 36, 0.84)',
        border: `1.5px solid ${accent}66`,
        boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
        maxWidth: 320,
      }}
    >
      <FallbackAvatar
        photo={photo}
        name={name}
        size={34}
        color={`${accent}33`}
        textColor="#fff"
        style={{ borderRadius: '50%', border: `1.5px solid ${accent}` }}
      />
      <div style={{ minWidth: 0, textAlign: 'left' }}>
        <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.16em', color: accent, lineHeight: 1 }}>{label}</div>
        <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {name}
        </div>
      </div>
    </div>
  );
};

/**
 * Perspective court + overhead net band with posts, glowing attack line, and glowing end line.
 */
export const ShieldCourtBackdrop: React.FC<{
  accent?: string;
  animate?: boolean;
  netDuration?: number;
  netExitDelay?: number;
  showNet?: boolean;
}> = ({
  accent = SHIELD_COLORS.accentGreen,
  animate = false,
  netDuration = 0.42,
  netExitDelay = 0.25,
  showNet = true,
}) => {
  const uid = useId().replace(/:/g, '');
  const meshId = `net-mesh-${uid}`;
  const glowId = `court-glow-${uid}`;
  const floorId = `court-floor-${uid}`;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      >
        <defs>
          <linearGradient id={floorId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(9,79,107,0.42)" />
            <stop offset="100%" stopColor="rgba(9,79,107,0.28)" />
          </linearGradient>
          <pattern id={meshId} width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke={SHIELD_COLORS.netMesh} strokeWidth="1" />
          </pattern>
          <filter id={glowId} x="-10%" y="-120%" width="120%" height="340%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id={`post-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={SHIELD_COLORS.postDark} />
            <stop offset="45%" stopColor={SHIELD_COLORS.postLight} />
            <stop offset="100%" stopColor={SHIELD_COLORS.postDark} />
          </linearGradient>
        </defs>

        {/* Court floor: only down to end line (y 728). Below is plain background. */}
        <rect x="448" y="320" width="1024" height="408" rx="2" fill={`url(#${floorId})`} />
        <rect x="448" y="320" width="1024" height="408" rx="2" fill="rgba(9,79,107,0.35)" />

        {/* Court boundary / lines */}
        <g filter={`url(#${glowId})`}>
          <line x1="448" y1="416" x2="1472" y2="416" stroke={SHIELD_COLORS.courtLine} strokeWidth="3" data-testid="court-attack-line" />
          <line x1="448" y1="728" x2="1472" y2="728" stroke={SHIELD_COLORS.courtLine} strokeWidth="3" data-testid="court-end-line" />
        </g>
        {/* Crisp line cores */}
        <line x1="448" y1="416" x2="1472" y2="416" stroke={SHIELD_COLORS.courtLine} strokeWidth="2.5" opacity="0.95" />
        <line x1="448" y1="728" x2="1472" y2="728" stroke={SHIELD_COLORS.courtLine} strokeWidth="2.5" opacity="0.95" />
        {/* Side boundaries (subtle) */}
        <line x1="448" y1="320" x2="448" y2="728" stroke="rgba(120,200,225,0.22)" strokeWidth="2" />
        <line x1="1472" y1="320" x2="1472" y2="728" stroke="rgba(120,200,225,0.22)" strokeWidth="2" />

        {showNet ? (
          <motion.g
            data-testid="starting-six-net"
            initial={animate ? { opacity: 0, y: -18 } : { opacity: 1, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            exit={animate ? { opacity: 0, y: -18, transition: { duration: netDuration * 0.7, delay: netExitDelay, ease: SHIELD_EASE } } : undefined}
            transition={{ duration: netDuration, ease: SHIELD_EASE }}
          >
            {/* Net band behind upper part of front row: y 170 to 320 */}
            <rect x="448" y="170" width="1024" height="150" fill={SHIELD_COLORS.netFrame} opacity="0.92" />
            <rect x="448" y="170" width="1024" height="150" fill={`url(#${meshId})`} />
            {/* Top tape */}
            <rect x="448" y="170" width="1024" height="6" fill={SHIELD_COLORS.netTape} />
            <rect x="448" y="176" width="1024" height="2" fill={accent} opacity="0.35" />
            {/* Bottom net edge */}
            <rect x="448" y="317" width="1024" height="3" fill="rgba(207,233,242,0.55)" />

            {/* Net posts */}
            <g>
              <rect x="392" y="150" width="56" height="310" rx="18" fill={`url(#post-${uid})`} />
              <rect x="396" y="154" width="8" height="302" rx="4" fill={SHIELD_COLORS.postLight} opacity="0.45" />
              <rect x="392" y="150" width="56" height="310" rx="18" fill="none" stroke={SHIELD_COLORS.postLight} strokeWidth="1.5" opacity="0.55" />
            </g>
            <g>
              <rect x="1472" y="150" width="56" height="310" rx="18" fill={`url(#post-${uid})`} />
              <rect x="1476" y="154" width="8" height="302" rx="4" fill={SHIELD_COLORS.postLight} opacity="0.45" />
              <rect x="1472" y="150" width="56" height="310" rx="18" fill="none" stroke={SHIELD_COLORS.postLight} strokeWidth="1.5" opacity="0.55" />
            </g>
          </motion.g>
        ) : null}
      </svg>
    </div>
  );
};

/**
 * Landscape court with vertical center net for Both Starting Sixes (Stage 53 map + Stage 62 shield look).
 */
export const ShieldLandscapeCourtBackdrop: React.FC<{
  accentA?: string;
  accentB?: string;
  animate?: boolean;
  netDuration?: number;
}> = ({
  accentA = SHIELD_COLORS.accentGreen,
  accentB = SHIELD_COLORS.accentGreen,
  animate = false,
  netDuration = 0.42,
}) => {
  const uid = useId().replace(/:/g, '');
  const meshId = `lnet-mesh-${uid}`;
  const glowId = `lcourt-glow-${uid}`;
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <svg viewBox="0 0 1400 840" preserveAspectRatio="none" style={{ width: '100%', height: '100%', overflow: 'visible' }}>
        <defs>
          <linearGradient id={`lfloor-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={SHIELD_COLORS.courtFloorBottom} stopOpacity="0.92" />
            <stop offset="50%" stopColor={SHIELD_COLORS.courtFloorTop} stopOpacity="0.86" />
            <stop offset="100%" stopColor={SHIELD_COLORS.courtFloorBottom} stopOpacity="0.92" />
          </linearGradient>
          <pattern id={meshId} width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(224, 242, 254, 0.34)" strokeWidth="1" />
          </pattern>
          <filter id={glowId} x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Court rectangle */}
        <rect x="42" y="42" width="1316" height="756" rx="4" fill={`url(#lfloor-${uid})`} />
        {/* Subtle team-side washes */}
        <rect x="42" y="42" width="658" height="756" fill={accentA} opacity="0.04" />
        <rect x="700" y="42" width="658" height="756" fill={accentB} opacity="0.04" />

        {/* Glowing court outer box, end lines, and attack lines (33% & 67%) */}
        <g stroke={SHIELD_COLORS.courtLine} strokeWidth="3" fill="none" filter={`url(#${glowId})`} opacity="0.85">
          <rect x="42" y="42" width="1316" height="756" />
          <line x1="462" y1="42" x2="462" y2="798" data-testid="both-attack-line-left" />
          <line x1="938" y1="42" x2="938" y2="798" data-testid="both-attack-line-right" />
        </g>
      </svg>

      {/* Center vertical net band + top/bottom posts */}
      <motion.div
        data-testid="starting-six-net"
        initial={animate ? { opacity: 0, scaleY: 0.92 } : { opacity: 1, scaleY: 1 }}
        animate={{ opacity: 1, scaleY: 1 }}
        exit={animate ? { opacity: 0, scaleY: 0.92 } : undefined}
        transition={{ duration: netDuration, ease: SHIELD_EASE }}
        style={{ position: 'absolute', left: '50%', top: 10, bottom: 10, width: 42, transform: 'translateX(-50%)', transformOrigin: 'center' }}
      >
        <svg viewBox="0 0 42 820" preserveAspectRatio="none" style={{ width: '100%', height: '100%', overflow: 'visible' }}>
          <rect x="8" y="24" width="26" height="772" fill="rgba(4, 22, 34, 0.38)" />
          <rect x="8" y="24" width="26" height="772" fill={`url(#${meshId})`} />
          <rect x="18" y="24" width="6" height="772" fill="#f8fafc" />
          <circle cx="21" cy="20" r="11" fill="#2c6f85" stroke="#a5f3fc" strokeWidth="1.5" />
          <circle cx="21" cy="800" r="11" fill="#2c6f85" stroke="#a5f3fc" strokeWidth="1.5" />
        </svg>
      </motion.div>
    </div>
  );
};
