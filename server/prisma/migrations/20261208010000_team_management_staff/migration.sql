-- Starting Six graphic: team management and additional staff.
-- Additive and idempotent: safe on existing databases, no data loss.

ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "assistant_manager_name" TEXT;
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "staff_json" JSONB;
