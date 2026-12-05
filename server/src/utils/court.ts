import { courtKey } from '@qwesie/shared';

export function normalizeCourt(name: string | null | undefined): string {
  // Shared key: ignores case, "court" prefix, slashes, spaces, hyphens, punctuation.
  // This makes "3/TAMALE", "3-tamale", "3%2FTAMALE" (decoded) resolve to the same court.
  return courtKey(name);
}

export function courtsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = normalizeCourt(a);
  const kb = normalizeCourt(b);
  return !!ka && ka === kb;
}
