import { cacheLife } from "next/cache";
import { fetchAuthProviders, type AuthProviders } from "@/lib/auth";
import { storeApi } from "@/lib/store";

/** Which sign-in methods can work right now: Supabase's providers, the phone-code channels and the email flag. */
export type SignInOptions = {
  providers: AuthProviders;
  channels: { whatsapp: boolean; sms: boolean };
  emailLogin: boolean;
};

/**
 * The sign-in options, read on the server and cached for a minute, so the form can show as soon as the page
 * hydrates instead of waiting for three requests from the browser (Supabase settings, /v1/auth/channels and
 * /v1/features). `null` when the API can't be reached: the form then asks from the browser as before (see SignIn).
 */
export async function getSignInOptions(): Promise<SignInOptions | null> {
  "use cache";
  cacheLife("minutes");
  try {
    const [providers, channels, features] = await Promise.all([fetchAuthProviders(), storeApi.auth.channels(), storeApi.features()]);
    return { providers, channels, emailLogin: features.email_login === true };
  } catch {
    return null;
  }
}
