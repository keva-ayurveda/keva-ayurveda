-- Declared flags start off (opt-in). The row makes the switch visible in the table and the admin.
INSERT INTO "feature_flags" ("key", "enabled") VALUES ('email_login', false) ON CONFLICT ("key") DO NOTHING;
