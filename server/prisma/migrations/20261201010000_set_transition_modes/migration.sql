-- AlterEnum
ALTER TYPE "MatchEventType" ADD VALUE IF NOT EXISTS 'SET_REOPENED';

-- AlterTable
ALTER TABLE "matches" ADD COLUMN "set_transition_mode" TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "matches" ADD COLUMN "break_duration_seconds" INTEGER NOT NULL DEFAULT 180;
ALTER TABLE "matches" ADD COLUMN "auto_start_next_set" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "matches" ADD COLUMN "set_end_undo_window_seconds" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "matches" ADD COLUMN "next_set_auto_start_at" TIMESTAMP(3);
ALTER TABLE "matches" ADD COLUMN "next_set_auto_start_set_number" INTEGER;
ALTER TABLE "matches" ADD COLUMN "next_set_auto_start_held" BOOLEAN NOT NULL DEFAULT false;
