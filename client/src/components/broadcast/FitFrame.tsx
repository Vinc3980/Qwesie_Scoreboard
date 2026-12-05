import React, { useLayoutEffect, useRef, useState } from 'react';

type FitMode = 'none' | 'scale' | 'compact';

export function useFitBox({ enabled = true, minScale = 0.6, padding = 0 }: { enabled?: boolean; minScale?: number; padding?: number } = {}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<{ scale: number; mode: FitMode; overflowX: number; overflowY: number }>({ scale: 1, mode: 'none', overflowX: 0, overflowY: 0 });

  useLayoutEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const parent = el.parentElement;
      if (!parent) return;
      const availW = Math.max(0, parent.clientWidth - padding * 2);
      const availH = Math.max(0, parent.clientHeight - padding * 2);
      // Reset scale for measurement
      el.style.transform = 'none';
      el.style.width = `${availW}px`;
      const contentW = el.scrollWidth;
      const contentH = el.scrollHeight;
      const sx = contentW > 0 ? availW / contentW : 1;
      const sy = contentH > 0 ? availH / contentH : 1;
      const raw = Math.min(1, sx, sy);
      const scale = raw < 1 ? Math.max(minScale, raw) : 1;
      el.style.transform = scale < 1 ? `scale(${scale})` : 'none';
      el.style.transformOrigin = 'top left';
      el.style.width = scale < 1 ? `${availW / scale}px` : `${availW}px`;
      const overflowX = Math.max(0, contentW - availW);
      const overflowY = Math.max(0, contentH - availH);
      setState({ scale, mode: scale < 1 ? 'scale' : 'none', overflowX, overflowY });
    };
    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [enabled, minScale, padding]);

  return { ref, ...state };
}

export const FitFrame: React.FC<{ children: React.ReactNode; minScale?: number; className?: string; style?: React.CSSProperties; showBadge?: boolean }> = ({ children, minScale = 0.7, className, style, showBadge }) => {
  const { ref, scale, mode } = useFitBox({ minScale });
  return (
    <div className={className} style={{ position: 'relative', minHeight: 0, overflow: 'hidden', ...style }}>
      <div ref={ref} style={{ minHeight: 0 }}>
        {children}
      </div>
      {showBadge && mode !== 'none' && (
        <div style={{ position: 'absolute', right: 8, bottom: 8, fontSize: 11, background: 'rgba(0,0,0,0.6)', color: '#fff', padding: '2px 6px', borderRadius: 4, zIndex: 20 }}>
          Fit: scaled {scale.toFixed(2)}
        </div>
      )}
    </div>
  );
};
