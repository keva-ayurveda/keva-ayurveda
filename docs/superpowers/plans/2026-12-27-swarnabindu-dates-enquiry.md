# Swarnabindu dates by WhatsApp: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "Enquire about dates" on the Swarnabindu page sends a tagged enquiry. The person gets the current poster on
WhatsApp, and staff see a "Swarnabindu dates" label in the admin.

**Architecture:** The engine learns to send templates with an image header and to submit them to Meta (two repos:
engine first, then merged into Keva). In Keva:
- the storefront passes a hidden tag through the existing enquiry popup;
- the API saves it in `answers._tag` and picks the poster template (falling back to `enquiry_received`);
- the admin saves a JPEG copy of the poster, because WhatsApp rejects WebP.

**Tech Stack:** Fastify + zod + drizzle (apps/api), Next.js storefront, React admin, Node `node:test` via `tsx --test`,
WhatsApp Cloud API v23.0.

**Spec:** `docs/superpowers/specs/2026-12-27-swarnabindu-dates-enquiry-design.md`

## Global Constraints

- Engine repo: `TheCoderHouse/commerce-engine`, cloned to `~/tech/commerce-engine`. Work on a branch
  `feature/whatsapp-image-header`. Never push `main`. Push the branch only when the user says so, then give the PR link.
- keva-ayurveda: **no commits and no pushes until the user asks.** Steps marked "Checkpoint" are where a commit would
  go. Leave them uncommitted.
- keva-ayurveda: `brand/whatsapp/templates.json` and `scripts/whatsapp-templates.mjs` already have the user's own
  uncommitted changes (the yoga templates). Keep them: add to these files, never rewrite them.
- Engine changes keep the engine client-neutral: no "Swarnabindu", "Keva" or Keva URLs in engine files.
- Keva changes inside engine folders carry a marker comment: `swarnabindu (Keva-owned; see SWARNABINDU.md)` or
  `appointments (Keva-owned module, see APPOINTMENTS.md)`.
- The tag value is exactly `swarnabindu_dates`. It is saved as `answers._tag`. The template name is
  `swarnabindu_dates`, category utility, language `en_US`.
- Template body, exactly: `Hello {{1}}, thank you for your interest in Swarnabindu Prashana at Keva Ayurveda. The
  upcoming dates are in the image above. Reply here or call us to book a slot.`
- Button label: `Enquire about dates`. Pre-filled message: `Hello, please share the upcoming Swarnabindu Prashana
  dates.`
- The staff alert email is unchanged.
- The WhatsApp image must be a JPEG or PNG, at most 5 MB, at a public https URL.
- Logs carry the appointment id and an error code only: never the phone, name or message.
- `pnpm check` (typecheck, lint, test, boundaries) must pass in each repo before handover.

## Review Focus

1. **A tagged enquiry while `swarnabindu_dates` isn't approved yet** (Meta error 132001). The person still gets
   `enquiry_received`. Test in Task 4.
2. **A poster saved before this change** (no `jpegUrl`, WebP `url`). Send the built-in JPEG instead, never the WebP.
   Test in Task 4.
3. **A forged tag** (any value other than `swarnabindu_dates`). The API refuses it with 400 `fields:['tag']`. A
   general enquiry never gets the poster. Test in Task 3.
4. **"Send me updates" unticked, or the number has sent STOP, on a tagged enquiry.** No message at all, and no
   fallback either. Test in Task 4.
5. **The person deletes the pre-filled text.** The tag still goes, and the poster is still sent. Test in Task 5.

---

### Task 1 (engine): image header in `sendTemplate`

**Files** (in `~/tech/commerce-engine`):
- Modify: `apps/api/src/lib/whatsapp.ts`
- Test: `apps/api/src/whatsapp-template-components.test.ts` (new)

**Interfaces:**
- Produces:
  - `SendTemplateInput.headerImage?: { link: string }`;
  - the exported pure function `buildTemplateComponents(input: SendTemplateInput): TemplateComponent[]`;
  - `TemplateComponent.parameters` widened to `({ type: 'text'; text: string } | { type: 'image'; image: { link: string } })[]`.

