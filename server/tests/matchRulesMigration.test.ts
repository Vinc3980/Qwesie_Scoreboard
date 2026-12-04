import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationSql = fs.readFileSync(
  path.join(
    here,
    '..',
    'prisma',
    'migrations',
    '20261205010000_match_substitution_libero_rules',
    'migration.sql',
  ),
  'utf8',
);

const schema = fs.readFileSync(path.join(here, '..', 'prisma', 'schema.prisma'), 'utf8');

describe('match substitution/libero rules migration', () => {
  it('adds the rule columns the schema declares', () => {
    expect(schema).toMatch(/substitutionPairing\s+String\s+@default\("lenient"\)\s+@map\("substitution_pairing"\)/);
    expect(schema).toMatch(/liberoMayServe\s+Boolean\s+@default\(false\)\s+@map\("libero_may_serve"\)/);
    expect(migrationSql).toMatch(
      /ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "substitution_pairing" TEXT NOT NULL DEFAULT 'lenient'/,
    );
    expect(migrationSql).toMatch(
      /ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "libero_may_serve" BOOLEAN NOT NULL DEFAULT false/,
    );
  });

  it('adds the event types the schema declares', () => {
    expect(schema).toMatch(/\bLIBERO_REPLACEMENT\b/);
    expect(schema).toMatch(/\bPOSITION_SWAPPED\b/);
    expect(migrationSql).toMatch(/ALTER TYPE "MatchEventType" ADD VALUE IF NOT EXISTS 'LIBERO_REPLACEMENT'/);
    expect(migrationSql).toMatch(/ALTER TYPE "MatchEventType" ADD VALUE IF NOT EXISTS 'POSITION_SWAPPED'/);
  });

  it('is additive so existing match data survives', () => {
    expect(migrationSql).not.toMatch(/\bDROP TABLE\b/i);
    expect(migrationSql).not.toMatch(/\bDROP COLUMN\b/i);
    expect(migrationSql).not.toMatch(/\bTRUNCATE\b/i);
  });
});
