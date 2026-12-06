# Plan: one WhatsApp number for support Q&A, bookings, order updates and login codes

Written 2026-12-06. Replaces `whatsapp-bot-and-ordering.md` (2026-12-05), whose bot and appointments phases carry over
unchanged as Phases 1-4.

- Engine repo: `~/Developer/commerce-engine`. Work on a new branch, `feature/whatsapp-cloud-api`, cut from
  `feature/store-backend-admin` (HEAD `8d567cb`, which Keva already runs).
- Client repo: `~/Developer/CODERHOUSE/keva-ayurveda`.
- Each phase fits one session and stands on its own. Read the phase's references before writing code.

## Primary goal

A Keva customer uses **one** official WhatsApp number for everything:

- **Support.** They tap through a menu of predefined questions and get instant answers. They can book a consultation,
  which appears in the admin's Appointments page for staff to confirm. Anything the menu can't answer goes to a person.
- **Order updates.** Confirmed, shipped and delivered arrive on the same number.
- **Login.** They sign in to the store with a code sent on WhatsApp. If WhatsApp can't deliver it, they get the code
  another way.

## Decisions

- **One number (A) for support, bookings, order updates, reminders and login codes.** Number A moves off loop2.ai
  (an unofficial linked-device tool) to the official Cloud API.
  - Number B, where staff handle prescriptions by hand, stays as it is.
  - The bot's handoff sends people to number B.
- **Appointment reminders are utility templates.** They carry no offers. There are no sales follow-ups and no
  marketing broadcasts in this plan.
- **Engine first, and behind flags.**
  - Generic code lives in the engine, behind flags that start off:
    - `whatsapp_bot`: the menu and appointments.
    - `whatsapp_login`: WhatsApp login codes.
  - Order updates stay switched on by env, as today.
  - Keva's wording, menu, template texts and media are data kept in Keva's repo.
- **One `appointments` table** with `kind` = `appointment` | `enquiry` | `callback`, carried over from the previous
  plan.
- **Predefined Q&A is part of the menu.** An answer is a menu node that sends text or media, followed by "Back to menu"
  and "Talk to us" buttons. No AI.
- **Login codes go through Supabase's Send SMS hook,** which the engine already has.
  - The hook sends a WhatsApp **authentication template** with a copy-code button.
  - If WhatsApp isn't possible for that phone, it falls back to MSG91 SMS.
  - The login page always offers "use email instead". Email codes already work in the engine.
- **Users are keyed by BSUID in the bot.** Authentication templates must go to a phone number: sending to a BSUID
  returns error 131062.
- **Dropped:** ordering or paying inside the chat. WhatsApp policy §4 prohibits selling medicines in chat.

## Facts that shape the design (Phase 0)

**Already built: order updates are about 80% done in the engine.**
- `notifyOrderEvent` sends 7 templates on real order changes:
  - `order_confirmation`, `delivery_update`, `out_for_delivery`, `order_delivered`, `order_cancelled`,
    `refund_initiated`, `cod_confirm`.
- It honours opt-in at checkout and on the profile, and the test allowlist.
- Each send is logged in `notification_log` and deduplicated.
- Status webhooks update that log.
- The admin order page has a "WhatsApp updates" card with Resend.

**Gaps in order updates:**
- The approved template texts are written down nowhere; only code comments describe them.
- There is no script that creates the templates.
- A guest's STOP does nothing. `applyOptOut` updates `profiles` only, and Keva checkout is always guest.
- Skipped sends aren't logged.
- There are no tests.
- `WHATSAPP_ORIGIN_LABEL` is missing from env and config.
- `render.yaml` lacks `WHATSAPP_TEST_RECIPIENTS` and `WHATSAPP_API_VERSION`.

**Keva has no customer login today.**
- The storefront has no `/account` or login page, and no Supabase client.
- Checkout is guest-only and sends no bearer token.
- The engine already has the parts:
  - storefront-kit `AuthProvider`, `useAuth`, `useEmailOtp`, `signInWithGoogle`
    (`packages/storefront-kit/src/react/auth.tsx`);
  - customer routes `GET /v1/orders`, `GET /v1/orders/:id` and `/v1/account/addresses` (`routes/orders.ts` L146-376);
  - `claimUnlinkedOrders`, which attaches past guest orders to a verified phone or email (`routes/orders.ts` L45-66);
  - the Send SMS hook at `POST /v1/auth/hooks/send-sms`, which sends through MSG91 (`routes/auth-hooks.ts`).

**Authentication templates:**
- Their body is fixed preset text: "<code> is your verification code." You can add "For your security, do not share
  this code." and "This code expires in N minutes."
- The code goes into **both** the body parameter and the URL button parameter, at most 15 characters.
- No URLs, media or emoji are allowed.
- `code_expiration_minutes` is 1-90. `message_send_ttl_seconds` is 30-900; set it no higher than the code's expiry.
- In India they cost ₹0.115 per delivered message, the same as utility.

**Messaging limits:**
- A new business portfolio can reach **250 unique people per 24 h** outside the customer-service window. This counts
  order updates, reminders **and login codes**.
- Business verification raises it to 2,000, and it scales automatically after that.

**The Supabase Send SMS hook:**
- Payload: `{user, sms:{otp, phone, sms_type}}`. Send to `sms.phone`, not `user.phone`: on a phone change,
  `user.phone` is still the old number. `sms.phone` has no "+".
