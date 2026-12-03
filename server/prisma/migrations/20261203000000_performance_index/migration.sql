-- Stage 24: per-competition performance index configuration for the Top 10 board.
ALTER TABLE "competitions" ADD COLUMN "performance_index_config" JSONB;
