import { describe, expect, it } from 'vitest';
import { resolveBrandKit, sanitizeBrandKit, LEGACY_COMPETITION_BRAND, DEFAULT_BRAND } from '@qwesie/shared';

describe('brand resolution', () => {
  it('returns legacy full-prominence default when no brand is configured', () => {
    const r = resolveBrandKit({});
    expect(r.teamColorProminence).toBe('full');
    expect(r.source).toBe('default');
    expect(r.primary).toBe(LEGACY_COMPETITION_BRAND.primary);
  });

  it('applies competition brand', () => {
    const r = resolveBrandKit({ competitionBrand: { primary: '#112233', teamColorProminence: 'thin' } });
    expect(r.primary).toBe('#112233');
    expect(r.teamColorProminence).toBe('thin');
    expect(r.source).toBe('competition');
  });

  it('resolves in order: match override > theme override > competition > global > default', () => {
    const r = resolveBrandKit({
      globalBrand: { primary: '#111111', accent: '#aaaaaa' },
      competitionBrand: { primary: '#222222', secondary: '#bbbbbb' },
      themeOverride: { primary: '#333333', muted: '#cccccc' },
      matchOverride: { primary: '#444444' },
    });
    expect(r.primary).toBe('#444444');
    expect(r.secondary).toBe('#bbbbbb');
    expect(r.muted).toBe('#cccccc');
    expect(r.accent).toBe('#aaaaaa');
    expect(r.source).toBe('match');
  });

  it('sanitizes invalid brand kit fields', () => {
    const b = sanitizeBrandKit({ primary: 'not-a-color', teamColorProminence: 'thin', accent: '#ff0000' });
    expect(b).not.toBeNull();
    expect(b?.teamColorProminence).toBe('thin');
    expect(b?.accent).toBe('#ff0000');
  });
});
