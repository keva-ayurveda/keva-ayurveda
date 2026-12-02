-- Store engine — auth helpers & triggers (Backend §5–6)
-- Run AFTER drizzle migrations have created the tables.

-- Identifies whether the current JWT belongs to active staff.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff_members where user_id = auth.uid() and is_active);
$$;

-- Auto-create a profile row when a new auth user signs up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, phone, full_name)
  values (new.id, new.email, new.phone, new.raw_user_meta_data->>'full_name')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Pre-aggregated star ratings per product. Product grids need an average and a count,
-- never the review text, so aggregating here keeps a card render to one small row per
-- product instead of pulling every review. security_invoker makes the view respect the
-- caller's RLS on product_reviews; the explicit 'approved' filter means unmoderated
-- reviews can never move a public average even if that policy is later loosened.
create or replace view public.product_rating_summary
with (security_invoker = on) as
  select
    product_id,
    round(avg(rating)::numeric, 1)::float8 as average,
    count(*)::int                          as count
  from public.product_reviews
  where status = 'approved'
  group by product_id;

grant select on public.product_rating_summary to anon, authenticated;
