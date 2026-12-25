-- Consent records (Keva-owned; see CONSENT.md) — Row-Level Security for consents and consent_wordings
-- (migration 0017_consent). Idempotent / re-runnable. Run AFTER 03_hardening.sql.
--
-- Every reader and writer is the API (Drizzle as the table owner, which bypasses RLS). consents holds phone
-- numbers, so no anon/authenticated role may read or write either table: RLS on, no policy, no grants.
-- Returns early when the migration has not run, so this file still applies on such a database.

do $$
begin
  if to_regclass('public.consents') is null then
    return;
  end if;

  alter table public.consents enable row level security;
  revoke all on public.consents from anon, authenticated;
  alter table public.consent_wordings enable row level security;
  revoke all on public.consent_wordings from anon, authenticated;
end $$;
