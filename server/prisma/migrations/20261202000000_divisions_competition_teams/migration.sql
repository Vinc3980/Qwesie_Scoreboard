-- CreateTable
CREATE TABLE "divisions" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "group_names" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "divisions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "competition_teams" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "division_id" TEXT,
    "group" TEXT,
    "seed" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "competition_teams_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "matches" ADD COLUMN "division_id" TEXT;

CREATE UNIQUE INDEX "divisions_competition_id_name_key" ON "divisions"("competition_id", "name");
CREATE INDEX "divisions_competition_id_order_idx" ON "divisions"("competition_id", "order");
CREATE UNIQUE INDEX "competition_teams_competition_id_team_id_key" ON "competition_teams"("competition_id", "team_id");
CREATE INDEX "competition_teams_competition_id_division_id_idx" ON "competition_teams"("competition_id", "division_id");
CREATE INDEX "competition_teams_team_id_idx" ON "competition_teams"("team_id");
CREATE INDEX "matches_competition_id_division_id_idx" ON "matches"("competition_id", "division_id");

ALTER TABLE "divisions" ADD CONSTRAINT "divisions_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "competition_teams" ADD CONSTRAINT "competition_teams_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "competition_teams" ADD CONSTRAINT "competition_teams_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "competition_teams" ADD CONSTRAINT "competition_teams_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "matches" ADD CONSTRAINT "matches_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill divisions from distinct match.division per competition
INSERT INTO "divisions" ("id", "competition_id", "name", "order", "created_at", "updated_at")
SELECT
  md5(random()::text || clock_timestamp()::text || c.competition_id || c.div_name),
  c.competition_id,
  c.div_name,
  c.ord,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM (
  SELECT competition_id, div_name, ROW_NUMBER() OVER (PARTITION BY competition_id ORDER BY MIN(created_at), div_name) - 1 AS ord
  FROM (
    SELECT "competition_id", BTRIM("division") AS div_name, "created_at"
    FROM "matches"
    WHERE "competition_id" IS NOT NULL AND "division" IS NOT NULL AND BTRIM("division") <> ''
  ) m
  GROUP BY competition_id, div_name
) c;

-- Link matches to divisions
UPDATE "matches" m
SET "division_id" = d."id"
FROM "divisions" d
WHERE m."competition_id" = d."competition_id"
  AND m."division" IS NOT NULL
  AND BTRIM(m."division") = d."name";

-- Backfill competition team entries from matches (one per competition/team)
INSERT INTO "competition_teams" ("id", "competition_id", "team_id", "division_id", "group", "status", "joined_at", "created_at", "updated_at")
SELECT
  md5(random()::text || clock_timestamp()::text || x.competition_id || x.team_id),
  x.competition_id,
  x.team_id,
  x.division_id,
  x.grp,
  'ACTIVE',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM (
  SELECT DISTINCT ON (competition_id, team_id)
    competition_id,
    team_id,
    division_id,
    grp
  FROM (
    SELECT m."competition_id", m."home_team_id" AS team_id, m."division_id", NULLIF(BTRIM(m."group"), '') AS grp, m."scheduled_at", m."created_at"
    FROM "matches" m
    WHERE m."competition_id" IS NOT NULL AND m."home_team_id" IS NOT NULL
    UNION ALL
    SELECT m."competition_id", m."away_team_id" AS team_id, m."division_id", NULLIF(BTRIM(m."group"), '') AS grp, m."scheduled_at", m."created_at"
    FROM "matches" m
    WHERE m."competition_id" IS NOT NULL AND m."away_team_id" IS NOT NULL
  ) t
  ORDER BY competition_id, team_id, scheduled_at DESC NULLS LAST, created_at DESC NULLS LAST
) x
ON CONFLICT ("competition_id", "team_id") DO NOTHING;
