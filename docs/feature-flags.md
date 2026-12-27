# Feature flags

A feature flag switches a whole feature on or off for one store: cash on delivery, WhatsApp
sign-in codes, email sign-in, the WhatsApp menu, website bookings. Every flag starts **off**.

Only the store's developer changes a flag, directly in the store's database. The admin panel shows
no flag switches and the API has no route that writes them, so store staff can't turn a feature on
before its setup (accounts, templates, SMTP) is done.

## The flags

The list lives in `packages/core/src/feature-flags.ts` (`FEATURE_FLAGS`). Each flag's
`description` there says what changes when it is on.

| Key | Turns on |
|---|---|
| `cod` | Cash on delivery at checkout (the limits in Settings → COD then apply) |
| `checkout_sign_in` | Orders from signed-in customers only: the API refuses a guest checkout (401 `sign_in_required`). The storefront should show its sign-in step first; make sure a sign-in method works before turning it on |
| `prescriptions` | The admin Prescriptions page and customer prescription uploads. Off never relaxes checkout: while the prescription mode (`store-operations.md` §4) is `upload` or `approved`, prescription-only products still need one, so with the flag off they can't be ordered. Set the mode to `off` as well only if the store sells none |
| `whatsapp_login` | Phone sign-in codes on WhatsApp (needs the approved `login_code` template) |
| `email_login` | "Sign in with email" on the storefront (needs custom SMTP in Supabase, see `auth-otp.md`) |
| `whatsapp_bot` | Replies to incoming WhatsApp messages with the store menu, and bookings from it |
| `appointments` | The storefront booking form and the admin Appointments page |
| `yoga_courses` | The yoga course pages on the storefront and the admin Yoga section; the courses are delivered by the partner named in `YOGA.md` |
| `yoga_payments` | Lets signed-in customers buy a yoga course through Razorpay (also needs the partner's keys on the API host, see `YOGA.md`); off means no new payment can start, but a payment already taken is still confirmed |
| `consultation_payments` | Lets patients pay the consultation fee online through Razorpay on the booking page (also needs `appointments`); off means bookings are still taken but nothing is charged and no fee is shown, and a payment already taken is still confirmed. See `CONSULTATION.md` |

## Switch a flag on or off

In Supabase → SQL Editor for the store's project (or `psql "$DATABASE_URL"`):

```sql
insert into feature_flags (key, enabled, updated_at)
values ('email_login', true, now())
on conflict (key) do update set enabled = excluded.enabled, updated_at = excluded.updated_at;
```

Use `false` to switch it off. Supabase → Table Editor → `feature_flags` works too: edit the
`enabled` cell.

- The key must be one declared in `FEATURE_FLAGS`. Any other key is ignored.
- The API caches flags for 30 seconds, so a change takes effect within half a minute.
  No restart is needed.
- See every flag's current state: `select key, enabled, updated_at from feature_flags order by key;`
  A declared flag with no row is off.
- Flag changes are not written to the admin audit log. Note who changed what in the client's
  handover notes.

## Add a new flag

1. Declare it in `packages/core/src/feature-flags.ts` with `defaultEnabled: false`.
2. Check it in the API with `isFeatureEnabled('key')` (`apps/api/src/lib/feature-flags.ts`):
   the API enforces it.
3. Seed its row, off, in a migration:
   `INSERT INTO "feature_flags" ("key", "enabled") VALUES ('key', false) ON CONFLICT ("key") DO NOTHING;`
4. If the storefront should hide something while it is off, read `storeApi.features()`
   (`GET /v1/features`). That is for display only.
5. Add it to the table above.
