# Consultation booking (Keva-owned)

A `/book-consultation` page that takes a full booking request, optionally takes the online fee through Razorpay,
tells the patient by email and WhatsApp, and replaces the enquiry popup. Built in this repo, not in the commerce
engine. Part of it lives inside engine folders (`apps/api`, `apps/admin`, `packages/*`), which are otherwise
read-only here. This file lists exactly what the module adds there, so the hooks can be re-applied after an engine
merge conflict. Every hook line carries the marker `// consultation (client module, see CONSULTATION.md)`
(or the SQL/JSON equivalent where comments are not possible).

Design: `docs/plans/2026-12-19-consultation-booking.md`.
Status: in progress on branch `feature/consultation-booking`, local and unpushed. Nothing has been run against a
real database, Razorpay, Resend or WhatsApp.

## What it is

- A booking is a row in the existing `appointments` table. Module state lives under `answers._consultation`.
- `consultation_payments` holds the Razorpay order for a booking. Amounts are integer paise.
- Fees are read on the server from the `settings` row `consultation` (`clinicFee` 50000, `onlineFee` 40000 seeded).
  No request field carries an amount.

## Switches

| Switch | Where | Effect |
|---|---|---|
| `appointments` | `feature_flags` table (existing) | Gates the whole module. Off: the consultation routes are refused. |
| `consultation_payments` | `feature_flags` table | Off (default): `pay` is refused and `config` shows no fees. `verify` needs only `appointments`. |

Flags are flipped only by the developer, in the database (`docs/feature-flags.md`).

## Hook lines in engine files

| File | Hook |
|---|---|
| `packages/db/src/schema.ts` | `export * from './schema-consultation';` at the end |
| `packages/db/src/apply-sql.ts` | `'06_consultation.sql'` in `FILES` |
| `packages/db/migrations/meta/_journal.json` | entry idx 14, tag `0014_consultation` |
| `packages/core/src/feature-flags.ts` | the `consultation_payments` entry |

Later tasks append their hook lines here.

## Module-only files

| Area | Files |
|---|---|
| Database | `packages/db/src/schema-consultation.ts`, `packages/db/migrations/0014_consultation.sql` (+ `meta/0014_snapshot.json`), `packages/db/sql/06_consultation.sql` |

## Deploying

Apply migration 0014 before or with the API deploy; the API tolerates its absence. Then run `db:sql` so
`06_consultation.sql` turns on row-level security for the new table.
