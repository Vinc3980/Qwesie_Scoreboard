-- Manual set-result editing: optional match-level sets-won override.
-- Null means sets won are derived from completed MatchSet rows.
ALTER TABLE "matches" ADD COLUMN "sets_won_override" JSONB;
