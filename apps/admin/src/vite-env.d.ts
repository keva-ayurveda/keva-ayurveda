/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_API_BASE_URL: string;
  readonly VITE_BRAND_NAME?: string;
  readonly VITE_SITE_URL?: string;
  /** 'false' turns off the admin's TOTP step (default on). Keep in step with the API's STAFF_MFA_REQUIRED. */
  readonly VITE_STAFF_MFA_REQUIRED?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
