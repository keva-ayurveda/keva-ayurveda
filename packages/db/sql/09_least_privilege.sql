-- Store engine: who may read what over PostgREST, and the API's own login. Idempotent.
-- Runs LAST: earlier files grant or keep SELECT, and this one narrows it to what is really used.

-- ─── 1. PostgREST reads: the public catalogue and nothing else ─────────────────────────────────
-- Storefronts and the app read these tables with the anon key (storefront-kit catalog.ts and feed.ts,
-- apps/storefront catalog.ts, apps/mobile queries.ts). Everything else goes through the API. So take
-- SELECT away from every table and give back only these: row-level security stays as it is, but a
-- mistake in a policy can no longer show an order, an appointment or a staff row.
revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

grant select on
  public.products, public.collections, public.collection_products, public.product_media,
  public.product_options, public.product_metafields, public.product_rating_summary
  to anon, authenticated;
-- Column lists hide the rest: buying price and HSN on variants, the reviewer's account on reviews.
grant select (id, product_id, sku, price_amount, compare_at_amount, option1, option2, option3, is_active, position)
  on public.variants to anon, authenticated;
-- product_rating_summary runs with the caller's rights, so it needs these three.
grant select (product_id, rating, status) on public.product_reviews to anon, authenticated;

-- ─── 2. Functions ──────────────────────────────────────────────────────────────────────────────
-- Supabase lets anon call every function as an RPC. Only the three policy helpers must stay callable
-- (policies run them as the caller; they answer about the caller alone). Triggers need no grant.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_staff(), public.staff_can(text), public.staff_can_any(text[]) to anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
-- The built-in PUBLIC grant can only be removed for all schemas at once.
alter default privileges revoke execute on functions from public;

-- ─── 3. app_api: the API's own role ────────────────────────────────────────────────────────────
-- The API connecting as `postgres` owns every table, so a bug or an injection could drop tables or
-- switch off the audit log's triggers. app_api can read and write rows and nothing more: no DDL, and
-- no update or delete on the audit log. It bypasses RLS like the service key, because the API does its
-- own authorisation. NOLOGIN until a password is set by hand (docs/database-role.md); never put one here.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_api') then
    create role app_api nologin bypassrls;
  end if;
end $$;
grant usage on schema public to app_api;
grant select, insert, update, delete on all tables in schema public to app_api;
revoke update, delete, truncate on public.audit_log from app_api;
grant usage, select on all sequences in schema public to app_api;
grant execute on all functions in schema public to app_api;
alter default privileges in schema public grant select, insert, update, delete on tables to app_api;
alter default privileges in schema public grant usage, select on sequences to app_api;
