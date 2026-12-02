# Passwordless sign-in (email OTP + Google)

The storefront has no password field. Customers sign in with a 6-digit one-time code sent
to their email, or with Google. A first-time customer signing in *is* the signup — there is
no separate registration step.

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

> ## ⚠️ Phone OTP is currently disabled
>
> Phone was the original primary channel. It is switched off in the storefront — `/auth`
> offers email and Google only. The MSG91 delivery hook below is **left intact and still
> deployed**, so re-enabling is a UI change plus flipping the Supabase Phone provider back
> on; none of the DLT/MSG91 setup has to be redone.
>
> To disable it fully, the Phone provider must also be off in
> Supabase → Authentication → Providers. Removing the UI alone does not stop a direct API
> call to `signInWithOtp({ phone })`.
>
> Everything from here down describes that dormant path.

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
   {{otp}} is your CARIBOUELK verification code. Do not share it with anyone.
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
  `https://caribouelk-api.onrender.com/v1/auth/hooks/send-sms`)
- Copy the generated secret — it looks like `v1,whsec_…` — into
  `SUPABASE_SEND_SMS_HOOK_SECRET` **verbatim, including the `v1,whsec_` prefix**.

**Authentication → Emails → Magic Link template**

Email OTP reuses the magic-link token, so the template must actually print it. Add
`{{ .Token }}` to the template body — without it the customer receives a link and no code,
and the second sign-in option silently does nothing:

```html
<p>Your CARIBOUELK verification code is:</p>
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
| MSG91 not configured | 500 | same |
| MSG91 rejected the template / bad number | 500 | same |
| MSG91 timeout or 5xx | 429 | same, and Supabase allows a retry |

Email OTP is completely independent of all of this — if MSG91 or the hook is down, the
Email tab still works. That is the main reason the second option exists.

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
