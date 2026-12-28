# Appointments (Keva-owned)

Decided 24 Dec 2026: appointments are Keva's module, not part of the commerce engine. Keva changes them here, in
this repo, even though the files sit inside engine folders (`apps/api`, `apps/admin`, `packages/db`). Taking
appointments out of the engine itself is done in the engine repo; until then an engine merge can touch these files,
and Keva's version wins.

Changes made here carry the marker `appointments (Keva-owned module, see APPOINTMENTS.md)`, so they can be found
and re-applied after a merge conflict.

## Files

API: `apps/api/src/routes/appointments.ts` (website form), `routes/admin-appointments.ts` (admin list and update),
`lib/appointments.ts`, `lib/appointment-notify.ts`, `lib/swarnabindu-notify.ts`, `lib/staff-alert.ts`,
`jobs/appointment-reminders.ts`, `appointments.test.ts`, `staff-alert.test.ts`, `swarnabindu-notify.test.ts`,
`lib/emails/appointment-reminder.ts`, `appointment-reminder-email.test.ts`.
Admin: `apps/admin/src/pages/Appointments.tsx`, `pages/appointments/filters.ts`, `pages/appointments/EnquiryTagBadge.tsx`.
Database: the `appointments` table in `packages/db/src/schema.ts`, migration `0008_appointments_flag.sql`.
Related Keva modules: enquiries and franchise (see FRANCHISE.md), consultation (see CONSULTATION.md).

## Keva changes so far

- **Reminder by email too** (28 Dec 2026). The reminder job (`jobs/appointment-reminders.ts`) now sends an email to
  the booking's address with each WhatsApp reminder, the same hours before a confirmed appointment (Admin → Settings
  → Appointment reminders, setting `whatsapp_reminders`; Keva uses 24 hours). Each channel is claimed and recorded
  on its own (`reminder:<h>:<time>` and `reminder-email:<h>:<time>` in `answers._notifications`), so each goes once
  and a failed one does not stop the other. The email has the place and the time only. A booking without an email
  gets only the WhatsApp; WhatsApp not set up means email only. The admin card's wording says both.
- **Bookings only on the Appointments page.** Its tabs are New, Upcoming and All, and every list asks for
  `kind=appointment`. Enquiries and call-back requests are on Appointments → Enquiries. The bell links an
  enquiry or call-back to that page (`lib/activity.ts`).
- **Location filter.** `GET /v1/admin/appointments?location=` takes comma-separated place names, any of which may
  appear in the stored location (case-insensitive). The admin's options come from `brand/branches.json`
  (each branch's short name, other spellings and full name when spelt differently) plus Online consultation.
- **Date filter.** `from` / `to` (YYYY-MM-DD) filter the day the list shows: the confirmed day in India time, else
  the preferred date. The admin offers Any date, Today, Tomorrow, Next 7 days, Last 7 days and chosen dates.
- **Staff alert email** (`lib/staff-alert.ts`). Every new enquiry, call-back request and consultation booking emails
  each address in `STAFF_ALERT_EMAILS` (comma-separated; empty = no alerts). It is sent from every place a request
  is saved: the website form (`routes/appointments.ts`), the consultation page's book and pay (`routes/consultation.ts`),
  the website chat (`routes/chat.ts`) and the WhatsApp menu (`lib/whatsapp-bot/process.ts`, after the commit). Once
  per request: `answers._staffAlert` is claimed under a row lock before sending. The email has name, phone, email,
  type, source, branch, preferred date, payment state and an admin link (`ADMIN_BASE_URL`). It never has the concern,
  the typed answers or the note. Keva's list (25 Dec 2026): help@, info@kevaayurveda.com and drkrish123@gmail.com.
- **Enquiry received, on WhatsApp** (`lib/enquiry-notify.ts`, 26 Dec 2026). An enquiry from the website form
  (`routes/appointments.ts`, `kind: "enquiry"`) sends the person the `enquiry_received` template with their name:
  "Namaste Asha, we have received your enquiry with Keva Ayurveda. Our team will call you shortly." The form has no
  email field, so this is their only message. Not sent when WhatsApp is not set up, the "send me updates" box was
  unticked, the number is unusable or opted out (STOP), or test mode does not allow the number. A failed send is
  logged (appointment id and error code) and never fails the enquiry. **Before it can work:** the template in
  `brand/whatsapp/templates.json` must be submitted to Meta and approved (`scripts/whatsapp-templates.mjs --only
  enquiry_received`, see `docs/whatsapp-templates.md`), and `WHATSAPP_ACCESS_TOKEN` must be valid.
- **Enquiry tag and the Swarnabindu poster** (27 Dec 2026; see SWARNABINDU.md). The enquiry form may send a hidden
  `tag`; only `swarnabindu_dates` is accepted (else 400 `fields:['tag']`) and it is saved as `answers._tag`. A tagged
  enquiry sends the `swarnabindu_dates` template (poster image header) from `lib/swarnabindu-notify.ts` instead of
  `enquiry_received`, under the same skip rules (no message, no fallback). If that send fails (for example the template
  is not approved yet, or the poster link cannot be fetched: the API checks it first), `enquiry_received` is sent
  instead. A local test cannot prove the poster send (the check passes locally but Meta cannot reach localhost); the real
  check is the first send after deploy. Staff see a "Swarnabindu dates" badge in Appointments >
  Enquiries; the staff alert email is unchanged.
- Location, date and source are kept in the page address (`?location=&date=&from=&to=&source=`).
- **Earliest confirmation time.** Staff cannot confirm or move an appointment to a past time, or to a day before the
  one the customer booked (`preferred_date`, India time). The admin picker blocks it and the API refuses it
  (`confirmed_for_past`, `confirmed_for_before_booked`).
- **Staff note box empties after a change.** Text typed in the box is saved with a status change (or Save note) and the
  box is cleared. The saved note shows as text above it; new text is added on a new line, and Edit changes or removes it.
