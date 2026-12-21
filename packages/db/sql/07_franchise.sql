-- Franchise applications (Keva-owned; see FRANCHISE.md) — Row-Level Security for franchise_applications
-- (migration 0016_franchise). Idempotent / re-runnable. Run AFTER 03_hardening.sql.
--
-- Every reader and writer is the API (Drizzle as the table owner, which bypasses RLS). The table holds an
-- applicant's contact details, address and business finances, so no anon/authenticated role may read or write
-- it: RLS on, no policy, no grants. Returns early when the migration has not run, so this file still applies
-- on such a database.

do $$
begin
  if to_regclass('public.franchise_applications') is null then
    return;
  end if;

  alter table public.franchise_applications enable row level security;
  revoke all on public.franchise_applications from anon, authenticated;
end $$;
