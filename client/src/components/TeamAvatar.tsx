import React from 'react';

type TeamLike = {
  name?: string | null;
  shortName?: string | null;
  logoUrl?: string | null;
  logoThumbUrl?: string | null;
  colorPrimary?: string | null;
};

function initials(name?: string | null, shortName?: string | null) {
  const src = (shortName || name || '?').trim();
  if (!src) return '?';
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 3).toUpperCase();
  return parts.slice(0, 3).map(p => p[0]).join('').toUpperCase();
}

export const TeamAvatar: React.FC<{
  team?: TeamLike | null;
  src?: string | null;
  name?: string | null;
  shortName?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | number;
  shape?: 'circle' | 'rounded';
  className?: string;
  showName?: boolean;
}> = ({ team, src, name, shortName, size = 'sm', shape = 'rounded', className = '', showName = false }) => {
  const [broken, setBroken] = React.useState(false);
  const resolvedSrc = src ?? team?.logoThumbUrl ?? team?.logoUrl ?? null;
  React.useEffect(() => { setBroken(false); }, [resolvedSrc]);
  const px = typeof size === 'number' ? size : ({ xs: 20, sm: 28, md: 40, lg: 64 } as const)[size];
  const label = name ?? team?.name ?? shortName ?? team?.shortName ?? 'Team';
  const short = shortName ?? team?.shortName ?? team?.name ?? label;
  const bg = team?.colorPrimary || 'var(--bg-surface-sunken, #374151)';
  const radius = shape === 'circle' ? '9999px' : `${Math.max(6, Math.round(px * 0.2))}px`;
  const showImage = !!resolvedSrc && !broken;
  const avatar = (
    <div
      data-testid="team-avatar"
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 font-semibold ${className}`}
      style={{ width: px, height: px, minWidth: px, minHeight: px, borderRadius: radius, background: showImage ? 'rgba(255,255,255,0.06)' : bg, color: '#fff' }}
      aria-label={label}
      title={label}
    >
      {showImage ? (
        <img
          src={resolvedSrc || undefined}
          alt={label}
          width={px}
          height={px}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      ) : (
        <span style={{ fontSize: Math.max(10, Math.round(px * 0.38)), lineHeight: 1 }}>{initials(label, short)}</span>
      )}
    </div>
  );
  if (!showName) return avatar;
  return <span className="inline-flex items-center gap-2 min-w-0">{avatar}<span className="truncate">{label}</span></span>;
};

export default TeamAvatar;
