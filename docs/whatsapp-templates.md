# WhatsApp message templates

Every WhatsApp message the engine sends outside a customer's 24-hour reply window is a **template**
that Meta has approved. This page records each template the engine sends: its name, category,
variables and buttons. The wording below is neutral sample text. Each store writes its own wording in
its own repo, in a JSON file of the shape at the end, and creates the templates with
`scripts/whatsapp-templates.mjs`.

A template's wording can change freely. Three things can't, because the code depends on them:

- **The number and order of `{{n}}` variables.** The engine sends exactly the values listed for each
  template, in that order (`buildParams` in `apps/api/src/lib/notifications.ts`). A different count is
  rejected by Meta at send time with error 132000. `apps/api/src/notifications.test.ts` pins the counts.
- **Whether there's a URL button ending in `{{1}}`.** Where the engine sends a button value, the template
  must have that button, as its **first** button (the engine fills button index 0). Where it doesn't, the
  template must not have one.
- **The `cod_confirm` quick-reply texts.** The WhatsApp webhook recognises the taps by their exact text,
  `Confirm order` and `Cancel order`.

## Rules for every template

- **Category.** Order updates and appointment messages are `utility`; the sign-in code is
  `authentication`. The engine has no `marketing` templates.
- **No promotional wording in utility templates:** no offers, discounts, sales, coupons or "shop now".
  Meta re-categorises a utility template that reads as promotional as marketing, which costs more and
  needs separate consent.
- **Variables** are one line each, at most 30 characters (the engine truncates longer values with "…").
  A body can't start or end with a variable.
- **Language.** Order templates default to `en_US`, the language the engine sends
  (`TEMPLATES` in `notifications.ts`). `login_code` defaults to `en` (`WHATSAPP_LOGIN_TEMPLATE_LANG`).
- **Buttons.** URL button: `<APP_BASE_URL>/track?number={{1}}`, where `{{1}}` is the order number and
  `<APP_BASE_URL>` is the storefront's address (the script fills it in from `APP_BASE_URL`). The track page
  still asks for the customer's phone or email before showing anything, so a forwarded message reveals
  nothing. Any template can also have a `Need help?` quick reply; a tap arrives as an inbound message and
  opens the 24-hour window for a free reply.

## Order updates

Sent by `notifyOrderEvent`. Owners choose which ones send automatically in **Admin → Settings →
WhatsApp order updates** (settings key `whatsapp_order_events`, all on by default).

| Event | Template | Variables, in order | URL button |
|---|---|---|---|
| Order placed | `order_confirmation` | 1 first name · 2 `purchase` or `Cash on Delivery order` · 3 order number · 4 item count ("2 items") · 5 estimated delivery date | yes |
| Shipped | `delivery_update` | 1 first name · 2 order number · 3 origin (`WHATSAPP_ORIGIN_LABEL`, default "warehouse") · 4 tracking ID (or "being assigned") | yes |
| Out for delivery | `out_for_delivery` | 1 order number · 2 `today` | yes |
| Delivered | `order_delivered` | 1 first name · 2 order number | yes |
| Cancelled | `order_cancelled` | 1 first name · 2 order number · 3 refund window in business days ("5-7") | no |
| Refund started | `refund_initiated` | 1 first name · 2 amount ("₹1,299") · 3 order number · 4 refund window ("5-7") | no |
| Confirm a COD order | `cod_confirm` | 1 first name · 2 order number · 3 order total ("₹1,299") | no; quick replies `Confirm order` and `Cancel order` |

All are category `utility`, language `en_US`. Sample bodies:

**`order_confirmation`**
> Hi {{1}}, thank you for your {{2}}! Your order number is {{3}}. We'll start getting {{4}} ready to
> ship. Estimated delivery: {{5}}.

Buttons: URL "Track order" → `<APP_BASE_URL>/track?number={{1}}`; optional quick reply "Need help?".

**`delivery_update`**
> Hi {{1}}, your order {{2}} has left our {{3}} and is on its way to you. Your tracking ID is {{4}}.

Buttons: URL "Track order" → `<APP_BASE_URL>/track?number={{1}}`; optional quick reply "Need help?".

**`out_for_delivery`**
> Your order {{1}} is out for delivery. It should arrive by {{2}}.

Buttons: URL "Track order" → `<APP_BASE_URL>/track?number={{1}}`.

**`order_delivered`**
> Hi {{1}}, your order {{2}} has been delivered. If anything is wrong with it, reply to this message.

Buttons: URL "View order" → `<APP_BASE_URL>/track?number={{1}}`; optional quick reply "Need help?".

**`order_cancelled`**
> Hi {{1}}, your order {{2}} has been cancelled. If you paid online, the amount will reach your original
> payment method within {{3}} business days.

Buttons: none required; optional quick reply "Need help?".

**`refund_initiated`**
> Hi {{1}}, we have started a refund of {{2}} for your order {{3}}. It should reach your original payment
> method within {{4}} business days.

Buttons: none required; optional quick reply "Need help?".

**`cod_confirm`**
> Hi {{1}}, please confirm your Cash on Delivery order {{2}} for {{3}}. Tap a button below so we can
> ship it.

Buttons: quick replies "Confirm order" and "Cancel order", exactly. A tap is recorded on the order
timeline for staff; it never cancels the order by itself.

## Appointments

`appointment_confirmed` goes when staff confirm (or move) an appointment in the admin and the customer
hasn't messaged in the last 24 hours; inside that window the menu's own `confirmation.text` is sent instead.
`appointment_reminder` is sent by the reminder job when Settings → Appointment reminders is on
(`apps/api/src/lib/appointment-notify.ts`). Both send these variables in this order, each through the same
30-character `clean()`. The location falls back to `BRAND_NAME` when the appointment has none, and the date
and time read like "Mon 7 Dec, 11:00 am" (India time).

