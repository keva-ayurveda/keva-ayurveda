/**
 * Public build-time config. Only EXPO_PUBLIC_* values exist here: they ship inside the app bundle,
 * so no secret may ever be one. Expo inlines `process.env.EXPO_PUBLIC_*` at build time, which is why
 * each is read by its full literal name.
 */
const raw = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL,
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  mediaBaseUrl: process.env.EXPO_PUBLIC_MEDIA_BASE_URL,
  theme: process.env.EXPO_PUBLIC_THEME,
};

const REQUIRED = {
  apiUrl: 'EXPO_PUBLIC_API_URL',
  supabaseUrl: 'EXPO_PUBLIC_SUPABASE_URL',
  supabaseAnonKey: 'EXPO_PUBLIC_SUPABASE_ANON_KEY',
} as const;

/** Names of required variables that are empty, so the app can say what to set instead of failing obscurely. */
export const missingConfig: string[] = Object.entries(REQUIRED)
  .filter(([k]) => !raw[k as keyof typeof REQUIRED]?.trim())
  .map(([, name]) => name);

export const config = {
  apiUrl: (raw.apiUrl ?? '').trim().replace(/\/+$/, ''),
  supabaseUrl: (raw.supabaseUrl ?? '').trim(),
  supabaseAnonKey: (raw.supabaseAnonKey ?? '').trim(),
  mediaBaseUrl:
    raw.mediaBaseUrl?.trim() || (raw.supabaseUrl ? `${raw.supabaseUrl.trim()}/storage/v1/object/public/product-media` : ''),
  theme: raw.theme?.trim(),
};