- Budget: 5 s in total. An empty 200 response means success.
- Signed with Standard Webhooks (`v1,whsec_...`), which the engine already verifies.
- `channel:'whatsapp'` in `signInWithOtp` is **not** passed to the hook, so the engine has to decide the channel
  itself.
- The project's default SMS rate limit is **30 per hour**, and it counts hook sends. It must be raised.
- The Phone provider must be on.

**Failure signal:**
- "Not on WhatsApp" arrives later, as a `failed` status webhook with error **131026**. It is not in the send response.
- So fallback for the next attempt is driven by that webhook, never by waiting inside the hook.

**India SMS:**
- Sending SMS in India needs TRAI DLT registration: the business, a sender header and the content template. That takes
  days.
- Until it's done, email is the fallback.

**Carried over from the 2026-12-05 research, still true:**
- Every bot reply is billed (1,000 free a month).
- Meta doesn't guarantee message order (use the outbox).
- Reply to webhooks in about 250 ms and deduplicate on the `wamid`.
- Messages more than 24 h after the customer's last message need a template.

---

## Phase 0: Documentation discovery (done 2026-12-06)

> **How this serves the primary goal:** every later phase uses the engine's real code and Meta's and Supabase's real
> APIs, so nothing has to be rebuilt after a wrong guess.

### Allowed APIs: engine (every name exists today)

| Area | Use | Where |
|---|---|---|
| Sending templates | `sendTemplate({to, template, languageCode?, bodyParams?, headerParams?, buttonUrlParam?})` → `{messageId, waId}`. The button is always `index:'0'`, `sub_type:'url'`. `WhatsAppError` has `.retryable`; `explainErrorCode()` | `apps/api/src/lib/whatsapp.ts` L47-63, L70-123, L129-210 |
| Config and test mode | `whatsappConfigured`, `isAllowedRecipient`, `WHATSAPP_TEST_RECIPIENTS` | `whatsapp.ts` L20, L28-38 |
| Order updates | `notifyOrderEvent(orderId, event, opts)` → `NotifyResult`; `TEMPLATES` L34-42; `buildParams` L259-350; `clean()` (≤30 characters, one line) L76-85; send-and-log L178-245; `applyStatusCallback` L392-433; `applyOptOut` L439-451; `OPT_OUT_KEYWORDS` L453; `resolveOrderFromMessageContext` L460 | `apps/api/src/lib/notifications.ts` |
| Order update triggers | `orders.ts:237`, `checkout.ts:573`, `admin.ts:1262,1388,1545,1609`, `tracking.ts:163,165`, `refunds.ts:174` | as listed |
| Notification log | `notification_log` (dedupeKey unique; status enum includes `skipped`) | `packages/db/src/schema.ts` L973-1012; RLS `01_rls.sql` L153-156 |
| Admin card | `OrderNotifications.tsx`, `useOrderNotifications`, `GET/POST /v1/admin/orders/:id/notifications[/resend]` | `apps/admin/src/components/OrderNotifications.tsx`; `admin.ts` L1268-1295 |
| WhatsApp webhook | GET handshake L229-239; POST with HMAC check, `statuses[]` → `applyStatusCallback` L265-271, opt-out L285-289, COD replies L293-304, everything else logged without text L306-312 | `apps/api/src/routes/webhooks.ts` |
| Webhook idempotency | `webhookEvents` unique `(provider, eventId)`, `onConflictDoNothing` | `webhooks.ts` L127-139; schema L683-696 |
| Send SMS hook | `POST /v1/auth/hooks/send-sms`: Standard Webhooks check L40-83, handler L92-174, `sendOtpSms(to, otp, log)` | `apps/api/src/routes/auth-hooks.ts`; `apps/api/src/lib/msg91.ts` L76-146 |
| Customer auth | `getAuthUser(req)`, `requireAuth`, `toAuthUser` (keeps a phone only when `phone_confirmed_at` is set) | `apps/api/src/lib/auth.ts` L260-351 |
| Customer routes | `GET /v1/orders`, `GET /v1/orders/:id`, `/v1/account/addresses`, `claimUnlinkedOrders` | `apps/api/src/routes/orders.ts` L45-66, L146-376 |
| Storefront auth | `AuthProvider({getSupabase})`, `useAuth()`, `useEmailOtp` (L126-212; copy it for phone), `authErrorMessage`, `safeNextPath` | `packages/storefront-kit/src/react/auth.tsx` |
| Bearer at checkout | `placeOrder({..., bearer})` | `packages/storefront-kit/src/react/checkout.ts` L67, L89; `api.ts` L220, L288-289 |
| Phone format | `normalizePhone`: digits with country code, no "+"; a bare 10-digit number becomes +91 | `apps/api/src/lib/phone.ts` L15-27 |
| Feature flags | `FEATURE_FLAGS` with `defaultEnabled:false`; `isFeatureEnabled(key)`; a seed INSERT in the migration | `packages/core/src/feature-flags.ts`; `apps/api/src/lib/feature-flags.ts`; `migrations/0004_feature_flags.sql` |
| A validated settings key | zod, then `DEFAULT_*`, then `parse*`, then `load*` | `apps/api/src/lib/prescriptions.ts` L31-55 |
| Jobs | `startLockedInterval({name, everyMs, initialDelayMs, log, work})` | `apps/api/src/jobs/locked-interval.ts`, `jobs/reservations.ts` L70-81 |
| Activity feed | `buildActivityFeed`, `push(type, …)`; copy `message_failed` | `apps/api/src/lib/activity.ts` L227-346 |
| Admin routes | `perm()`, `staffOf(req)`, `PERMISSIONS`, `auditAfter`; register inside `adminRoutes` | `routes/admin.ts` L414-432; `lib/permissions.ts`; `lib/audit.ts` |
| Tests | `node:test` and `node:assert/strict`, `tsx --test src/*.test.ts` (top-level files only, no DB mocks) | `apps/api/src/prescriptions.test.ts` |
| Database | `pnpm db:generate --name x`, then hand-written SQL appended; `pnpm db:sql`; `scripts/check-rls.mjs` gates CI. The next migration number is **0008** (0005 = otp_channel, 0006 = whatsapp_bot, 0007 = whatsapp_opt_outs; all 2026-12-06). | `packages/db` |
| Keva track page | Reads `?number=` already | Keva `apps/storefront/src/app/track/page.tsx` L15 |

