import React from 'react';

export const TeamLogo: React.FC<{ src?: string | null; name?: string; shortName?: string; color?: string; textColor?: string; size?: number; className?: string; style?: React.CSSProperties; loading?: 'lazy' | 'eager'; }> = ({ src, name, shortName, color = 'var(--team-a)', textColor = '#fff', size = 84, className = '', style, loading = 'lazy' }) => {
  const [broken, setBroken] = React.useState(false);
  React.useEffect(() => { setBroken(false); }, [src]);
  const mono = (shortName || name || '?').trim().slice(0, 3).toUpperCase();
  const showImage = !!src && !broken;
  return (
    <div data-testid="team-avatar" className={`relative overflow-hidden flex items-center justify-center font-display font-bold ${className}`} style={{ width: size, height: size, minWidth: size, minHeight: size, borderRadius: Math.max(12, size * 0.18), background: showImage ? 'rgba(255,255,255,0.06)' : color, color: textColor, ...style }}>
      {showImage ? <img src={src || undefined} alt={name || ''} width={size} height={size} loading={loading} decoding="async" onError={() => setBroken(true)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <span style={{ fontSize: Math.max(10, size * 0.38), lineHeight: 1 }}>{mono}</span>}
    </div>
  );
};
