-- Rows created before this fix used scorebug_variant = 'default', which is not
-- a valid scorebug theme layout variant. Building the output scene from such a
-- row threw a validation error, which surfaced to operators as
-- "Failed to load match snapshot" on socket match:join.
UPDATE "broadcast_graphic_states"
SET "scorebug_variant" = 'classic'
WHERE "scorebug_variant" = 'default';

-- The same value may have been copied into the JSON payload.
UPDATE "broadcast_graphic_states"
SET "payload" = jsonb_set("payload", '{scorebug,variant}', '"classic"'::jsonb, false)
WHERE "payload" IS NOT NULL
  AND "payload" -> 'scorebug' ->> 'variant' = 'default';
