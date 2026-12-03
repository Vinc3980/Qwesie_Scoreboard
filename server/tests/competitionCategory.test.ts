import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  COMPETITION_CATEGORIES,
  DIVISION_PRESETS,
  categoryBadge,
  categoryDivisionLabel,
  categoryLabel,
  categoryMismatch,
  competitionTitle,
  divisionTitle,
  isCategoryCompatible,
  isCompetitionCategory,
  normalizeCategory,
} from '@qwesie/shared';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationSql = fs.readFileSync(
  path.join(here, '..', 'prisma', 'migrations', '20261205000000_competition_category_divisions_stage35', 'migration.sql'),
  'utf8',
);

describe('competition category helpers', () => {
  it('exposes the three supported categories', () => {
    expect(COMPETITION_CATEGORIES).toEqual(['MEN', 'WOMEN', 'MIXED']);
  });

  it('normalizes case, whitespace and rejects unknown values', () => {
    expect(normalizeCategory(' women ')).toBe('WOMEN');
    expect(normalizeCategory('Men')).toBe('MEN');
    expect(normalizeCategory('mixed')).toBe('MIXED');
    expect(normalizeCategory('')).toBeNull();
    expect(normalizeCategory(null)).toBeNull();
    expect(normalizeCategory(undefined)).toBeNull();
    expect(normalizeCategory('U18')).toBeNull();
  });

  it('validates categories through the type guard', () => {
    expect(isCompetitionCategory('MEN')).toBe(true);
    expect(isCompetitionCategory('open')).toBe(false);
  });

  it('labels categories for UI and exports, with a legacy fallback', () => {
    expect(categoryLabel('MEN')).toBe('Men');
    expect(categoryLabel('WOMEN')).toBe('Women');
    expect(categoryLabel('MIXED')).toBe('Mixed');
    expect(categoryLabel(null)).toBe('Not set');
    expect(categoryLabel(null, '')).toBe('');
    expect(categoryBadge('women')).toBe('WOMEN');
    expect(categoryBadge('unknown')).toBe('');
  });

  it('treats unset categories as compatible and MIXED as its own category', () => {
    expect(isCategoryCompatible(null, 'WOMEN')).toBe(true);
    expect(isCategoryCompatible('WOMEN', undefined)).toBe(true);
    expect(isCategoryCompatible('WOMEN', 'women')).toBe(true);
    expect(isCategoryCompatible('MEN', 'WOMEN')).toBe(false);
    expect(isCategoryCompatible('MIXED', 'MEN')).toBe(false);
    expect(categoryMismatch('MEN', 'WOMEN')).toBe(true);
    expect(categoryMismatch('', 'WOMEN')).toBe(false);
  });

  it('composes competition and division titles without empty segments', () => {
    expect(competitionTitle({ name: 'Test League', category: 'WOMEN' })).toBe('Test League - Women');
    expect(competitionTitle({ name: 'Test League', category: 'WOMEN', ageGroup: 'U18' })).toBe('Test League - Women - U18');
    expect(competitionTitle({ name: 'Test League' })).toBe('Test League');

    expect(
      divisionTitle({ name: 'Test League', category: 'WOMEN' }, { name: 'Division 1' }),
    ).toBe('Test League - Women - Division 1');
    // A division override wins over the competition category.
    expect(
      divisionTitle({ name: 'Test League', category: 'MEN' }, { name: 'Division 2', category: 'WOMEN', ageGroup: 'U18' }),
    ).toBe('Test League - Women - U18 - Division 2');
  });

  it('builds the optional broadcast strip label', () => {
    expect(categoryDivisionLabel('WOMEN', 'Division 1')).toBe('WOMEN - DIVISION 1');
    expect(categoryDivisionLabel(null, 'Division 1')).toBe('DIVISION 1');
    expect(categoryDivisionLabel('MEN', '')).toBe('MEN');
    expect(categoryDivisionLabel(null, null)).toBe('');
  });
});

describe('division presets', () => {
  it('ships the expected presets and names', () => {
    const byId = Object.fromEntries(DIVISION_PRESETS.map((p) => [p.id, p]));
    expect(Object.keys(byId)).toEqual(['numbered', 'premier', 'pools', 'groups']);
    expect(byId.numbered.names).toEqual(['Division 1', 'Division 2', 'Division 3']);
    expect(byId.premier.names).toEqual(['Premier', 'Championship']);
    expect(byId.pools.names).toEqual(['Pool A', 'Pool B', 'Pool C', 'Pool D']);
    expect(byId.groups.names).toEqual(['Group A', 'Group B', 'Group C', 'Group D']);
    for (const preset of DIVISION_PRESETS) {
      expect(preset.names.length).toBeGreaterThan(0);
      expect(new Set(preset.names).size).toBe(preset.names.length);
    }
  });
});

describe('stage 35 migration', () => {
  it('adds category columns additively', () => {
    expect(migrationSql).toMatch(/ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "category"/);
    expect(migrationSql).toMatch(/ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "age_group"/);
    expect(migrationSql).toMatch(/ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "planned_team_count"/);
    expect(migrationSql).toMatch(/ALTER TABLE "competition_teams" ADD COLUMN IF NOT EXISTS "override_reason"/);
  });

  it('creates category indexes', () => {
    expect(migrationSql).toMatch(/CREATE INDEX IF NOT EXISTS "competitions_category_idx" ON "competitions"\("category"\)/);
    expect(migrationSql).toMatch(/CREATE INDEX IF NOT EXISTS "teams_category_idx" ON "teams"\("category"\)/);
  });

  it('inherits division category from the competition and backfills planned counts', () => {
    expect(migrationSql).toMatch(/UPDATE "divisions" d\s+SET "category" = c\."category"\s+FROM "competitions" c/);
    expect(migrationSql).toMatch(/d\."category" IS NULL/);
    expect(migrationSql).toMatch(/UPDATE "divisions" d\s+SET "planned_team_count" = COALESCE\(/);
    expect(migrationSql).toMatch(/FROM "competition_teams" ct\s+WHERE ct\."division_id" = d\."id"/);
  });

  it('does not drop or truncate existing data', () => {
    expect(migrationSql).not.toMatch(/\bDROP TABLE\b/i);
    expect(migrationSql).not.toMatch(/\bTRUNCATE\b/i);
    expect(migrationSql).not.toMatch(/\bDROP COLUMN\b/i);
  });
});