### Allowed APIs: Meta Cloud API

Docs are at `developers.facebook.com/documentation/business-messaging/whatsapp/…`; adding `.md` gives clean text.

- **Session messages:** every send is `POST /{phone-number-id}/messages` with `{"messaging_product":"whatsapp","recipient_type":"individual","to":…}`. Types: text (`text:{preview_url, body}`, body ≤ 4096), image and video (`{link, caption}`, caption ≤ 1024; JPEG/PNG 5 MB, MP4 16 MB), reply buttons, list, and `cta_url` (`action:{name:'cta_url', parameters:{display_text, url}}`). Inbound: `messages[].from_user_id` (BSUID), `contacts[].profile.name`, `from` (can be missing), `text.body`, `interactive.button_reply.id`, `interactive.list_reply.id`.
  - Reply buttons: up to 3, title ≤ 20 characters.
  - List: 10 rows in total, row title ≤ 24, description ≤ 72.
  - `cta_url`: `display_text` ≤ 20.
  - Send to `to` (phone), or to `recipient` (BSUID) when the phone is unknown.
- **Create a template:** `POST /<WABA_ID>/message_templates` with `{name, language, category, components}`.
  - Copy-code authentication template:
    ```json
    {"name":"login_code","language":"en","category":"authentication","message_send_ttl_seconds":300,
     "components":[{"type":"body","add_security_recommendation":true},
                   {"type":"footer","code_expiration_minutes":5},
                   {"type":"buttons","buttons":[{"type":"otp","otp_type":"copy_code","text":"Copy code"}]}]}
    ```
    Source: `templates/authentication-templates/copy-code-button-authentication-templates`.
- **Send an authentication template** with the existing `sendTemplate`:
  `sendTemplate({to: phone, template:'login_code', languageCode:'en', bodyParams:[otp], buttonUrlParam: otp})`.
  This produces exactly the documented components, with the body parameter and URL button index 0.
- **Failed status webhook:** `statuses[].status:'failed'` with `errors[{code, title, message}]`. Error codes that
  matter:
  - `131026` (not on WhatsApp, or an old app version): fall back to SMS.
  - `131056` / `130429` (rate).
  - `132001` (template missing or not approved).
  - `131042` (payment method).
  - `131062` (BSUID used for an authentication template).

### Allowed APIs: Supabase Auth

- Client:
  - `supabase.auth.signInWithOtp({ phone })`
  - `supabase.auth.verifyOtp({ phone, token, type: 'sms' })`
  - `type: 'phone_change'` after `updateUser({phone})`
- The Send SMS hook is enabled in Dashboard → Auth → Hooks. It's available on the Free and Pro plans and needs the Phone
  provider switched on.
- Settings that live in the dashboard only:
  - OTP expiry (Auth → Providers → Phone): set to 300 s.
  - SMS rate limit (default 30 per hour): raise it.
  - Per-user resend window: 60 s.

### Things that do not exist, so don't call them

- `sendText`, `sendInteractive`, any media helper, or any helper for multiple button indexes. Phase 1 builds the
  session-message ones.
- Any table for leads, appointments, sessions, an outbox, or phone-level opt-outs.
- Idempotency on the WhatsApp webhook.
- A `channel` field in the Send SMS hook payload.
- A phone-OTP hook in storefront-kit (Phase 7 builds `usePhoneOtp`).
- Any login, account or Supabase client in Keva's storefront.
- Meta "Direct Send" for authentication: its access is restricted.
- Meta SMS fallback: there's no such feature, so we build it.
- zod in `@store/core`, or `vitest`.

---

## Phase 1: WhatsApp send layer (done 2026-12-06)

> **How this serves the primary goal:** menu answers, buttons, media and booking confirmations are session messages,
> and the engine can only send templates today.

In `apps/api/src/lib/whatsapp-messages.ts` (a new sibling of `whatsapp.ts`):
- **Pure builders** that trim text to the limits with "…" (they throw only on structural mistakes: too many buttons or rows, duplicate ids):
  - `buildText`, `buildImage`, `buildVideo`;
  - `buildButtons` (≤ 3);
  - `buildList` (≤ 10 rows);
  - `buildCtaUrl`.
