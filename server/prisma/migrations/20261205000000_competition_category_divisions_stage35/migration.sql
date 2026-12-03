-- Stage 35: competition category/age group + division planned team count.
-- Safe on existing (Neon) databases: additive only, no data loss.

ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "category" "CompetitionCategory";
ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "age_group" TEXT;
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "planned_team_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "competition_teams" ADD COLUMN IF NOT EXISTS "override_reason" TEXT;

CREATE INDEX IF NOT EXISTS "competitions_category_idx" ON "competitions"("category");
CREATE INDEX IF NOT EXISTS "teams_category_idx" ON "teams"("category");

-- Divisions inherit the competition category when they do not have one yet.
UPDATE "divisions" d
SET "category" = c."category"
FROM "competitions" c
WHERE d."competition_id" = c."id"
  AND d."category" IS NULL
  AND c."category" IS NOT NULL;

-- Backfill planned team counts from existing enrollments.
UPDATE "divisions" d
SET "planned_team_count" = COALESCE((
  SELECT COUNT(*)::int
  FROM "competition_teams" ct
  WHERE ct."division_id" = d."id"
), 0)
WHERE d."planned_team_count" = 0;
