# Swarnabindu dates by WhatsApp from the enquiry form: design

Date: 27 Dec 2026. Status: awaiting approval.

## Why

Parents ask Keva for the Swarnabindu Prashana dates. The website should answer that automatically: they submit
the usual enquiry form from the Swarnabindu page, and they get a WhatsApp greeting with the current dates poster
attached. Staff no longer have to send the poster by hand.

## Goals

- On the Swarnabindu page, the "Enquire now" button becomes "Enquire about dates". It opens the same enquiry popup,
  pre-filled with "Hello, please share the upcoming Swarnabindu Prashana dates."
- The enquiry carries a hidden tag, `swarnabindu_dates`. It is set by the button, not read from the message text,
  so editing the message changes nothing.
- An enquiry with that tag gets a new WhatsApp template, `swarnabindu_dates`, instead of `enquiry_received`. The
  template has an image header (the current poster) and this body text:
  > Hello {{1}}, thank you for your interest in Swarnabindu Prashana at Keva Ayurveda. The upcoming dates are in the
  > image above. Reply here or call us to book a slot.
- Meta approves the template once. The text names no year, and the image is supplied at each send.
- The admin shows a "Swarnabindu dates" label on tagged enquiries (Appointments > Enquiries).

## Non-goals

- No reminders before each Swarnabindu date (user decision).
- The staff alert email does not show the tag (user decision). It stays as it is.
- No WhatsApp keyword auto-reply ("Swarnabindu" typed into the chat). Possible later.
- No PDF. The poster image is what gets sent.

## Anti-goals

- A general enquiry must never get the poster, and a dates request must never be left with no reply.
- Meta must not need a new approval each year.

## Approaches considered

1. **Hidden tag set by the button (chosen).** Reliable, whatever the person types.
2. Detecting "Swarnabindu" in the message text. Rejected: deleting the pre-filled text loses the poster, and
   unrelated messages that mention Swarnabindu would get it.
3. A separate new button and form. Rejected: the user wanted to reuse "Enquire now" and the existing popup.

## Rules

- The same skip rules as `enquiry_received` apply: WhatsApp not set up, the "send me updates" box unticked, an
  unusable number, an opted-out number (STOP), or a number not on `WHATSAPP_TEST_RECIPIENTS` while that is set.
- If the poster template fails to send (for example, not approved yet, or Meta can't fetch the image), send
  `enquiry_received` instead, so the person still gets a reply. Log the appointment id and an error code only.
- The image is the poster saved in Content > Swarnabindu, or the built-in poster if none is saved. It must be a JPEG
  or PNG at a public URL, because WhatsApp rejects WebP.
- The enquiry is saved, consented to and alerted exactly as today. Only the WhatsApp message differs.

## Where the changes go

**Engine repo** (every store can use image templates later; pulled into Keva with `git fetch engine && git merge
engine/main`):
- `apps/api/src/lib/whatsapp.ts`: `sendTemplate` accepts an image header (a public link), building
  `{type:'header', parameters:[{type:'image', image:{link}}]}`. Unit test for the payload.
- `scripts/whatsapp-templates.mjs`: submits templates with an IMAGE header. Meta requires a sample image, uploaded
  through the Resumable Upload API with `WHATSAPP_APP_ID` to get a `header_handle`. The template JSON names a local
  sample file. `--dry-run` shows it.

**keva-ayurveda** (appointments are Keva-owned; changes marked as in APPOINTMENTS.md and SWARNABINDU.md):
- Storefront:
  - `content/swarnabindu.ts`: the new button label and pre-filled text;
  - `EnquiryButton` and the popup: pass the tag through to the form submission;
  - the enquiry dialog: send the tag.
- API:
  - `lib/appointments.ts`: an optional `tag` in the website schema, allowing only `swarnabindu_dates`, saved in
    the appointment's `answers` JSON (no migration);
  - `routes/appointments.ts`: choose the poster notice or the plain notice.
- API, new `lib/swarnabindu-notify.ts`: works out the poster URL (the saved JPEG copy, or the built-in poster's
  JPEG on the site URL), sends `swarnabindu_dates`, and falls back to `enquiry_received`. Unit tests for the choice
  and the fallback.
- JPEG copy of the poster:
  - the admin Swarnabindu tab also uploads a JPEG version when staff upload a poster (converted in the browser),
    saved as `poster.jpegUrl`;
  - the API's poster rules accept `jpegUrl`;
  - the built-in poster gets `public/swarnabindu/dates-2027.jpg`.
- Admin, `pages/Appointments.tsx`: a "Swarnabindu dates" label on tagged enquiries. The admin list route returns
  the tag only, never other answers.
- `brand/whatsapp/templates.json`: the `swarnabindu_dates` template (UTILITY, en_US, IMAGE header with a sample
  poster).
- Docs: APPOINTMENTS.md and SWARNABINDU.md get a short note.

## Rollout

1. Engine change merged, then pulled into keva-ayurveda.
2. Submit `swarnabindu_dates` to the test account, then to Keva's account, together with the other 16 templates.
   The wording is shown to the user first.
3. Until it is approved, tagged enquiries get `enquiry_received` through the fallback, so nothing breaks.

## Left to the builder

- The label's exact look in the admin (follow the existing badges).
- JPEG quality and size for the poster copy (keep it under WhatsApp's 5 MB image limit).