- **`sendMessage(to:{phone?, userId?}, body): Promise<{messageId}>`.** Copy the fetch and error parsing from
  `sendTemplate` (`whatsapp.ts` L157-209). Use `recipient` when there's no phone. Check `isAllowedRecipient` inside.
- **Media by `link` only.**

**Verification**
- `apps/api/src/whatsapp-messages.test.ts` covers:
  - trimming to each limit;
  - a 4th button and an 11th row are refused;
  - `recipient` is used without a phone.
- `pnpm --filter @store/api test` passes.

**Don't**
- Add a WhatsApp SDK.
- Set both `id` and `link` on one media object.

## Phase 2: Menu file and pure runner (support Q&A and booking) (done 2026-12-06)

> **How this serves the primary goal:** each store's predefined questions and answers, and its booking path, become
> data that one engine runs without code changes.

Work in `apps/api/src/lib/whatsapp-bot/flow.ts` and `runner.ts`.

**The flow schema** is a zod schema in settings key `whatsapp_bot`, using the `prescriptions.ts` L31-55 pattern:
```ts
{ version: 1, start: 'main', resetKeywords: ['hi','hello','menu','0'], idleResetMinutes: 30,
  fallbackText: 'Please pick one of the options 👇',
  confirmation: { text: 'Your appointment at {location} is confirmed for {when}', template?: { name, language } },
  handoff?: { text: string, ctaUrl?: { displayText: string, url: string } },
  nodes: Record<string, {
    send: Array<Text | Image | Video>,          // keep short: every message is billed
    prompt?: { kind: 'buttons'|'list', body, header?, button?, options: Array<{ id, title, description?, next }> },
    dynamic?: { kind: 'next_days', count: number, next: string },   // dates in Asia/Kolkata
    answerKey?: string,
    footerButtons?: Array<'menu'|'human'>,
    action?: { type: 'save', kind: 'appointment'|'enquiry'|'callback',
               fields: { preferredDate?, location?, topic?, source? } }   // values are answerKey names
           | { type: 'handoff' },
    end?: boolean }> }
```
The schema must also reject a flow without a `start` node.

**Q&A additions:**
1. **`footerButtons` on a node.** An answer node can say `footerButtons: ['menu','human']`. The runner appends a
   buttons prompt: "Back to menu" goes to `start`; "Talk to us" goes to the flow's `handoff` node. This removes
   boilerplate from every answer.
2. **A `handoff` block at the flow's top level:** `{text, ctaUrl?: {displayText, url}}`. For Keva the URL is
   `https://wa.me/<number B>`. Handoff saves a `callback` and sends a `cta_url` to number B. There's no inbox.
3. **The STOP words** (`OPT_OUT_KEYWORDS`) never reach the runner. The webhook handles them first, as today.

**Runner** (pure): `step(flow, session|null, input:{text?, replyId?}, now) → {session, outgoing, effects}`.
- Input is matched by reply id, then a typed number or keycap, then a title prefix, then the fallback.
- Reset keywords and idle reset start again from `start`.
- `next_days` dates use Asia/Kolkata.

**Verification** (`apps/api/src/whatsapp-flow.test.ts`, neutral fixture):
- Booking path: main → concern → location → date → `save` effect with an ISO `preferredDate`.
- A Q&A path: main → "Timings" → answer + footer buttons → "Back to menu" returns to `start`.
- "Talk to us" emits `handoff` and the `cta_url`.
- A wrong answer gets the fallback. "menu" resets. Idle resets.
- The schema rejects a `next` that points nowhere, 4 buttons, an unknown `answerKey`, and `footerButtons:['human']`
  with no `handoff` block.

**Don't**
- Read the DB or send messages from `runner.ts`.
- Put Keva's wording in engine fixtures.

## Phase 3: Incoming messages, storage and outbox (done 2026-12-06)

> **How this serves the primary goal:** turns each customer tap into the right reply and a saved booking. It answers
> Meta fast, never replies twice and keeps messages in order.

**What to implement**
- **Flag** `whatsapp_bot` (off by default).
- **Migration `0006_whatsapp_bot`** (`pnpm db:generate --name whatsapp_bot`), plus the flag's seed INSERT copied
  from 0004. Three tables, all API-only RLS with no policies (the answers hold health concerns), added to
  `01_rls.sql`:
  - **`wa_sessions`**: `userId` text primary key (the BSUID), `phone` text null, `name` text null, `node` text,
    `answers` jsonb, `mode` text default `'bot'` (`bot` | `human`), `lastInboundAt` timestamptz, `createdAt`,
    `updatedAt`.
  - **`wa_outbox`**: `id` uuid, `userId` text, `seq` int, `body` jsonb, `status` text (`queued` | `sent` |
    `delivered` | `failed`), `messageId` text unique null, `sentAt`, `createdAt`. Index on `(userId, status, seq)`.
  - **`appointments`**: `id` uuid, `kind` text (`appointment` | `enquiry` | `callback`), `source` text (`whatsapp` |
    `website`), `status` text default `'new'` (`new` → `confirmed` → `completed` | `no_show` | `cancelled`), `name`,
    `phone`, `email`, `waUserId`, `preferredDate` date, `location`, `topic`, `heardFrom` (all null), `answers` jsonb,
    `confirmedFor` timestamptz null, `assignedTo` uuid → `staff_members` null, `note` null, `createdAt`,
    `updatedAt`. Index on `(status, preferredDate)`.