- [ ] **Step 1:** `git clone git@github.com:TheCoderHouse/commerce-engine.git ~/tech/commerce-engine && cd ~/tech/commerce-engine && git switch -c feature/whatsapp-image-header && pnpm install`
- [ ] **Step 2: Write the failing tests**
  - `image header: one header component with the link` asserts
    `buildTemplateComponents({to:'919876543210', template:'t', headerImage:{link:'https://x.test/a.jpg'}, bodyParams:['Asha']})`
    deep-equals
    `[{type:'header',parameters:[{type:'image',image:{link:'https://x.test/a.jpg'}}]},{type:'body',parameters:[{type:'text',text:'Asha'}]}]`.
  - `text header unchanged` asserts that `headerParams:['A']` still gives `[{type:'header',parameters:[{type:'text',text:'A'}]}]`.
  - `image and text header together throw` asserts that `headerImage` plus `headerParams` throws `/one header/`.
  - `no params gives no components` asserts that `{to, template}` gives `[]`.
- [ ] **Step 3:** Run `pnpm --filter api exec tsx --test src/whatsapp-template-components.test.ts`. Expected: FAIL,
  because `buildTemplateComponents` is not exported.
- [ ] **Step 4:** Move the component building out of `sendTemplate` into `buildTemplateComponents`, add `headerImage`,
  and make `sendTemplate` call it. Document `headerImage` in the JSDoc: "a public https JPEG/PNG for templates whose
  approved header is IMAGE".
- [ ] **Step 5:** Run the test again. Expected: PASS. Then run `pnpm check`. Expected: all green.
- [ ] **Step 6:** `git commit -am "feat(whatsapp): templates with an image header"`

### Task 2 (engine): submit IMAGE-header templates

**Files** (in `~/tech/commerce-engine`):
- Modify: `scripts/whatsapp-templates.mjs`, `docs/whatsapp-templates.md`
- Create: `scripts/fixtures/image-header.json`, `scripts/fixtures/sample.jpg` (any small JPEG, under 100 KB)

**Interfaces:**
- Produces: the template entry field `"header": { "format": "IMAGE", "exampleFile": "<path relative to the JSON file>" }`.

- [ ] **Step 1:** Create the fixture: one utility template `image_header_example` with
  `"header":{"format":"IMAGE","exampleFile":"sample.jpg"}`, a body with `{{1}}`, and `bodyExamples:["Asha"]`.
- [ ] **Step 2:** Run `node scripts/whatsapp-templates.mjs scripts/fixtures/image-header.json --dry-run`. Expected
  today: the payload has no HEADER component. This is the failing state.
