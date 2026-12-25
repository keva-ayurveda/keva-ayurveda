/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_API_BASE_URL: string;
  readonly VITE_BRAND_NAME?: string;
  readonly VITE_SITE_URL?: string;
  /** 'false' turns off the admin's TOTP step (default on). Keep in step with the API's STAFF_MFA_REQUIRED. */
  readonly VITE_STAFF_MFA_REQUIRED?: string;
  /** Largest product image staff may pick, in MB (default 5, capped at 25). Images are compressed to WebP before upload. */
  readonly VITE_MEDIA_MAX_UPLOAD_MB?: string;
  /** Public CDN base for product images, if not served straight from the Supabase bucket. Same value as the API's MEDIA_CDN_URL. */
  readonly VITE_MEDIA_CDN_URL?: string;
  /** Sentry DSN of this store's admin project. Unset = Sentry off. */
  readonly VITE_SENTRY_DSN?: string;
  /** Sentry environment name (default: the Vite mode, i.e. development / production). */
  readonly VITE_SENTRY_ENVIRONMENT?: string;
  /** 'true' sends trace headers to the API, which must allow them in CORS first (apps/api/src/server.ts). */
  readonly VITE_SENTRY_TRACE_API?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
