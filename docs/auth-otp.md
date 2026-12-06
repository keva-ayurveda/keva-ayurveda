# Passwordless sign-in (phone code on WhatsApp or SMS, email code, Google)

The storefront has no password field. Customers sign in with a 6-digit one-time code sent
to their phone (on WhatsApp, or by SMS) or their email, or with Google. A first-time customer signing in *is* the signup — there is
no separate registration step.

The email option is behind the `email_login` feature flag (off by default; switch it on in the
`feature_flags` table, see `docs/feature-flags.md`). Off, the storefront shows only Google and phone codes. The flag only
hides the option: Supabase still accepts email codes until **Enable magic links and email OTP** is
turned off in its Email provider. Email codes need custom SMTP in Supabase before launch, since its
built-in sender is rate-limited and keeps the templates locked (the code template below can't be
saved without it).

Supabase Auth owns everything that matters: it generates the code, sets its expiry, counts
failed attempts, enforces rate limits and mints the session.

```
storefront /auth ──signInWithOtp({email})─────▶ Supabase Auth ──▶ 📧  (Supabase SMTP)
storefront /auth ──verifyOtp({email,token})──▶ Supabase Auth ──▶ session cookie

storefront /auth ──signInWithOAuth('google')─▶ Supabase ──▶ Google consent
                                                  │
                          /auth/callback?code= ◀──┘
                          exchangeCodeForSession() ──▶ session cookie
```

Google's client ID and secret live in the Supabase dashboard, not in this repo — there is
no `GOOGLE_*` env var to set. Google redirects to Supabase
(`https://<project-ref>.supabase.co/auth/v1/callback`), and Supabase redirects to our
`/auth/callback`, which must be on the Redirect URLs allowlist.

## Phone codes: WhatsApp first, then SMS

```
storefront ──signInWithOtp({phone})──▶ Supabase Auth ──Send SMS hook──▶ API /v1/auth/hooks/send-sms
                                                                          │
                     whatsapp_login flag on + WhatsApp configured ────────┼──▶ WhatsApp "login_code" template
                     (otherwise, or if WhatsApp throws) ──────────────────┴──▶ MSG91 SMS
storefront ──verifyOtp({phone, token, type:'sms'})──▶ Supabase Auth ──▶ session
```

- The hook decides the channel (`chooseOtpChannel` in `apps/api/src/lib/otp-channel.ts`).
  Supabase does not pass `channel: 'whatsapp'` on to a hook, so the storefront never sets it.
- **Fallback order:** WhatsApp → SMS → email. If the WhatsApp send throws (bad template, timeout
  after 3 s), the same code goes by SMS inside the hook's 5 s budget.
- **"Not on WhatsApp"** only arrives later, as a `failed` status webhook with error `131026`.
  The webhook then marks that phone `preferred='sms'` in `otp_channel` for 30 days, so the
  *next* code goes by SMS. The hook never waits for delivery.
- **"Didn't get it? Send by SMS":** the storefront calls `POST /v1/auth/otp-channel
  {phone, channel:'sms'}` (3 per minute per IP, always answers `{ok:true}`), then asks for a new code.
- `GET /v1/auth/channels` → `{whatsapp, sms}` tells the storefront whether to offer phone
  sign-in at all, and whether to show the SMS link. With neither, it offers Google, plus email when
  `email_login` is on.
- With only one channel set up, an SMS preference is ignored rather than locking the customer out.
- `otp_channel` never stores the code. Nothing logs it.

### WhatsApp setup

1. **Authentication template.** In WhatsApp Manager (or `POST /<WABA_ID>/message_templates`), create:

   ```json
   {"name":"login_code","language":"en","category":"authentication","message_send_ttl_seconds":300,
    "components":[{"type":"body","add_security_recommendation":true},
                  {"type":"footer","code_expiration_minutes":5},
                  {"type":"buttons","buttons":[{"type":"otp","otp_type":"copy_code","text":"Copy code"}]}]}
   ```

   `node --env-file=.env scripts/whatsapp-templates.mjs <file.json> --only login_code` sends exactly
   this from the `login_code` entry of the store's template file (see `docs/whatsapp-templates.md`;
   needs `WHATSAPP_WABA_ID` and `WHATSAPP_ACCESS_TOKEN`; add `--dry-run` to print it first).
   Approval is usually quick for authentication templates.