- **Webhook:**
  - Keep the signature check, the STOP branch and the COD branch first.
  - Other messages: insert into `webhookEvents` (`provider:'whatsapp'`, eventId = `wamid`), reply 200, then
    `setImmediate(processInbound)`.
  - `statuses[]`: keep `applyStatusCallback`, and also advance `wa_outbox`.
- **`lib/whatsapp-bot/process.ts`:** session lock → `step()` → outbox → effects (`save` → `appointments`;
  `handoff` → `callback` + `mode='human'` for 24 h).
- **Job `jobs/whatsapp-bot.ts`** (every 5 s): an 8 s outbox fallback, and a retry for stuck events (at most 3).
- **Rate limit:** exempt `/webhooks/whatsapp` from the global rate limit.
- **Never log message text.**
- **Quick replies on order templates:** a tap on "Need help?" arrives as `type:'button'` with `context.id`.
  - If the context matches a COD message, it keeps the existing COD branch.
  - Otherwise it goes to the bot as a reset to `start`.

**Verification**
- `pnpm check` and `check-rls.mjs` pass.
- Locally, with signed fake payloads:
  - a duplicate `wamid` is skipped;
  - the webhook replies in under 100 ms;
  - a full conversation produces one `appointments` row;
  - STOP and COD replies behave exactly as before.

**Don't**
- Process a message before replying 200.
- Key anything on `message.from`.
- Send a step's messages in parallel.

## Phase 4: Appointments in the admin, and the website form (done 2026-12-06)

> **How this serves the primary goal:** staff see every WhatsApp and website booking in one place and confirm it with
> one click, and the customer is told on WhatsApp.

**What to implement**

1. **Admin API** in `routes/admin-appointments.ts`, registered inside `adminRoutes` (`admin.ts` L428-432):
   - `GET /v1/admin/appointments?status=&kind=&from=&to=` with `perm('appointment.read')`. Copy the returns list at
     `admin.ts` L1694-1720. Sort by `preferredDate`, then `createdAt`.
   - `PATCH /v1/admin/appointments/:id` with `{status?, confirmedFor?, location?, note?, assignedTo?}`,
     `perm('appointment.manage')` and `auditAfter`.
   - Add both permissions to `PERMISSIONS`: `appointment.read` for `ALL`, `appointment.manage` for `MANAGERS`.
2. **Confirm sends a WhatsApp message.** When a PATCH sets `status:'confirmed'` with `confirmedFor` on a row that has a
   phone or `waUserId`:
   - If `wa_sessions.lastInboundAt` is less than 24 h ago, queue the flow's `confirmation.text` through the outbox,
     with `{location}` and `{when}` filled in.
   - Otherwise send the `appointment_confirmed` template with `sendTemplate`. Parameters pass `clean()`.
   - If neither is possible, return `{notified:false, reason}` so the admin shows "Call the customer".
   - Log the attempt in `appointments.answers._notifications`.
3. **Public `POST /v1/appointments`** for the website form.
   - zod body: `{name, phone, email?, topic?, location?, preferredDate?, website}`, where `website` is a honeypot that
     must be empty.
   - Rate limit `{max: 5, timeWindow: '1 minute'}` (copy `/v1/track`, `routes/orders.ts` L118-141). Insert with
     `source:'website'`, `kind:'appointment'`.
   - Returns `{ok:true}` only.
   - Behind the opt-in feature flag `appointments` (seeded off in migration `0008_appointments_flag`). While it is off
     the endpoint answers `404 {error:'not_found'}`; the storefront hides the form from `GET /v1/features`.
     WhatsApp menu bookings follow `whatsapp_bot` instead, and the admin Appointments page and nav entry show while
     either flag is on.
   - Add `appointments.create(input)` to `packages/storefront-kit/src/api.ts`, next to `orders.track`.
4. **Activity type `appointment_requested`** in all six places that change together:
   - `activity.ts`: `ActivityType`, a source query and a `push`, copying `message_failed`;
   - `admin.ts` `ACTIVITY_TYPES` (about L2696);
   - admin `lib/api.ts`;
   - `NotificationRow.tsx` `TYPE_META`;
   - `Notifications.tsx` `FILTERS`.
