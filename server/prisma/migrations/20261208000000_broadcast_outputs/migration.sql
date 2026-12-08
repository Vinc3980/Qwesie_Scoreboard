-- Tokenized universal broadcast outputs.
-- Tokens are stored as a SHA-256 hash for lookup and as an AES-GCM sealed copy
-- so the authenticated console can show the URL again. The raw token is never
-- stored in plain text.

CREATE TABLE "broadcast_outputs" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "match_id" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'full',
    "token_hash" TEXT NOT NULL,
    "token_prefix" TEXT NOT NULL,
    "token_sealed" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "revoked_at" TIMESTAMP(3),
    "last_seen_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "broadcast_outputs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "broadcast_outputs_token_hash_key" ON "broadcast_outputs"("token_hash");
CREATE INDEX "broadcast_outputs_match_id_idx" ON "broadcast_outputs"("match_id");
CREATE INDEX "broadcast_outputs_enabled_idx" ON "broadcast_outputs"("enabled");

ALTER TABLE "broadcast_outputs"
    ADD CONSTRAINT "broadcast_outputs_match_id_fkey"
    FOREIGN KEY ("match_id") REFERENCES "matches"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
