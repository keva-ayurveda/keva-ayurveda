-- Declared flags start off (opt-in). The row makes the switch visible in the table and the admin.
INSERT INTO "feature_flags" ("key", "enabled") VALUES ('appointments', false) ON CONFLICT ("key") DO NOTHING;
