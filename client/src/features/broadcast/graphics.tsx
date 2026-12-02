import React from 'react';
import { TeamLogo } from '../../components/broadcast/TeamLogo.js';
import {
  STARTING_SIX_COLORS,
  fitSurnameSize,
  formatJersey,
  readableAccentOnDark,
  surnameOf,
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
