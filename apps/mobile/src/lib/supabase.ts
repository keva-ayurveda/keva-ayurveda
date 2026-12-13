import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import { config } from './config';
import { createChunkedStorage } from './secure-storage';

/** The session lives in the Keychain/Keystore, chunked because it outgrows one entry. */
const sessionStorage = createChunkedStorage({
  getItemAsync: (k) => SecureStore.getItemAsync(k),
  setItemAsync: (k, v) => SecureStore.setItemAsync(k, v, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
  deleteItemAsync: (k) => SecureStore.deleteItemAsync(k),
});

let client: SupabaseClient | null = null;

function create(): SupabaseClient {
  const c = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      storage: sessionStorage,
      persistSession: true,
      autoRefreshToken: true,
      // No URL-based sign-in on native.
      detectSessionInUrl: false,
    },
  });
  // Refresh tokens only while the app is in the foreground (Supabase's React Native guidance).
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void c.auth.startAutoRefresh();
    else void c.auth.stopAutoRefresh();
  });
  return c;
}

export function supabase(): SupabaseClient {
  return (client ??= create());
}

/** For storefront-kit's AuthProvider / usePhoneOtp, which take a lazy getter. */
export const getSupabase = async () => supabase();
