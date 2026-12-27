/**
 * Feature flags: store-wide switches for whole features, kept in the `feature_flags` table. Only the
 * store's developer flips them, in that table (docs/feature-flags.md); the admin shows no switch.
 * A feature that is off is refused by the API and hidden by the storefront, whatever its own
 * settings say.
 *
 * Every flag the code checks is declared here. A row in the table for a key that is not declared
 * is ignored, and a declared key with no row uses `defaultEnabled`. Flags are opt-in: a new
 * feature ships off until a store turns it on.
 *
 * Flags are not secret: the storefront reads them (GET /v1/features) to decide what to show.
 */
export const FEATURE_FLAGS = {
  cod: {
    label: 'Cash on delivery',
    description:
      'Offer cash on delivery at checkout. When it is on, the COD limits and advance in Settings → COD apply.',
    defaultEnabled: false,
  },
  checkout_sign_in: {
    label: 'Sign-in before ordering',
    description:
      'Take store orders from signed-in customers only. On: checkout without a valid sign-in is refused. Off: guests can order. Bookings are not affected.',
    defaultEnabled: false,
  },
  prescriptions: {
    label: 'Prescriptions',
    description:
      'Show the Prescriptions page in the admin and let customers upload prescriptions. Off: the page is hidden and uploads are refused. The checkout rule for prescription-only products is separate and is never relaxed by this flag.',
    defaultEnabled: false,
  },
  whatsapp_login: {
    label: 'WhatsApp sign-in codes',
    description:
      'Send phone sign-in codes on WhatsApp (approved "login_code" template). Off: codes go by SMS, if SMS is set up.',
    defaultEnabled: false,
  },
  email_login: {
    label: 'Email sign-in codes',
    description:
      'Offer "Sign in with email" on the storefront (Supabase emails a one-time code). Off: only Google and phone codes are shown. Supabase still accepts email codes until magic links are turned off there.',
    defaultEnabled: false,
  },
  whatsapp_bot: {
    label: 'WhatsApp menu and bookings',
    description:
      'Answer incoming WhatsApp messages with the store menu (Settings key "whatsapp_bot") and save bookings to Appointments.',
    defaultEnabled: false,
  },
  appointments: {
    label: 'Website bookings',
    description:
      'Take appointment requests through the storefront booking form and list them in Appointments. Off: the form is refused. Bookings from the WhatsApp menu follow "WhatsApp menu and bookings" instead.',
    defaultEnabled: false,
  },
  // yoga (client module, see YOGA.md): yoga_courses and yoga_payments
  yoga_courses: {
    label: 'Yoga courses',
    description:
      'Show the yoga course pages on the storefront and the yoga section in the admin. The courses are delivered by the partner named in YOGA.md. Off: the yoga routes are refused.',
    defaultEnabled: false,
  },
  yoga_payments: {
    label: 'Yoga payments',
    description:
      'Let signed-in customers buy a course through Razorpay; the course is delivered by the partner named in YOGA.md. Off: courses cannot be bought, whatever the course settings say.',
    defaultEnabled: false,
  },
  // consultation (client module, see CONSULTATION.md): paying the online fee on the booking page
  consultation_payments: {
    label: 'Consultation payments',
    description:
      'Let patients pay the consultation fee online through Razorpay on the booking page. Off: bookings are still taken (with "Website bookings"), but nothing is charged and no fee is shown.',
    defaultEnabled: false,
  },
} as const satisfies Record<string, { label: string; description: string; defaultEnabled: boolean }>;

export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;
export type FeatureFlags = Record<FeatureFlagKey, boolean>;

export const FEATURE_FLAG_KEYS = Object.keys(FEATURE_FLAGS) as FeatureFlagKey[];

export function isFeatureFlagKey(key: string): key is FeatureFlagKey {
  return Object.prototype.hasOwnProperty.call(FEATURE_FLAGS, key);
}

/** Every declared flag: the stored value where there is a row, else its default. Unknown keys are dropped. */
export function resolveFeatureFlags(rows: Iterable<{ key: string; enabled: boolean }>): FeatureFlags {
  const out = Object.fromEntries(FEATURE_FLAG_KEYS.map((k) => [k, FEATURE_FLAGS[k].defaultEnabled])) as FeatureFlags;
  for (const row of rows) if (isFeatureFlagKey(row.key)) out[row.key] = row.enabled;
  return out;
}
