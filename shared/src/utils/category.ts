export const COMPETITION_CATEGORIES = ['MEN', 'WOMEN', 'MIXED'] as const;
export type CompetitionCategoryValue = (typeof COMPETITION_CATEGORIES)[number];

/** Normalize any incoming category value to the enum, or null when unset/invalid. */
export function normalizeCategory(value: unknown): CompetitionCategoryValue | null {
  if (value == null) return null;
  const text = String(value).trim().toUpperCase();
  if (!text) return null;
  return (COMPETITION_CATEGORIES as readonly string[]).includes(text)
    ? (text as CompetitionCategoryValue)
    : null;
}

export function isCompetitionCategory(value: unknown): value is CompetitionCategoryValue {
  return normalizeCategory(value) !== null;
}

/** Human label used across console, public pages and exports. */
export function categoryLabel(value: unknown, empty = 'Not set'): string {
  const normalized = normalizeCategory(value);
  if (!normalized) return empty;
  return normalized === 'MEN' ? 'Men' : normalized === 'WOMEN' ? 'Women' : 'Mixed';
}

/** Short uppercase label for badges and broadcast strips. */
export function categoryBadge(value: unknown): string {
  return normalizeCategory(value) || '';
}

/**
 * Categories are compatible when either side is unset (legacy records) or both
 * are the same. MIXED is a category of its own, not a wildcard.
 */
export function isCategoryCompatible(a: unknown, b: unknown): boolean {
  const left = normalizeCategory(a);
  const right = normalizeCategory(b);
  if (!left || !right) return true;
  return left === right;
}

export function categoryMismatch(a: unknown, b: unknown): boolean {
  return !isCategoryCompatible(a, b);
}

/** "Test League - Women" */
export function competitionTitle(competition: any): string {
  const name = String(competition?.name || '').trim();
  const category = categoryLabel(competition?.category, '');
  const ageGroup = String(competition?.ageGroup || '').trim();
  return [name, category, ageGroup].filter(Boolean).join(' - ');
}

/** "Test League - Women - Division A" (division category wins when overridden). */
export function divisionTitle(competition: any, division: any): string {
  const compName = String(competition?.name || '').trim();
  const category = categoryLabel(division?.category ?? competition?.category, '');
  const ageGroup = String(division?.ageGroup ?? competition?.ageGroup ?? '').trim();
  const divisionName = String(division?.name || '').trim();
  return [compName, category, ageGroup, divisionName].filter(Boolean).join(' - ');
}

/** "WOMEN - DIVISION 1" for the optional broadcast strip label. */
export function categoryDivisionLabel(category: unknown, divisionName: unknown): string {
  const cat = categoryBadge(category);
  const div = String(divisionName || '').trim().toUpperCase();
  return [cat, div].filter(Boolean).join(' - ');
}

export interface DivisionPreset {
  id: string;
  label: string;
  names: string[];
}

export const DIVISION_PRESETS: DivisionPreset[] = [
  { id: 'numbered', label: 'Division 1, 2, 3', names: ['Division 1', 'Division 2', 'Division 3'] },
  { id: 'premier', label: 'Premier & Championship', names: ['Premier', 'Championship'] },
  { id: 'pools', label: 'Pool A-D', names: ['Pool A', 'Pool B', 'Pool C', 'Pool D'] },
  { id: 'groups', label: 'Group A-D', names: ['Group A', 'Group B', 'Group C', 'Group D'] },
];
