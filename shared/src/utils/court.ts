export function normalizeName(name: string | null | undefined): string {
  return String(name ?? '').trim().replace(/\s+/g, ' ');
}

export function nameKey(name: string | null | undefined): string {
  return normalizeName(name).toLowerCase();
}

export function courtSlug(name: string | null | undefined): string {
  const raw = normalizeName(name).toLowerCase();
  if (!raw) return '';
  // Transliterate basic accented latin chars, then slugify.
  const normalized = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  return normalized.slice(0, 40).replace(/-+$/g, '');
}

export function courtKey(name: string | null | undefined): string {
  // Stable comparison key; treats /, spaces, hyphens and "court" prefix alike.
  const raw = String(name ?? '').trim().toLowerCase();
  if (!raw) return '';
  const stripped = raw.replace(/^court\b[\s-]*/i, '');
  return stripped
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

export function courtsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = courtKey(a);
  const kb = courtKey(b);
  return !!ka && ka === kb;
}

export function parseCourtOutputPath(path: string): { court: string; mode: 'scorebug' | 'graphics' | 'all' } | null {
  // Accept /out/court/<court>/<mode> where court may have been encoded as segments.
  const m = String(path || '').match(/^\/out\/court\/(.+)$/i);
  if (!m) return null;
  const rest = m[1].replace(/\/+$/, '');
  const parts = rest.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  const last = parts[parts.length - 1].toLowerCase();
  const modes = ['scorebug', 'graphics', 'all'] as const;
  if ((modes as readonly string[]).includes(last) && parts.length >= 2) {
    const courtRaw = parts.slice(0, -1).join('/');
    const court = decodeURIComponentSafe(courtRaw);
    return { court, mode: last as any };
  }
  // No mode specified: treat whole thing as court, default handled by caller.
  return { court: decodeURIComponentSafe(rest), mode: 'all' };
}

function decodeURIComponentSafe(v: string): string {
  try { return decodeURIComponent(v); } catch { return v; }
}
