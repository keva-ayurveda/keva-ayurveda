-- Declared flags start off (opt-in). The row makes the switch visible in the table.
INSERT INTO "feature_flags" ("key", "enabled") VALUES ('checkout_sign_in', false) ON CONFLICT ("key") DO NOTHING;
