-- AlterTable
ALTER TABLE "matches" ADD COLUMN "play_all_sets" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "matches" ADD COLUMN "sets_to_play" INTEGER;
ALTER TABLE "matches" ADD COLUMN "set_points_config" JSONB;
ALTER TABLE "matches" ADD COLUMN "tiebreak_by_total_points" BOOLEAN NOT NULL DEFAULT true;
