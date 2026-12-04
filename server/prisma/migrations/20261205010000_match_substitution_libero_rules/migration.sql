-- Fix: the Match substitution/libero rule columns and the libero/position-swap
-- event types were added to schema.prisma without a companion migration. A
-- database created before that schema change therefore lacks them, and Prisma
-- fails every match read/write with P2022 ("column does not exist").
--
-- Additive and idempotent only: safe on existing (Neon) databases, no data loss.

ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "substitution_pairing" TEXT NOT NULL DEFAULT 'lenient';
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "libero_may_serve" BOOLEAN NOT NULL DEFAULT false;

ALTER TYPE "MatchEventType" ADD VALUE IF NOT EXISTS 'LIBERO_REPLACEMENT';
ALTER TYPE "MatchEventType" ADD VALUE IF NOT EXISTS 'POSITION_SWAPPED';