5. **Admin page `pages/Appointments.tsx`**, copied from `Returns.tsx`.
   - Tabs: Upcoming (new and confirmed), All, Enquiries.
   - Columns: preferred date, name, phone (a `wa.me` link), location, topic, source and status.
   - The detail view shows all answers, a **Confirm** action (date-time picker → PATCH → "WhatsApp sent" or "Call the
     customer"), and No-show, Completed and Cancel.
   - Add the route in `App.tsx`, a nav entry in `Layout.tsx` (lucide `CalendarCheck`), and `useAppointments` and
     `useUpdateAppointment` in `queries.ts`.
6. **Menu management.**
   - `GET` and `PUT /v1/admin/whatsapp-bot/flow` with `perm('settings.manage')`. The PUT validates with the Phase 2
     schema and clears the cache.
   - CLI `apps/api/scripts/whatsapp-flow.ts <file.json> [--dry-run]` (`pnpm --filter api whatsapp:flow`).
   - No visual editor.

**Verification**
- `permissions.test.ts` and `pnpm check` pass.
- A fake WhatsApp conversation and a `curl` to `POST /v1/appointments` both appear in Appointments and in the bell.
- Confirm within 24 h queues free text. Confirm with an old `lastInboundAt` takes the template path.
- Changes are audited.
- The honeypot test rejects a filled `website` field.

**Don't**
- Expose appointment data through a public GET.
- Give `appointments` a staff-read RLS policy.

## Phase 5: Order updates finished, and appointment reminders (done 2026-12-06)

> **How this serves the primary goal:** order updates and reminders reach the customer on the same number. Their
> templates are recorded and created by script, and STOP works for guests. Fewer, clearer messages keep the chat
> uncluttered.

**What to implement**

1. **Record the templates as data.**
   - Write `docs/whatsapp-templates.md`. For each of the 7 order templates, plus `appointment_confirmed`,
     `appointment_reminder` and `login_code`, give:
     - the category (utility or authentication);
     - neutral body text whose `{{n}}` order matches `buildParams` (`notifications.ts` L259-350);
     - the buttons. The URL button is `<APP_BASE_URL>/track?number={{1}}`; add an optional "Need help?" quick reply.
   - Include a JSON shape that a client fills with its own wording.
2. **A template-creation script,** `apps/api/scripts/whatsapp-templates.ts <file.json> [--dry-run]`.
   - For each entry, `POST https://graph.facebook.com/<version>/<WHATSAPP_WABA_ID>/message_templates`.
   - Print each template's id and `PENDING` status.
   - Skip names that already exist: check with `GET /<WABA_ID>/message_templates?name=`.
   - `WHATSAPP_WABA_ID` is already in env and config but unused.
   - Validate before sending:
     - every parameter in an authentication template is ≤ 15 characters;
     - no URL or emoji in authentication templates;
     - `message_send_ttl_seconds` ≤ code expiry.
3. **Which order events send.**
   - Settings key `whatsapp_order_events`: an array of `OrderNotification` values, zod-validated (copy
     `prescriptions.ts` L31-55).
   - The default is all 7, so other stores don't change.
   - `notifyOrderEvent` returns `outcome:'skipped'` with reason `event_disabled` when the event isn't in the list.
   - Add a toggle list in Admin → Settings, behind `settings.manage`.
4. **STOP works for guests.**
   - Add table `whatsapp_opt_outs (phone text primary key, optedOutAt, source)` to the next free migration after 0006 (shipped as `0007_whatsapp_opt_outs`), API-only RLS, keyed by `normalizePhone`.
   - `applyOptOut` also upserts here.
   - `notifyOrderEvent` checks it before sending.
   - A "START" keyword removes the row. Add `OPT_IN_KEYWORDS`.
5. **Log skips.** When a send is skipped (opted out, event disabled, not on the allowlist), insert a `notification_log`
   row with `status:'skipped'` and the reason in `errorMessage`. The admin card already shows skip reasons.
6. **Appointment reminders.**
   - Job `jobs/appointment-reminders.ts` (`startLockedInterval`, every 10 min).
   - For `appointments` that are `confirmed` with `confirmedFor` in (now+h−1 h, now+h] for each `h` in
     `hoursBefore`, and no reminder logged for that `h` and time yet, send the `appointment_reminder` utility template: location and date-time, through `clean()`.
   - Record the send in `appointments.answers._notifications`.
   - Hours come from settings key `whatsapp_reminders: {enabled, hoursBefore: number[]}`, default
     `{enabled:false, hoursBefore:[24]}`.
   - Cancelling or rescheduling an appointment stops the old reminder: the job re-checks status and `confirmedFor`
     when it sends.
7. **Env hygiene.**
   - Add `WHATSAPP_ORIGIN_LABEL` to `packages/config/src/env.ts` and `.env.example`.
   - Add `WHATSAPP_TEST_RECIPIENTS`, `WHATSAPP_API_VERSION` and `WHATSAPP_WABA_ID` to `render.yaml`.
   - Delete the unused `MSG91_TEMPLATE_ID` line from `.env.example`.
8. **Tests.**
   - Export `buildParams` and `clean`.
   - `apps/api/src/notifications.test.ts` covers:
     - each event's parameter count and order;
     - the 30-character cap;
     - the event-list filter;
     - the opt-out keyword sets.

**Verification**
- `pnpm check` and `check-rls.mjs` pass.
- `whatsapp-templates.ts --dry-run` on a sample file prints the exact payloads and rejects a bad authentication
  template.
- Locally, with the allowlist:
  - a disabled event logs `skipped`;
  - a guest STOP blocks the next update;
  - START restores it.
- A reminder job run with a fake `confirmedFor` sends once and never twice.

**Don't**
- Change what other stores receive by default.
- Put Keva's wording in `docs/whatsapp-templates.md`.
- Store message text in logs.

## Phase 6: WhatsApp login codes (engine) (done 2026-12-06, engine `b89965d`)

> **How this serves the primary goal:** sign-in codes arrive on the same WhatsApp number. A customer without WhatsApp
> still gets a code.

**What to implement**

1. **Flag** `whatsapp_login` (`defaultEnabled:false`), with its seed INSERT in the phase's migration.
2. **Table `otp_channel`:** `phone text primary key` (normalized), `lastMessageId text`, `preferred text`
   (`whatsapp` | `sms`), `reason text`, `updatedAt`.
   - API-only RLS.
   - It **never stores the code.**
3. **Hook routing** in `routes/auth-hooks.ts` (keep the signature and timestamp checks, L40-83).
   - Read the recipient from `sms.phone`, **not** `user.phone`.
   - If `whatsapp_login` is on, WhatsApp is configured, `isAllowedRecipient(phone)` is true, `sms_type` isn't `'mfa'`,
     and `otp_channel.preferred` isn't `'sms'` (or was set more than 30 days ago):
     - call `sendTemplate({to: phone, template: LOGIN_TEMPLATE, languageCode: LOGIN_TEMPLATE_LANG, bodyParams:[otp], buttonUrlParam: otp})`
       with a **3 s** timeout (an `AbortController` around the fetch);
     - upsert `otp_channel.lastMessageId`;
     - return 200.
   - If that throws, or WhatsApp isn't chosen, fall back to `sendOtpSms` exactly as today.
   - If MSG91 isn't configured either, return `{error:{http_code:503, message:'no_channel'}}`. The storefront then
     shows "use email instead".
   - `LOGIN_TEMPLATE` and `LOGIN_TEMPLATE_LANG` come from env (`WHATSAPP_LOGIN_TEMPLATE`, default `login_code`;
     `WHATSAPP_LOGIN_TEMPLATE_LANG`, default `en`), declared in `packages/config/src/env.ts`.
4. **Learning from failures** in the status branch of `webhooks.ts`:
   - If a `failed` status's id matches `otp_channel.lastMessageId` and the error code is `131026`, set
     `preferred='sms', reason:'not_on_whatsapp'`.
   - Never log the phone unmasked.
5. **A manual switch.** `POST /v1/auth/otp-channel` with body `{phone, channel:'sms'}`.
   - Public, rate limit 3 per minute per IP.
   - Upserts `preferred='sms', reason:'user_choice'`.
   - Returns `{ok:true}` whatever happens, so it doesn't reveal which phones exist.
   - The storefront calls it before "Send by SMS instead" re-requests the code.
6. **storefront-kit `usePhoneOtp`.**
   - Copy `useEmailOtp` (`auth.tsx` L126-212):
     - `send(phone)` → `signInWithOtp({ phone })`;
     - `verify(token)` → `verifyOtp({ phone, token, type:'sms' })`;
     - a 60 s resend countdown;
     - `sendBySms()` → `api.auth.otpChannel(phone,'sms')`, then resend.
   - Add `auth.otpChannel` to `packages/storefront-kit/src/api.ts`.
7. **Docs.** Update `docs/auth-otp.md`:
   - the WhatsApp-first flow and the fallback order (WhatsApp → SMS → email);
   - the Supabase dashboard steps: Phone provider on, hook URL, OTP expiry 300 s, raise the SMS rate limit from 30 per
     hour, a CAPTCHA on OTP send;
   - the 250-per-24-h Meta limit and business verification.

**Verification**
- New `apps/api/src/otp-channel.test.ts`, testing a pure `chooseOtpChannel({flagOn, waConfigured, allowed, smsType, pref, now})`
  across every branch.
- A signed fake hook payload:
  - flag off → MSG91 path;
  - flag on with an allowlisted phone → `sendTemplate` called with the code in both the body and the button;
  - a template error → falls back to MSG91 within the 5 s budget.
- A fake `failed` 131026 status flips `preferred` to `sms`.
- `grep -rn "otp" apps/api/src | grep -i "log\."` shows no code values logged.

**Don't**
- Store or log the code.
- Wait for a delivery webhook inside the hook.
- Send an authentication template to a BSUID (error 131062).
- Use `user.phone` from the hook payload.
- Use a utility or marketing template for codes.

## Phase 7: Keva sign-in and account pages (client repo) (done 2026-12-06, Keva `2331268`)

> **How this serves the primary goal:** Keva has no login today, so this phase gives customers the place where they
> sign in with a WhatsApp code and see their orders.

**What to implement** (Keva `apps/storefront` only; engine folders are read-only)

1. Add `@supabase/supabase-js` and a browser client using the existing `NEXT_PUBLIC_SUPABASE_*` env.
2. Wrap the app in storefront-kit `AuthProvider({getSupabase})`.
3. **`/account/login`:**
   - Phone field, with +91 pre-filled.
   - Then "Send code on WhatsApp" (`usePhoneOtp.send`).
   - Then a 6-digit code field with `autocomplete="one-time-code"`.
   - Then verify.
   - Links: "Didn't get it? Send by SMS" (shown after 30 s; only when SMS is configured) and "Use email instead"
     (`useEmailOtp`).
   - Redirect with `safeNextPath`.
4. **`/account`:**
   - Orders list from `GET /v1/orders` with the bearer. Past guest orders appear through `claimUnlinkedOrders`.
   - Order detail links.
   - Saved addresses (`/v1/account/addresses`).
   - Sign out.
5. A header "Sign in" / "Account" link.
6. **Checkout** passes `bearer: accessToken` to `placeOrder` when signed in, and pre-fills the phone and name. Guest
   checkout stays.
7. Update the CSP in `next.config.ts` if Supabase auth needs another `connect-src`.

**Verification**
- `pnpm check` passes in Keva.
- Locally, with Supabase test OTP numbers (they bypass the hook): sign in, see past orders, check out signed in, and
  the order appears in `/account`.
- With the hook live and an allowlisted phone: the code arrives on WhatsApp with Copy code, and sign-in works.
- On a phone without WhatsApp: "Send by SMS" or email works.

**Don't**
- Edit `apps/api`, `apps/admin`, `apps/mcp` or `packages/*` in Keva.
- Make login required for checkout.

## Phase 8: Keva goes live (client repo and dashboards)

> **How this serves the primary goal:** this phase moves the real number and turns on support, bookings, order
> updates and login for Keva's customers.

**What to implement**

1. **Merge and migrate:** `git fetch engine && git merge engine/feature/whatsapp-cloud-api`, then
   `pnpm db:migrate && pnpm db:sql`, then `pnpm check`.
2. **Write `brand/whatsapp/flow.json`** from the 10 screenshots of the current bot:
   - main menu;
   - consultation path → `save` appointment;
   - treatments;
   - insurance, franchise and general → `enquiry`;
   - order medicines → `cta_url` to the website shop or number B;
   - Q&A answers with `footerButtons`;
   - `handoff.ctaUrl` = `wa.me/<number B>`.
   - Apply it with the Phase 4 CLI.
3. **Write `brand/whatsapp/templates.json`** in Keva's wording:
   - the order templates Keva keeps: confirmed, shipped, delivered, cancelled, refund;
   - `appointment_confirmed`, `appointment_reminder`, `login_code`.
   - Run the Phase 5 script; wait for approval.
   - Set `whatsapp_order_events` to drop `out_for_delivery`.
4. **Website form:** in Keva's `apps/storefront/src/components/sections/home/book-form.tsx` (L33-47 only open WhatsApp today), make `onSubmit` call `appointments.create(...)` and show the thank-you state. Keep "Chat with us on WhatsApp" as a secondary button, not the submit action.
5. **Meta and number A** (the user does these on Keva's accounts):
   - **Business verification:** it lifts the 250-per-day limit, which login codes count against.
   - Add a payment method. Confirm the WhatsApp account bills in **INR** before 31 Dec 2026.
   - **Move number A off loop2:**
     - cancel loop2 and back up the chats;
     - delete the WhatsApp account on the phone;
     - register number A in Keva's Meta app.
     - **The phone app stops working on A from then on.** Staff talk to customers on number B, and handoff points
       there.
   - Subscribe the webhook (`messages`) and set the display name and profile.
6. **Supabase dashboard:**
   - Phone provider on.
   - Send SMS hook pointing at `<API>/v1/auth/hooks/send-sms`.
   - OTP expiry 300 s.
   - Raise the SMS rate limit.
   - CAPTCHA on OTP send.
7. **SMS fallback (optional, slow):** MSG91 account and DLT registration in Keva's name. Until then, email is the
   fallback.
8. **Render env:**
   - `WHATSAPP_*`, `WHATSAPP_WABA_ID`, `WHATSAPP_LOGIN_TEMPLATE`, `SUPABASE_SEND_SMS_HOOK_SECRET`;
   - `MSG91_*` once DLT is done.
9. **Turn it on safely:**
   - set `WHATSAPP_TEST_RECIPIENTS` to the team;
   - switch on `whatsapp_bot`, then `whatsapp_login`, and set `whatsapp_reminders.enabled`;
   - test every path on real phones;
   - remove the allowlist.

**Verification**
- Every menu branch and Q&A answer works on a real phone.
- A booking appears in Appointments. Confirming sends a WhatsApp message, and the reminder arrives 24 h before.
- A test order sends confirmed → shipped → delivered on number A. STOP blocks updates. START restores them.
- Login by WhatsApp code works, and "use email instead" works.

**Don't**
- Commit tokens.
- Edit engine folders in Keva.
- Delete the WhatsApp account on number A before Meta registration is ready.

## Phase 9: Verification

> **How this serves the primary goal:** proves all four jobs work end to end on Keva's number, and that the engine
> stays free of any one client's details.

1. `pnpm check` and `node scripts/check-rls.mjs` pass in the engine, and again in Keva after the merge.
2. These greps return nothing:
   - `grep -rn "message.from\b" apps/api/src/lib/whatsapp-bot`
   - `grep -rni "keva" apps/api apps/admin packages docs/whatsapp-templates.md`
   - `grep -rn "text.body\|sms.otp\|\.otp\b" apps/api/src | grep -i "log\."` (no message text or codes in logs)
   - `grep -rn "user.phone" apps/api/src/routes/auth-hooks.ts` (sends go to `sms.phone`)
3. Regression checks:
   - a prepaid web order works;
   - the COD flag still hides COD;
   - the admin "WhatsApp updates" card still shows sends and Resend works;
   - email login still works.
4. Live on Keva:
   - a WhatsApp booking, a website booking, confirm and reminder;
   - an order's update sequence;
   - a WhatsApp login, an SMS or email fallback login;
   - a duplicate webhook delivery that creates nothing new.
5. Add a "WhatsApp" section to `docs/CLIENT-SETUP.md`:
   - number migration;
   - business verification and limits;
   - payment method and INR billing;
   - the template script;
   - the menu CLI;
   - the Supabase hook settings;
   - the flags and settings keys.

## Not now

- Ordering or payment in chat.
- A staff chat inbox in the admin.
- Marketing broadcasts and WhatsApp marketing consent: a separate plan.
- A separate marketing number (`WHATSAPP_MARKETING_PHONE_NUMBER_ID`).
- One-tap or zero-tap Android autofill.
- AI answers to typed questions.
- Calendar slots or capacity per centre.
- Google Calendar sync.
- A visual menu editor.
