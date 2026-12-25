-- Yoga courses (Keva-owned; see YOGA.md) — Row-Level Security for the four yoga tables
-- (migrations 0012_yoga, 0013_yoga_aureva). Idempotent / re-runnable. Run AFTER 03_hardening.sql.
--
-- Every reader and writer today is the API (Drizzle as the table owner, which bypasses RLS).
-- The policies below only decide what anon/authenticated could read through PostgREST:
--   categories ............ all rows
--   courses ............... status <> 'hidden' (the price is public; the API reads it again to charge),
--                           every column except aureva_course_id (column grants below, as variants in 03_hardening.sql)
--   enrolments ............ own rows (customer_id = auth.uid()) or staff
--   payments .............. through their parent enrolment (own or staff)
-- There are deliberately no insert/update/delete policies: every write goes through the API.
-- `if exists` / to_regclass so this file still applies on a database that has not run the migration.

alter table if exists public.yoga_categories         enable row level security;
alter table if exists public.yoga_courses            enable row level security;
alter table if exists public.yoga_enrolments         enable row level security;
alter table if exists public.yoga_payments           enable row level security;

do $$
begin
  if to_regclass('public.yoga_courses') is null then
    return;
  end if;

  drop policy if exists yoga_categories_public_read on public.yoga_categories;
  create policy yoga_categories_public_read on public.yoga_categories
    for select to anon, authenticated using (true);

  drop policy if exists yoga_courses_public_read on public.yoga_courses;
  create policy yoga_courses_public_read on public.yoga_courses
    for select to anon, authenticated using (status <> 'hidden');

  drop policy if exists yoga_enrolments_own_read on public.yoga_enrolments;
  create policy yoga_enrolments_own_read on public.yoga_enrolments
    for select to authenticated using (customer_id = (select auth.uid()) or (select public.staff_can('yoga')));

  drop policy if exists yoga_payments_own_read on public.yoga_payments;
  create policy yoga_payments_own_read on public.yoga_payments
    for select to authenticated using (
      (select public.staff_can('yoga'))
      or exists (select 1 from public.yoga_enrolments e where e.id = enrolment_id and e.customer_id = (select auth.uid()))
    );

  -- RLS picks the rows but cannot hide a column: take the table-wide SELECT away and grant back every column except
  -- aureva_course_id (Aureva's id for the course is back-office data). A column added later stays private until it is
  -- listed here. The API reads the table as its owner, so it is unaffected. Re-running gives the same grants.
  revoke select on public.yoga_courses from anon, authenticated;
  grant select (id, slug, title, subtitle, description, keywords, length_days, price, category_id, status, position,
                created_at, updated_at)
    on public.yoga_courses to anon, authenticated;

  -- Belt and braces (as 04_blog.sql): no PostgREST writes whichever order migration and SQL ran in.
  revoke insert, update, delete, truncate, references, trigger
    on public.yoga_categories, public.yoga_courses, public.yoga_enrolments, public.yoga_payments
    from anon, authenticated;
end
$$;
