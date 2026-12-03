-- Stage 23 minimum + fixtures/courts/venues
DO $$ BEGIN
  CREATE TYPE "CompetitionCategory" AS ENUM ('MEN', 'WOMEN', 'MIXED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "MatchStage" AS ENUM ('LEAGUE', 'GROUP', 'PLAYOFF', 'FINAL', 'FRIENDLY');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "category" "CompetitionCategory";
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "category" "CompetitionCategory";
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "age_group" TEXT;

CREATE TABLE IF NOT EXISTS "courts" (
  "id" TEXT NOT NULL,
  "venue_id" TEXT,
  "name" TEXT NOT NULL,
  "code" TEXT,
  "surface" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "courts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "courts_venue_id_sort_order_idx" ON "courts"("venue_id", "sort_order");
CREATE INDEX IF NOT EXISTS "courts_name_idx" ON "courts"("name");
DO $$ BEGIN
  ALTER TABLE "courts" ADD CONSTRAINT "courts_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "venues" ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "court_id" TEXT;
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "category" "CompetitionCategory";
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "round_number" INTEGER;
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "matchday" INTEGER;
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "leg" INTEGER;
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "stage" "MatchStage";
CREATE INDEX IF NOT EXISTS "matches_court_id_idx" ON "matches"("court_id");
DO $$ BEGIN
  ALTER TABLE "matches" ADD CONSTRAINT "matches_court_id_fkey" FOREIGN KEY ("court_id") REFERENCES "courts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Backfill Court rows from distinct existing match.court values
INSERT INTO "courts" ("id", "name", "code", "active", "sort_order", "created_at", "updated_at")
SELECT
  'crt_' || md5(lower(trim(m.court))),
  trim(m.court),
  upper(left(regexp_replace(trim(m.court), '[^a-zA-Z0-9]+', '', 'g'), 8)),
  true,
  0,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM (SELECT DISTINCT court FROM "matches" WHERE court IS NOT NULL AND trim(court) <> '') m
ON CONFLICT ("id") DO NOTHING;

UPDATE "matches" m
SET "court_id" = c."id"
FROM "courts" c
WHERE m."court_id" IS NULL
  AND m."court" IS NOT NULL
  AND trim(m."court") <> ''
  AND c."id" = 'crt_' || md5(lower(trim(m."court")));
