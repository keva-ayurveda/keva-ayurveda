-- Consultation booking (Keva-owned; see CONSULTATION.md) — Row-Level Security for consultation_payments
-- (migration 0014_consultation). Idempotent / re-runnable. Run AFTER 03_hardening.sql.
--
-- Every reader and writer is the API (Drizzle as the table owner, which bypasses RLS). The table holds payment
-- state and a token hash, so no anon/authenticated role may read or write it: RLS on, no policy, no grants.
-- Returns early when the migration has not run, so this file still applies on such a database.

do $$
begin
  if to_regclass('public.consultation_payments') is null then
    return;
  end if;

  alter table public.consultation_payments enable row level security;
  revoke all on public.consultation_payments from anon, authenticated;
end $$;
