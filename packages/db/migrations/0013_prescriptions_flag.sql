-- The Prescriptions page used to show in every store. It starts on only where the store already uses it (its
-- prescription mode is not off, or it has prescriptions), so nobody loses a queue they rely on; off elsewhere.
INSERT INTO "feature_flags" ("key", "enabled")
SELECT 'prescriptions',
  EXISTS (SELECT 1 FROM "settings" WHERE "key" = 'prescriptions' AND "value"->>'mode' IN ('upload', 'approved'))
  OR EXISTS (SELECT 1 FROM "prescriptions")
ON CONFLICT ("key") DO NOTHING;