2. Set `WHATSAPP_LOGIN_TEMPLATE` / `WHATSAPP_LOGIN_TEMPLATE_LANG` only if the name or language
   differ from `login_code` / `en`.
3. Switch on the `whatsapp_login` flag in the `feature_flags` table (`docs/feature-flags.md`).
4. While `WHATSAPP_TEST_RECIPIENTS` is set, only those numbers get WhatsApp codes; everyone else
   falls through to SMS (or gets no code if SMS isn't set up). Clear it at launch.
5. **Meta limits:** a new business portfolio reaches 250 unique people per 24 h outside a chat
   window, and sign-in codes count. Business verification raises it to 2,000.
6. Authentication messages are billed per delivered message (India: about ₹0.115).

### Supabase setup for phone codes

- **Authentication → Providers → Phone:** on. OTP expiry 300 s (matches the template footer).
- **Authentication → Hooks → Send SMS:** URL `https://<api-host>/v1/auth/hooks/send-sms`, secret in
  `SUPABASE_SEND_SMS_HOOK_SECRET`. The hook must reach a public URL, so local development uses
  Supabase's **test phone numbers** (Phone provider screen), which skip the hook.
- **Authentication → Rate Limits:** raise *SMS messages per hour* from the default 30; it counts
  hook sends, WhatsApp included.
- Turn on CAPTCHA protection for sign-in before launch; every code costs money.

## Why a hook instead of a native provider

Supabase's built-in SMS providers are Twilio, MessageBird, Vonage and Textlocal. India's
DLT regime requires the sender ID and the exact message template to be pre-registered with
a telecom operator, which is what MSG91 is set up for and what the store already uses. The
"Send SMS" hook lets us keep MSG91 as the carrier without moving OTP generation or session
handling out of Supabase.

We deliberately do **not** use MSG91's own `/api/v5/otp` endpoints. Those generate and
verify codes themselves, which would put a second source of truth beside Supabase — two
expiry clocks, two attempt counters, and a "verified" phone in MSG91 that Supabase never
hears about.

---

## 1. MSG91 setup

1. **Auth key** — MSG91 dashboard → Settings → API → copy the auth key → `MSG91_AUTH_KEY`.
2. **DLT registration** — register the entity and header (sender ID) on any DLT portal
   (Jio/Airtel/Vodafone). This takes days, not minutes; start here.
3. **Template** — create an SMS template with the code as a variable, get it approved on
   DLT, then add it in MSG91 under Campaigns → Templates. Example body:

   ```
   {{otp}} is your STORE verification code. Do not share it with anyone.
   ```

4. Copy the MSG91 template ID → `MSG91_OTP_TEMPLATE_ID`.
5. Set `MSG91_OTP_VAR_NAME` to the variable name inside that template (`otp` above; some
   templates use `var1`). A mismatch here delivers an SMS with an empty code.
6. `MSG91_SENDER_ID` is optional — leave it blank to use whatever the template is bound to.

> While testing, set `MSG91_TEST_RECIPIENTS` to a comma-separated allowlist of your own
> numbers. OTP sends are triggered by anyone who types a number into the login form, so
> without this a staging deploy on production credentials texts real strangers.

## 2. Supabase setup

**Authentication → Providers → Phone**

- Enable the Phone provider.
- The Send SMS hook overrides the provider's SMS credentials, so you can leave the
  Twilio/MessageBird fields empty.

**Authentication → Hooks → Send SMS hook**

- Type: **HTTPS**
- URL: `https://<api-host>/v1/auth/hooks/send-sms`
  (production: the Render service in `render.yaml`, e.g.
  `https://STORE-api.onrender.com/v1/auth/hooks/send-sms`)
- Copy the generated secret — it looks like `v1,whsec_…` — into
  `SUPABASE_SEND_SMS_HOOK_SECRET` **verbatim, including the `v1,whsec_` prefix**.

**Authentication → Emails → Magic Link template** (only when `email_login` is on; needs custom SMTP)

Email OTP reuses the magic-link token, so the template must actually print it. Add
`{{ .Token }}` to the template body — without it the customer receives a link and no code,
and the second sign-in option silently does nothing:

```html
<p>Your STORE verification code is:</p>
<p style="font-size:24px;letter-spacing:4px"><b>{{ .Token }}</b></p>
<p>This code expires in 10 minutes.</p>
```

**Authentication → Rate Limits**

Supabase's own throttles are the real defence against SMS-pumping fraud — our endpoint
cannot see across sessions the way it can. Worth reviewing before launch:

- *Rate limit for sending SMS messages* — this directly caps the MSG91 bill.
- *Rate limit for sending emails*.
- OTP expiry (default 1 hour) is longer than it needs to be for SMS; 10 minutes is plenty.

The storefront's resend button is on a 60-second cooldown to match Supabase's per-identifier
throttle — resending sooner just returns an error.

## 3. Environment variables

Root `.env` (API server) — also in `.env.example` and `render.yaml`:

| Variable | Required | Notes |
|---|---|---|
| `SUPABASE_SEND_SMS_HOOK_SECRET` | yes | From the Supabase hook screen, `v1,whsec_…` |
| `MSG91_AUTH_KEY` | yes | MSG91 API key |
| `MSG91_OTP_TEMPLATE_ID` | yes | DLT-approved template carrying the code |
| `MSG91_OTP_VAR_NAME` | no | Defaults to `otp` |
| `MSG91_SENDER_ID` | no | Defaults to the template's own sender |
| `MSG91_TEST_RECIPIENTS` | no | Allowlist while testing; empty = send to everyone |
| `WHATSAPP_LOGIN_TEMPLATE` | no | Defaults to `login_code` |
| `WHATSAPP_LOGIN_TEMPLATE_LANG` | no | Defaults to `en` |

WhatsApp itself needs the `WHATSAPP_*` variables already used for order updates. SMS is optional:
with MSG91 unset, phone codes go on WhatsApp only.

The storefront needs nothing new — it already has `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## 4. Failure behaviour

Every failure fails **closed and loudly** — the customer is never told "code sent" when
nothing was sent, because a silent success looks to them like their own connection is bad
and they retry forever.

| Situation | Hook returns | Customer sees |
|---|---|---|
| Missing/invalid/replayed signature | 401 | (never reaches a customer) |
| `SUPABASE_SEND_SMS_HOOK_SECRET` unset | 500 | "We couldn't send the code right now." |
| No channel can deliver (flag off and no MSG91, or number not allowlisted) | 503 | same; the storefront hides phone sign-in when `/v1/auth/channels` says neither |
| WhatsApp send throws | falls back to SMS | the code arrives by SMS |
| MSG91 not configured (and no WhatsApp) | 503 | same |
| MSG91 rejected the template / bad number | 500 | same |
| MSG91 timeout or 5xx | 429 | same, and Supabase allows a retry |

Email OTP is completely independent of all of this — if WhatsApp, MSG91 or the hook is down, the
email option still works when `email_login` is on. Google is the other independent fallback.

## 5. Smoke test

```bash
# 1. Hook is reachable and rejects unsigned calls (must be 401, never 200)
curl -si -X POST https://<api-host>/v1/auth/hooks/send-sms \
  -H 'content-type: application/json' -d '{}' | head -1

# 2. Real end-to-end: open /auth, enter your own number, confirm the SMS arrives
#    and that the code signs you in.
```

Then check the API logs. A successful send logs `[msg91] OTP sent to 91987•••210` — the
number is masked and **the code is never logged**, so an access-log aggregator can't
become a credential store. If you can see a full OTP anywhere in the logs, that's a bug.

## 6. Known gaps

- **No customer name at signup.** A phone-only account has no name and no email until the
  customer checks out (checkout collects both). `/account` falls back to showing the phone
  number. If you want a name earlier, add a field to the verify step.
- **Existing password accounts.** Sign-in is OTP-only now; anyone who previously registered
  with an email and password signs in through the Email tab instead. Their password still
  exists in `auth.users` but nothing in the storefront uses it.
- **India only.** The phone field is hard-coded to `+91`, matching the shipping market and
  the DLT template. International customers use the Email tab.
