import { describe, expect, it } from 'vitest';
import { courtSlug, nameKey, normalizeName } from '@qwesie/shared';

describe('venue/court normalization', () => {
  it('normalizes names by trimming and collapsing spaces', () => {
    expect(normalizeName('  Bole   Sports   Hall  ')).toBe('Bole Sports Hall');
  });

  it('matches case-insensitively via nameKey', () => {
    expect(nameKey('Bole Sports Hall')).toBe(nameKey('bole sports hall'));
    expect(nameKey('  Bole   Sports   Hall  ')).toBe(nameKey('bole sports hall'));
  });

  it('generates stable court slugs without slashes or special characters', () => {
    expect(courtSlug('Court 1')).toBe('court-1');
    expect(courtSlug('3/TAMALE')).toBe('3-tamale');
    expect(courtSlug('  Main   Arena!! ')).toBe('main-arena');
    expect(courtSlug('')).toBe('');
  });

  it('slug is safe for URLs (no slashes, no spaces)', () => {
    const slug = courtSlug('Hall A / Court #2');
    expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    expect(slug).not.toContain('/');
    expect(slug).not.toContain(' ');
  });
});
