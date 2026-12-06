-- Consultation requests (Keva-owned; see CHATBOT.md) — Row-Level Security for the
-- consultations table (migration 0006_consultations). Idempotent / re-runnable.
-- Run AFTER 04_blog.sql.
--
-- The table holds names, phone numbers and email addresses. The only reader and writer is the
-- API (Drizzle as the table owner, which bypasses RLS). RLS is on and there is deliberately no
-- policy at all: anon and authenticated can read and write nothing through PostgREST.
-- `if exists` so this file still applies on a database that has not run the migration yet.

alter table if exists public.consultations enable row level security;

do $$
begin
  if to_regclass('public.consultations') is null then
    return;
  end if;

  -- Belt and braces: no policy already means no rows, but take the table privileges away too,
  -- whichever order the migration and 03_hardening.sql were applied in.
  revoke all on public.consultations from anon, authenticated;
end
$$;
