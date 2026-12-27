import { z } from 'zod';

/** Server-only environment (never shipped to the browser). */
export const serverEnvSchema = z.object({
  DATABASE_URL: z.string().optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  // yoga (client module, see YOGA.md): Aureva Yoga enrolment API (apps/api/src/lib/aureva.ts)
  AUREVA_ENROLMENT_URL: z.string().optional(), // yoga (client module, see YOGA.md)
  AUREVA_API_KEY: z.string().optional(), // yoga (client module, see YOGA.md)
  AUREVA_COURSES_URL: z.string().optional(), // yoga (client module, see YOGA.md): Aureva's public course list
  /** delhivery | shiprocket | none. Unset = whichever carrier is configured, Shiprocket first. */
  SHIPPING_PROVIDER: z.string().optional(),
  /** Shiprocket API user (Settings → API → Configure), not the account owner's login. */
  SHIPROCKET_EMAIL: z.string().optional(),
  SHIPROCKET_PASSWORD: z.string().optional(),
  SHIPROCKET_PICKUP_LOCATION: z.string().optional(),
  SHIPROCKET_COURIER_ID: z.string().optional(),
  SHIPROCKET_CHANNEL_ID: z.string().optional(),
  SHIPROCKET_BASE_URL: z.string().optional(),
  SHIPPING_WEBHOOK_TOKEN: z.string().optional(),
  CARRIER_TRACKING_SYNC_MINUTES: z.string().optional(),
  DELHIVERY_API_TOKEN: z.string().optional(),
  DELHIVERY_BASE_URL: z.string().optional(),
  DELHIVERY_PICKUP_LOCATION: z.string().optional(),
  DELHIVERY_TRACKING_SYNC_MINUTES: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  /**
   * Meta Conversions API. The pixel id is duplicated here rather than read from
   * NEXT_PUBLIC_META_PIXEL_ID because that one is a browser variable and is not present in
   * the API's environment; both must name the same pixel or the server's copy of a purchase
   * lands in a different dataset than the browser's and nothing deduplicates.
   *
   * META_CAPI_TOKEN is a real secret — a system-user access token that can write conversions
   * into the ad account. It must never gain a NEXT_PUBLIC_ prefix.
   *
   * META_CAPI_TEST_CODE is the code from Events Manager → Test Events. Set it and events are
   * routed to that tab instead of counting as live conversions; leave it unset in production.
   */
  META_PIXEL_ID: z.string().optional(),
  META_CAPI_TOKEN: z.string().optional(),
  META_CAPI_TEST_CODE: z.string().optional(),
  EMAIL_REPLY_TO: z.string().optional(),
  BRAND_SITE_URL: z.string().optional(),
  BRAND_LOGO_URL: z.string().optional(),
  /**
   * The API's own public origin. Needed because the newsletter unsubscribe link is served by
   * the API and has to be absolute in an email — APP_BASE_URL points at the storefront and
   * would 404. Set it to the API origin, e.g. https://api.example.com.
   */
  API_BASE_URL: z.string().optional(),
  /**
   * HMAC key for newsletter unsubscribe links (openssl rand -hex 32). No fallback to another
   * secret: unset means welcome mail is skipped and unsubscribe links are refused, with a warning
   * at boot. Changing it invalidates every unsubscribe link already sent.
   */
  NEWSLETTER_UNSUBSCRIBE_SECRET: z.string().optional(),
  MSG91_AUTH_KEY: z.string().optional(),
  /** DLT-approved template that carries the login OTP. Required for phone sign-in. */
  MSG91_OTP_TEMPLATE_ID: z.string().optional(),
  /** DLT-registered 6-char sender ID; omit to use the one bound to the template. */
  MSG91_SENDER_ID: z.string().optional(),
  /** Variable name the DLT template uses for the code (e.g. "otp", "var1"). */
  MSG91_OTP_VAR_NAME: z.string().optional(),
  /** Pre-launch allowlist: while set, OTP SMS goes only to these numbers. */
  MSG91_TEST_RECIPIENTS: z.string().optional(),
  /** Standard Webhooks secret for the Supabase "Send SMS" hook (`v1,whsec_…`). */
  SUPABASE_SEND_SMS_HOOK_SECRET: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_WABA_ID: z.string().optional(),
  WHATSAPP_APP_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  WHATSAPP_API_VERSION: z.string().optional(),
  WHATSAPP_TEST_RECIPIENTS: z.string().optional(),
  /** Where orders ship from, as it reads in the shipped template ("has left our {{3}}"). Default "warehouse". */
  WHATSAPP_ORIGIN_LABEL: z.string().optional(),
  /** Approved authentication template for sign-in codes (copy-code button). See docs/auth-otp.md. */
  WHATSAPP_LOGIN_TEMPLATE: z.string().optional(),
  /** Language of that template exactly as approved (en, en_US...). */
  WHATSAPP_LOGIN_TEMPLATE_LANG: z.string().optional(),
  /**
   * Shared rate-limit store: Render Key Value's internal URL. Required with more than one API
   * instance — the default in-memory counters are per process, so N instances means N× the limit.
   */
  REDIS_URL: z.string().optional(),
  /**
   * Reverse proxies in front of the API, counted from the server outwards; picks the real client
   * out of X-Forwarded-For for rate limits and logs. Unset: 1 in production (Render), 0 otherwise.
   */
  TRUST_PROXY_HOPS: z.string().regex(/^(\d+|true|false)$/i).optional(),
  /** Pino level for the API and MCP logs (default info). */
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  /**
   * Extra browser origins allowed past CORS, comma-separated. APP_BASE_URL/ADMIN_BASE_URL
   * carry the canonical origin each (and are deep-linked from email, so single-valued);
   * this is where the vercel.app fallback hostnames go. See apps/api/src/index.ts.
   */
  EXTRA_CORS_ORIGINS: z.string().optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});
export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Public environment (NEXT_PUBLIC_*), safe for the browser bundle. */
export const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  NEXT_PUBLIC_GA4_ID: z.string().optional(),
  NEXT_PUBLIC_META_PIXEL_ID: z.string().optional(),
  NEXT_PUBLIC_API_BASE_URL: z.string().optional(),
});
export type PublicEnv = z.infer<typeof publicEnvSchema>;

/** Validate at boot; throws with a clear message if misconfigured. */
export function parseServerEnv(env: NodeJS.ProcessEnv = process.env): ServerEnv {
  return serverEnvSchema.parse(env);
}
