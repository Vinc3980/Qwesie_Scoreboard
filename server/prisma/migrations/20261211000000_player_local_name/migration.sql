-- Stage 62: optional local-language player name for Starting Six shield cards.
-- Additive and idempotent: safe on existing databases, no data loss.

ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "local_name" TEXT;
