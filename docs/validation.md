# Input validation

One rule set, three readers. Every format rule for a user-typed value (email, Indian mobile, PIN code,
GSTIN, HSN, SKU, slug, discount code, URL, dates, money) lives in `packages/core/src/validation.ts` and
is imported from `@store/core` by:

- the API, through the zod fields in `apps/api/src/lib/validators.ts` (`zEmail`, `zPhoneE164`,
  `zPincode`, `zPersonName`, `zOptionalGstin`, `zSlug`...), which is what every route enforces;
- the storefront, through the `check*` functions and `INPUT_ATTRS` in its form rule modules
  (`apps/storefront/src/lib/*.ts`) and field components;
- the admin, through `apps/admin/src/lib/field-attrs.ts` (`fieldAttrs.<kind>`, `requiredText`) plus the
  same `check*` functions for cross-field checks.

So a value the browser lets through is a value the server accepts, and the same message comes back
when it does not.

## The layers

| Layer | What it gives | Use when |
|---|---|---|
| `EMAIL_RE`, `IN_MOBILE_RE`, `IN_PIN_RE`, `GSTIN_RE`, `HSN_RE`, `SKU_RE`, `SLUG_RE`, `DISCOUNT_CODE_RE`, `MACHINE_KEY_RE`... | The pattern itself | A zod `.regex()`, a test |
| `normalizePhoneDigits`, `normalizePhoneE164`, `inMobileOf`, `nationalDigitsOf`, `normalizeEmail`, `normalizeGstin`, `slugify`, `paiseFromRupees` | One canonical shape for a typed value | Before storing or comparing |
| `checkEmail`, `checkPhone`, `checkPincode`, `checkPersonName`, `checkGstin`, `checkRupees`, `checkIsoDate`... | A message or `null` | Form-side checks |
| `VALIDATION_MESSAGES` | The neutral default messages | Admin and engine copy; a storefront keeps its own voice |
| `INPUT_ATTRS` | `type`, `inputMode`, `autoComplete`, `maxLength`, `pattern` bundles to spread on an `<input>` | Every input of that kind |

## Rules of the road

- **No inline regex in a form or a route.** Add the pattern to `validation.ts` (with a test in
  `validation.test.ts`), then a `check*` and an `INPUT_ATTRS` entry if a form types it, then a `z*`
  field in `lib/validators.ts` if a route reads it.
- **Phones.** `normalizePhoneDigits` is the one definition of "the same number": digits with the
  country code, Indian numbers must be mobiles (6 to 9 first). Orders and profiles store E.164
  (`+91...`); WhatsApp, SMS and OTP use the digits. The storefront's `+91` fields hold the bare 10
  digits (`inMobileOf`), and the country-picker fields hold the national digits (`nationalDigitsOf`).
- **GSTIN.** `isValidGstin` checks the shape and the check character, so a one-character typo is
  caught before a carrier refuses the consignment.
- **HTML `pattern`.** Browsers compile it with the `v` flag: inside a character class `-` and `/` must
  be escaped. Every pattern in `validation.ts` is written that way and the test suite compiles each
  `INPUT_ATTRS.pattern` with `new RegExp(p, 'v')`.
- **Admin inline messages.** `lib/inline-validation.ts` shows the control's `data-message` (set by
  `fieldAttrs`) for a format error and the browser's own text otherwise, for any control inside a
  `.field` wrapper. For a cross-field or money check, keep the error in state and render
  `<div className="field" data-error={error || undefined}>` with `aria-invalid` on the control.
- **Storefront copy.** Each form's messages live in `apps/storefront/src/content/*.ts`; map a core
  rule to that copy in the form's `lib/*.ts` rule module, which is unit-tested with `pnpm --filter
  storefront test`.

## Checking a change

```
pnpm --filter @store/core test        # the patterns, normalisers and html patterns
pnpm --filter api test                # routes, incl. src/validators.test.ts
pnpm --filter storefront test         # the form rule modules
cd apps/admin && npx tsc --noEmit     # the admin has no unit tests
```

Before tightening a rule, check the live data still passes it (a quick `where col !~ '<regex>'` on
each affected column), or existing rows become uneditable in the admin.
