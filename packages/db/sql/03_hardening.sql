-- Store engine — table grants and audit-log immutability. Idempotent / re-runnable.
-- Run AFTER 01_rls.sql. Every statement either revokes, re-grants a fixed column list, or uses
-- create-or-replace / drop-if-exists, so applying it twice leaves the same state.

-- ─── 1. PostgREST write grants ─────────────────────────────────────────────────────────────────
-- Supabase grants ALL on every public table to anon and authenticated, so RLS is the only thing
-- between the anon key and a write. Defence in depth: take the write privileges away entirely
-- for both roles, so a policy mistake (or a table that ships without RLS) cannot become a write
-- hole. SELECT stays granted; RLS policies in 01_rls.sql decide which rows are visible.
--
-- Why nothing breaks (checked against the code, Dec 2026):
--   * Every write — cart, checkout, wishlist, addresses, profile, reviews, newsletter, returns,
--     admin catalogue/orders — goes through the API, which connects with DATABASE_URL as the table
--     owner (Drizzle) or with the service_role key. Neither is affected by these revokes.
--   * packages/storefront-kit/src uses the anon key only for SELECTs (catalog.ts, feed.ts:
--     products, collections, product_rating_summary). Its .insert/.update/.delete calls are none.
--   * newsletter_subscribers: the subscribe form posts to POST /v1/newsletter (API), not PostgREST,
--     so anon needs no INSERT re-grant (the old anon insert policy is dropped in 01_rls.sql).
--   * apps/admin/src uses supabase-js only for auth and Storage uploads (storage schema, not
--     public), and calls the API for every table write.
--   * The client storefront (apps/storefront in a client repo) does not query tables directly.
-- If a future feature really needs a PostgREST write, re-grant that one privilege on that one
-- table here, next to the RLS policy that scopes it.
revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public from anon, authenticated;

-- Same for tables created later by migrations (run as this same role). Without this, every new
-- table would arrive with full anon/authenticated CRUD again until someone remembers this file.
alter default privileges in schema public
  revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;

-- profiles: a signed-in user may edit only their own display/contact details and marketing
-- preference (row scoped by profiles_self_update in 01_rls.sql). The table-level revoke above
-- also removed column grants, so re-grant the safe columns here. Deliberately excluded:
-- id, email (mirrors auth.users; changed via Supabase Auth), whatsapp_opt_in / whatsapp_opt_out_at
-- (consent record maintained by the API and the WhatsApp STOP webhook), created_at.
grant update (full_name, phone, marketing_opt_in) on public.profiles to authenticated;

-- variants: RLS picks the rows, but it cannot hide columns, and the table carries staff-only ones
-- (cost_amount is the business's buying price; low_stock_threshold and track_batches are stock
-- planning; HSN and parcel sizes are back-office data). Column privileges do that: take the
-- table-wide SELECT away and grant back only what a storefront reads (storefront-kit catalog.ts and
-- feed.ts, and client storefronts). A column added later is therefore private until it is listed
-- here. The API and admin read variants as the table owner, so they are unaffected.
revoke select on public.variants from anon, authenticated;
grant select (id, product_id, sku, price_amount, compare_at_amount, option1, option2, option3, is_active, position)
  on public.variants to anon, authenticated;

-- ─── 2. Audit log is append-only ───────────────────────────────────────────────────────────────
-- The API (and MCP writes) INSERT rows; nothing in the code updates or deletes them. The trigger
-- applies to every role, including the owner and service_role, so a compromised API key cannot
-- quietly rewrite history. A deliberate retention purge must be done by the owner with
-- `alter table public.audit_log disable trigger audit_log_append_only` in a reviewed session.
create or replace function public.audit_log_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'audit_log is append-only: % is not allowed', tg_op
    using errcode = 'insufficient_privilege';
end;
$$;

drop trigger if exists audit_log_append_only on public.audit_log;
create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row execute function public.audit_log_append_only();

drop trigger if exists audit_log_no_truncate on public.audit_log;
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.audit_log_append_only();

-- Explicit, even though section 1 already covers it, so the intent survives edits to section 1.
revoke update, delete, truncate on public.audit_log from anon, authenticated;