| Template | Category | Variables, in order | Buttons |
|---|---|---|---|
| `appointment_confirmed` | utility | 1 location · 2 date and time | none |
| `appointment_reminder` | utility | 1 location · 2 date and time | none |

**`appointment_confirmed`**
> Your appointment at {{1}} is confirmed for {{2}}. Reply to this message if you need to change it.

**`appointment_reminder`**
> Reminder: your appointment at {{1}} is on {{2}}. Reply to this message if you need to change it.

## Sign-in code

**`login_code`**: category `authentication`, language `en`, copy-code button. Sent by the Supabase Send SMS
hook (see `docs/auth-otp.md`).

- Meta fixes the body: "*<code>* is your verification code." plus, with the security recommendation on,
  "For your security, do not share this code." The footer reads "This code expires in N minutes."
- The only variable is the code, sent as both the body value and the button value. At most 15 characters.
- No URLs, media or emoji anywhere in the template.
- `codeExpirationMinutes` is 1-90 and should match the Supabase OTP expiry (5 minutes for 300 s).
- `messageSendTtlSeconds` is 30-900 and no more than the expiry in seconds, so a code is never delivered
  after it has stopped working.

## The template file

A store keeps one JSON file in its own repo, for example `brand/whatsapp-templates.json`. Start from
[`whatsapp-templates.example.json`](whatsapp-templates.example.json) and replace the wording. Leave out
templates the store doesn't use (for example `cod_confirm` without cash on delivery, or the appointment
templates).

```jsonc
{
  "defaultLanguage": "en_US",          // used by entries without "language"
  "templates": [
    {
      "name": "order_confirmation",    // must match the name the engine sends
      "category": "utility",
      "language": "en_US",             // optional
      "body": "Hi {{1}}, ... {{5}}.",
      "bodyExamples": ["Asha", "purchase", "ORD-10042", "2 items", "12 Dec 2026"],  // one per variable; Meta requires them
      "footer": "Optional footer text, no variables",
      "buttons": [
        // The URL button comes first. "example" is the value that replaces {{1}} in the sample.
        { "type": "url", "text": "Track order", "url": "<APP_BASE_URL>/track?number={{1}}", "example": "ORD-10042" },
        { "type": "quick_reply", "text": "Need help?" }
      ]
    },
    {
      "name": "login_code",
      "category": "authentication",
      "language": "en",
      "codeExpirationMinutes": 5,
      "messageSendTtlSeconds": 300,
      "addSecurityRecommendation": true,   // default true
      "buttonText": "Copy code"            // default "Copy code"
    }
  ]
}
```

(The real file is plain JSON: no comments.)

### Image header

A utility template can show an image above the body. Add `header` to the entry:

```json
"header": { "format": "IMAGE", "exampleFile": "sample.jpg" }
```

- `format` must be `IMAGE`. `exampleFile` is a sample image (`.jpg`, `.jpeg` or `.png`, at most 5 MB), resolved
  against the folder of the JSON file. Meta reviews it, so use something that looks like the real image.
- On submit the script uploads the sample with Meta's Resumable Upload API and puts the returned handle in the
  template. This needs `WHATSAPP_APP_ID` (the Meta app id) as well as `WHATSAPP_WABA_ID` and
  `WHATSAPP_ACCESS_TOKEN`. A template that already exists is skipped before any upload. A dry run shows a
  placeholder handle and uploads nothing.
- Authentication templates cannot have a header. A working example is `scripts/fixtures/image-header.json`.
- At send time pass the real image URL to `sendTemplate` as `headerImage` (JPEG or PNG, public https, at most 5 MB).

## Creating the templates

```bash
# Check the file and print the exact payloads Meta will receive.
APP_BASE_URL=https://shop.example.com node scripts/whatsapp-templates.mjs brand/whatsapp-templates.json --dry-run

# Submit them. Needs WHATSAPP_WABA_ID and WHATSAPP_ACCESS_TOKEN (and WHATSAPP_API_VERSION, default v23.0;
# WHATSAPP_APP_ID too when a template has an image header).
node --env-file=.env scripts/whatsapp-templates.mjs brand/whatsapp-templates.json

# Just one or two.
node --env-file=.env scripts/whatsapp-templates.mjs brand/whatsapp-templates.json --only login_code
```

The script:

- refuses the whole file, sending nothing, when any entry is invalid: variables not `{{1}}..{{n}}` in
  order, a missing example, a variable count or URL button that doesn't match what the engine sends,
  missing `cod_confirm` quick replies, an authentication template with a URL, an emoji, a value over
  15 characters, or a send TTL longer than the code's expiry;
- warns when a utility body reads as promotional;
- skips a template whose name and language already exist in the WhatsApp Business Account, and prints
  its id and status;
- creates the rest with `POST /<WHATSAPP_WABA_ID>/message_templates` and prints each id and status
  (usually `PENDING` until Meta reviews it).

Approval takes minutes to a day. A template that isn't approved yet fails at send time with error
132001, which shows on the order's WhatsApp card.

## Opt-outs

A customer who replies **STOP** (also `unsubscribe`, `optout`, `opt out`) gets no more order updates on
that number, whether or not they have an account (table `whatsapp_opt_outs`). Replying **START** (also
`unstop`, `subscribe`) turns them back on. Skipped updates show on the order's WhatsApp card with the
reason. Sign-in codes are not affected: the customer asks for each one.