- [ ] **Step 3:** Add validation in `validate()` (utility only):
  - `header.format` must be `IMAGE`;
  - `exampleFile` must exist (resolved against the JSON file's folder);
  - the file must end in `.jpg`, `.jpeg` or `.png`;
  - the file must be at most 5 MB.

  Each check failing adds an error. Authentication templates with a `header` are refused.
- [ ] **Step 4:** In `toPayload`, put `{type:'header', format:'IMAGE', example:{header_handle:[handle]}}` first in
  `components`. In a dry run, `handle` is the string `<uploaded on submit: sample.jpg>`. When submitting, add
  `async function uploadSample(absPath)` and call it before the POST, only for templates that are not skipped as
  existing. It uses the Resumable Upload API:
  1. `POST https://graph.facebook.com/{version}/{WHATSAPP_APP_ID}/uploads?file_name=&file_length=&file_type=`
     with the bearer token, giving `{id}`.
  2. `POST https://graph.facebook.com/{version}/{id}` with headers `authorization: OAuth <token>`, `file_offset: 0`
     and the file bytes as the body, giving `{h}`.
  3. Return `h`.

  If `WHATSAPP_APP_ID` is missing and an IMAGE template needs submitting, report an error.
- [ ] **Step 5:** Run the dry run again. Expected: exit 0, and the payload starts with the HEADER component and the
  placeholder handle. A fixture copy with `exampleFile:"missing.jpg"` exits 1 with a "not found" error.
- [ ] **Step 6:** Document the `header` field and the `WHATSAPP_APP_ID` requirement in `docs/whatsapp-templates.md`.
  Run `pnpm check`.
- [ ] **Step 7:** `git commit -am "feat(whatsapp-templates): IMAGE header templates with a sample upload"`. Stop and
  ask the user before `git push -u origin feature/whatsapp-image-header`, then give the PR link
  `https://github.com/TheCoderHouse/commerce-engine/pull/new/feature/whatsapp-image-header`.
- [ ] **Step 8 (after the user merges):** In keva-ayurveda:
  1. `git remote add engine git@github.com:TheCoderHouse/commerce-engine.git` (if it's missing).
  2. `git fetch engine && git merge engine/main`. The user's uncommitted changes to `scripts/whatsapp-templates.mjs`
     must be stashed first and reapplied after (`git stash push -- scripts/whatsapp-templates.mjs
     brand/whatsapp/templates.json`, merge, `git stash pop`), resolving overlaps by keeping both.

  Until the PR is merged, Keva Tasks 3 to 7 may run against a local copy. Apply the same two engine commits to
  keva-ayurveda with `git -C ~/tech/keva-ayurveda apply` on the engine diff, so the merge later is a no-op.

### Task 3 (Keva API): accept and save the tag

**Files:**
- Modify: `apps/api/src/lib/appointments.ts` (`websiteAppointmentSchema`), `apps/api/src/routes/appointments.ts`
- Test: `apps/api/src/appointments.test.ts`

**Interfaces:**
- Produces:
  - `export const ENQUIRY_TAGS = ['swarnabindu_dates'] as const`;
  - `export type EnquiryTag = (typeof ENQUIRY_TAGS)[number]`;
  - `WebsiteAppointment.tag?: EnquiryTag`;
  - the saved row's `answers` is `{ _tag: 'swarnabindu_dates' }` when tagged, `{}` otherwise.

- [ ] **Step 1: Failing tests** in `appointments.test.ts`:
  - `parseWebsiteAppointment` with `{...validEnquiry, tag:'swarnabindu_dates'}` gives `kind:'ok'` and
    `data.tag === 'swarnabindu_dates'`;
  - with `tag:'free_poster'` it gives `{kind:'invalid', fields:['tag']}`;
  - with no tag, `data.tag === undefined`.
- [ ] **Step 2:** Run `pnpm --filter api exec tsx --test src/appointments.test.ts`. Expected: FAIL, because of strict
  schema "Unrecognized key".
- [ ] **Step 3:** Add `tag: z.enum(ENQUIRY_TAGS).optional()` to the schema, with the appointments marker comment. In
  the route, insert `answers: d.tag ? { _tag: d.tag } : {}`.
- [ ] **Step 4:** Run the tests. Expected: PASS. Checkpoint (no commit).

### Task 4 (Keva API): send the poster

**Files:**
- Create: `apps/api/src/lib/swarnabindu-notify.ts`
- Modify:
  - `apps/api/src/routes/appointments.ts` (the enquiry branch);
  - `apps/api/src/lib/swarnabindu.ts` (`swarnabinduPoster` gets `jpegUrl: z.string().trim().url().max(1000).optional()`).
- Test: `apps/api/src/swarnabindu-notify.test.ts`

**Interfaces:**
- Consumes:
  - `sendTemplate({ ..., headerImage })` from Task 1;
  - `EnquiryNotice`, `enquiryNoticeSkip`, `enquiryNoticeParams`, `notifyEnquiryReceived`, `ENQUIRY_TEMPLATE` from
    `lib/enquiry-notify.ts`;
  - `readSwarnabindu` and `SWARNABINDU_KEY` from `lib/swarnabindu.ts`;
  - `brand.siteUrl`.
- Produces:
  - `export const SWARNABINDU_TEMPLATE = { name: 'swarnabindu_dates', language: 'en_US' } as const`;
  - `export const BUILT_IN_POSTER_JPEG = '/swarnabindu/dates-2027.jpg'`;
  - `export function posterJpegUrl(saved: SwarnabinduData | null, siteUrl: string): string`, which is pure;
  - `export function isTemplateMissing(err: unknown): boolean`, which is pure and true for `WhatsAppError` codes
    `132001` (template does not exist) and `132000` (parameter mismatch);
  - `export async function notifySwarnabinduDates(appointmentId: string, to: EnquiryNotice, log: BotLog): Promise<void>`,
    which never throws.

- [ ] **Step 1: Failing tests:**
  - `posterJpegUrl(null, 'https://k.test')` gives `'https://k.test/swarnabindu/dates-2027.jpg'`.
  - A saved poster with `jpegUrl:'https://s.test/p.jpg'` gives that URL.
  - A saved poster with no `jpegUrl` and `url` ending `.webp` gives the built-in URL.
  - A saved poster with no `jpegUrl` and `url` ending `.jpg` gives that `url`.
  - `isTemplateMissing(new WhatsAppError('x',{code:'132001',httpStatus:404}))` is true. For code `'131026'` it is false.
  - The `brand/whatsapp/templates.json` entry `swarnabindu_dates` exists, with `header.format === 'IMAGE'`, exactly
    one `{{1}}`, and a body equal to the Global Constraints text.
- [ ] **Step 2:** Run `pnpm --filter api exec tsx --test src/swarnabindu-notify.test.ts`. Expected: FAIL (the module
  is missing).
- [ ] **Step 3:** Implement `notifySwarnabinduDates`:
  1. Use the same order of skip checks as `notifyEnquiryReceived`: `enquiryNoticeSkip`, then `isPhoneOptedOut`,
     then `isAllowedRecipient`. Any skip returns without a fallback.
  2. Read the active `content_blocks` row for `SWARNABINDU_KEY` (the same query as `routes/swarnabindu.ts`). A read
     failure counts as `null`.
  3. Call `sendTemplate` with `headerImage: { link: posterJpegUrl(...) }` and `bodyParams: enquiryNoticeParams(to)`,
     with a 10 s timeout.
  4. On any send error, log `{appointment, err: code}` with "swarnabindu: poster not sent", then call
     `notifyEnquiryReceived(appointmentId, to, log)`.

  Every send error falls back, not only `isTemplateMissing`. `isTemplateMissing` only picks the log wording.
- [ ] **Step 4:** In the route, inside `if (d.kind === 'enquiry')`, call `notifySwarnabinduDates` when
  `d.tag === 'swarnabindu_dates'`, else `notifyEnquiryReceived`. Add the appointments marker.
- [ ] **Step 5:** Add the template to `brand/whatsapp/templates.json`, after `enquiry_received`, without touching the
  yoga entries:
  `{"name":"swarnabindu_dates","category":"utility","header":{"format":"IMAGE","exampleFile":"samples/swarnabindu-dates.jpg"},"body":"<Global Constraints text>","bodyExamples":["Asha"]}`.
  Create `brand/whatsapp/samples/swarnabindu-dates.jpg` from `apps/storefront/public/swarnabindu/dates-2027.webp`,
  converted to JPEG, quality 85, longest side 1600 px, under 5 MB.
- [ ] **Step 6:** Run the tests. Expected: PASS. Then run
  `node scripts/whatsapp-templates.mjs brand/whatsapp/templates.json --dry-run --only swarnabindu_dates`. Expected:
  valid, and the payload has the HEADER component. Checkpoint.

### Task 5 (Keva storefront): button, popup and tag

**Files:**
- Modify:
  - `apps/storefront/src/content/swarnabindu.ts` (`enquire`, `enquiryAbout`, `enquiryMessage`, plus `enquiryTag`);
  - `apps/storefront/src/components/swarnabindu/swarnabindu-page.tsx`;
  - `apps/storefront/src/components/enquiry/enquiry-button.tsx`;
  - `apps/storefront/src/lib/enquiry-popup.ts` (`openEnquiry`, `toEnquiryInput`);
  - `apps/storefront/src/components/enquiry/enquiry-popup.tsx`;
  - `apps/storefront/src/components/enquiry/enquiry-dialog.tsx`.
- Test: `apps/storefront/src/lib/enquiry-popup.test.ts` (extend it, or create it if it's missing)

**Interfaces:**
- Consumes: the API tag `swarnabindu_dates` (Task 3).
- Produces:
  - `openEnquiry(message?: string, tag?: EnquiryTag): void`, whose event detail becomes `{ message: string; tag?: EnquiryTag }`;
  - `EnquiryButton` prop `tag?: EnquiryTag`;
  - `EnquiryDialog` prop `tag?: EnquiryTag`;
  - `toEnquiryInput(v, website?, tag?)`, which adds `tag` to the body only when it's given;
  - `type EnquiryTag = 'swarnabindu_dates'`, declared in `lib/enquiry-popup.ts`.

- [ ] **Step 1: Failing tests:**
  - `toEnquiryInput(values, '', 'swarnabindu_dates').tag === 'swarnabindu_dates'`.
  - With `message: ''`, the tag is still present and `topic` is absent (Review Focus 5).
  - `toEnquiryInput(values)` has no `tag` key.
- [ ] **Step 2:** Run `pnpm --filter storefront exec tsx --test src/lib/enquiry-popup.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the interfaces. Then set the content:
  - `enquire: "Enquire about dates"`;
  - `enquiryMessage: "Hello, please share the upcoming Swarnabindu Prashana dates."` (used for both the popup and
    the WhatsApp fallback link);
  - `enquiryTag: "swarnabindu_dates"`.

  The page passes `tag={swarnabindu.enquiryTag}` and `about={swarnabindu.enquiryMessage}`. Mark each change in the
  storefront with a short comment pointing to SWARNABINDU.md. The timed popup and every other `EnquiryButton` send
  no tag.
- [ ] **Step 4:** Run the tests. Expected: PASS. Then run `pnpm --filter storefront exec tsc --noEmit`. Expected: no
  errors. Checkpoint.

### Task 6 (Keva admin): JPEG copy of the poster, and the label

**Files:**
- Modify:
  - `apps/admin/src/lib/swarnabindu-api.ts` (`uploadSwarnabinduPoster`, the `SwarnabinduPoster` type);
  - `apps/admin/src/pages/swarnabindu/SwarnabinduTab.tsx` (keep `jpegUrl` when saving);
  - `apps/admin/src/pages/Appointments.tsx` (render the badge next to `ConsultationBadge`, in both places).
- Create: `apps/admin/src/pages/appointments/EnquiryTagBadge.tsx`
- Create: `apps/storefront/public/swarnabindu/dates-2027.jpg` (the same JPEG as Task 4's sample)

**Interfaces:**
- Consumes: `answers._tag` (Task 3), and `poster.jpegUrl` accepted by the API (Task 4).
- Produces:
  - `uploadSwarnabinduPoster(file)` returns `{ url, width, height, jpegUrl }`;
  - `EnquiryTagBadge({ answers }: { answers: Record<string, unknown> | null | undefined })`, which renders
    `<span className="badge">Swarnabindu dates</span>` when `answers?._tag === 'swarnabindu_dates'`, and otherwise
    renders nothing.

- [ ] **Step 1:** In `uploadSwarnabinduPoster`, after the WebP upload:
  1. Draw the prepared image on a canvas.
  2. Call `canvas.toBlob(cb, 'image/jpeg', 0.85)`.
  3. Upload the blob to `swarnabindu/<same uuid>.jpg` with `contentType: 'image/jpeg'`.
  4. Return its public URL as `jpegUrl`.

  If the JPEG blob is over 5 MB, try again at quality 0.7. If the JPEG upload fails, throw, so staff see the error
  and nothing half-saved is kept.
- [ ] **Step 2:** Make sure `jpegUrl` is kept through the tab's form state and sent in the `PUT`.
- [ ] **Step 3:** Add `EnquiryTagBadge` and render it next to `<ConsultationBadge answers={...} />` at both call sites,
  with the appointments marker.
- [ ] **Step 4:** Add the built-in `dates-2027.jpg`.
- [ ] **Step 5:** Run `pnpm --filter admin exec tsc --noEmit` and `pnpm --filter api exec tsx --test src/swarnabindu.test.ts`.
  Expected: both pass (an existing poster without `jpegUrl` is still valid). Checkpoint.

### Task 7 (Keva): docs, full check, end-to-end on the test number

**Files:**
- Modify: `SWARNABINDU.md` (JPEG copy, the "Enquire about dates" flow, the new files), `APPOINTMENTS.md` (the
  `answers._tag` row, the poster notice and its fallback)

- [ ] **Step 1:** Update both docs with the behaviour from the spec, and list the new files in their Files tables.
- [ ] **Step 2:** Run `pnpm check`. Expected: typecheck, lint, test and boundaries all green.
- [ ] **Step 3:** Submit to the test account only, after showing the user the wording:
  `WHATSAPP_WABA_ID=1535955901720147 node --env-file=.env scripts/whatsapp-templates.mjs brand/whatsapp/templates.json --only swarnabindu_dates`.
  Expected: "created", status PENDING, later APPROVED.
- [ ] **Step 4:** Restart the local API. On the local storefront, open `/swarnabindu`, click "Enquire about dates" and
  submit with 93373 65821. Expected:
  - WhatsApp from the test number with the poster image and the body text;
  - the admin's Enquiries list shows the "Swarnabindu dates" label;
  - no change to the staff email.

  Before approval, the same steps give the `enquiry_received` message (the fallback).
- [ ] **Step 5:** Report to the user. Nothing is committed in keva-ayurveda until they ask.
