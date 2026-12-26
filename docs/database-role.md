# The API's database role

`packages/db/sql/09_least_privilege.sql` creates `app_api`: rows only, no table changes, and no way to edit the audit log.
Migrations and `pnpm db:sql` keep using the `postgres` connection string, from a developer's machine only.

Switching the live API to it (about five minutes, no downtime):

1. Generate a long random password in your password manager (letters and digits only, so the URL needs no escaping).
2. In the Supabase SQL editor run `alter role app_api with login password '<password>';`
3. On Render, copy the current `DATABASE_URL` value somewhere safe, then change two parts of it: the user `postgres.<project-ref>`
   becomes `app_api.<project-ref>`, and the password becomes the new one. Host, port and database stay the same.
4. After the deploy, check the shop, a cart, an appointment booking and the admin's Orders page.
5. To undo, put the old `DATABASE_URL` back.

A new table is covered automatically when `postgres` creates it (default privileges).
