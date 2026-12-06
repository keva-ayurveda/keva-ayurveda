-- Blog (Keva-owned; see BLOG.md) — Row-Level Security for the five blog tables
-- (migration 0011_blog). Idempotent / re-runnable. Run AFTER 03_hardening.sql.
--
-- Every reader and writer today is the API (Drizzle as the table owner, which bypasses RLS).
-- The policies below only decide what anon/authenticated could read through PostgREST:
-- published posts, every category and tag, and the join rows of published posts. There are
-- deliberately no insert/update/delete policies: posts are written only through the admin API
-- (content.* permissions, body sanitised, audited), never PostgREST.
-- `if exists` so this file still applies on a database that has not run the blog migration yet.

alter table if exists public.blog_posts           enable row level security;
alter table if exists public.blog_categories      enable row level security;
alter table if exists public.blog_tags            enable row level security;
alter table if exists public.blog_post_categories enable row level security;
alter table if exists public.blog_post_tags       enable row level security;

do $$
begin
  if to_regclass('public.blog_posts') is null then
    return;
  end if;

  -- Posts: published only. Drafts (and their bodies) never leave through PostgREST.
  drop policy if exists blog_posts_public_read on public.blog_posts;
  create policy blog_posts_public_read on public.blog_posts
    for select to anon, authenticated using (status = 'published');

  -- Categories and tags are names and slugs only; all of them are public.
  drop policy if exists blog_categories_public_read on public.blog_categories;
  create policy blog_categories_public_read on public.blog_categories
    for select to anon, authenticated using (true);
  drop policy if exists blog_tags_public_read on public.blog_tags;
  create policy blog_tags_public_read on public.blog_tags
    for select to anon, authenticated using (true);

  -- Join rows are public only while their post is, so a draft's categories and tags stay private.
  drop policy if exists blog_post_categories_public_read on public.blog_post_categories;
  create policy blog_post_categories_public_read on public.blog_post_categories
    for select to anon, authenticated using (
      exists (select 1 from public.blog_posts p where p.id = post_id and p.status = 'published')
    );
  drop policy if exists blog_post_tags_public_read on public.blog_post_tags;
  create policy blog_post_tags_public_read on public.blog_post_tags
    for select to anon, authenticated using (
      exists (select 1 from public.blog_posts p where p.id = post_id and p.status = 'published')
    );

  -- Belt and braces. 03_hardening.sql already revokes PostgREST writes on every public table and
  -- sets the default for new ones, but only for tables that existed when it last ran; repeat it
  -- here so the blog tables are covered whichever order the migration and the SQL were applied in.
  revoke insert, update, delete, truncate, references, trigger
    on public.blog_posts, public.blog_categories, public.blog_tags,
       public.blog_post_categories, public.blog_post_tags
    from anon, authenticated;
end
$$;
