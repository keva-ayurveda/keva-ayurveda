-- Yoga courses (Keva-owned; see YOGA.md) — Row-Level Security for the nine yoga tables
-- (migration 0012_yoga). Idempotent / re-runnable. Run AFTER 03_hardening.sql.
--
-- Every reader and writer today is the API (Drizzle as the table owner, which bypasses RLS).
-- The policies below only decide what anon/authenticated could read through PostgREST:
--   categories ............ all rows
--   courses ............... status <> 'hidden'
--   price options ......... is_active
--   lessons ............... NO policy: video_provider / video_ref must never leave through PostgREST;
--                           the API (which checks the enrolment) is the only reader
--   enrolments, challenge runs ... own rows (customer_id = auth.uid()) or staff
--   progress, payments ........... through their parent enrolment (own or staff)
--   challenge check-ins .......... through their parent run (own or staff)
-- There are deliberately no insert/update/delete policies: every write goes through the API.
-- `if exists` / to_regclass so this file still applies on a database that has not run the migration.

alter table if exists public.yoga_categories         enable row level security;
alter table if exists public.yoga_courses            enable row level security;
alter table if exists public.yoga_lessons            enable row level security;
alter table if exists public.yoga_price_options      enable row level security;
alter table if exists public.yoga_enrolments         enable row level security;
alter table if exists public.yoga_payments           enable row level security;
alter table if exists public.yoga_lesson_progress    enable row level security;
alter table if exists public.yoga_challenge_runs     enable row level security;
alter table if exists public.yoga_challenge_checkins enable row level security;

do $$
begin
  if to_regclass('public.yoga_courses') is null or to_regclass('public.yoga_challenge_checkins') is null then
    return;
  end if;

  drop policy if exists yoga_categories_public_read on public.yoga_categories;
  create policy yoga_categories_public_read on public.yoga_categories
    for select to anon, authenticated using (true);

  drop policy if exists yoga_courses_public_read on public.yoga_courses;
  create policy yoga_courses_public_read on public.yoga_courses
    for select to anon, authenticated using (status <> 'hidden');

  drop policy if exists yoga_price_options_public_read on public.yoga_price_options;
  create policy yoga_price_options_public_read on public.yoga_price_options
    for select to anon, authenticated using (is_active);

  -- yoga_lessons: RLS on, no policy -> anon/authenticated read nothing.

  drop policy if exists yoga_enrolments_own_read on public.yoga_enrolments;
  create policy yoga_enrolments_own_read on public.yoga_enrolments
    for select to authenticated using (customer_id = auth.uid() or public.is_staff());

  drop policy if exists yoga_challenge_runs_own_read on public.yoga_challenge_runs;
  -- Challenge runs and check-ins hold health data: the customer's own rows only, never staff through
  -- PostgREST. Managers read them through the API (yoga.health), which writes an audit row.
  create policy yoga_challenge_runs_own_read on public.yoga_challenge_runs
    for select to authenticated using (customer_id = auth.uid());

  drop policy if exists yoga_payments_own_read on public.yoga_payments;
  create policy yoga_payments_own_read on public.yoga_payments
    for select to authenticated using (
      public.is_staff()
      or exists (select 1 from public.yoga_enrolments e where e.id = enrolment_id and e.customer_id = auth.uid())
    );

  drop policy if exists yoga_lesson_progress_own_read on public.yoga_lesson_progress;
  create policy yoga_lesson_progress_own_read on public.yoga_lesson_progress
    for select to authenticated using (
      public.is_staff()
      or exists (select 1 from public.yoga_enrolments e where e.id = enrolment_id and e.customer_id = auth.uid())
    );

  drop policy if exists yoga_challenge_checkins_own_read on public.yoga_challenge_checkins;
  create policy yoga_challenge_checkins_own_read on public.yoga_challenge_checkins
    for select to authenticated using (
      exists (select 1 from public.yoga_challenge_runs r where r.id = run_id and r.customer_id = auth.uid())
    );

  -- Belt and braces (as 04_blog.sql): no PostgREST writes whichever order migration and SQL ran in.
  revoke insert, update, delete, truncate, references, trigger
    on public.yoga_categories, public.yoga_courses, public.yoga_lessons, public.yoga_price_options,
       public.yoga_enrolments, public.yoga_payments, public.yoga_lesson_progress,
       public.yoga_challenge_runs, public.yoga_challenge_checkins
    from anon, authenticated;
end
$$;
