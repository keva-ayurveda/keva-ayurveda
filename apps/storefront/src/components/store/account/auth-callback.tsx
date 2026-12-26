"use client";

import { use, useEffect } from "react";
import { browser } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { engagement } from "@store/analytics";
import { safeNextPath } from "@store/storefront-kit/react";
import { LOGIN_PATH, loadSupabase } from "@/lib/auth";

/**
 * Google sends the shopper back here with `?code=`. The Supabase client exchanges it for a session
 * as it starts (PKCE, detectSessionInUrl), so this only waits for that, then moves on to `next`.
 */
export function AuthCallback() {
  use(browser("The sign-in code is exchanged in the browser that started it."));
  const router = useRouter();
  const search = useSearchParams();

  useEffect(() => {
    const next = safeNextPath(search.get("next"), "/account");
    const failed = () => router.replace(`${LOGIN_PATH}?error=callback&next=${encodeURIComponent(next)}`);
    if (search.get("error")) {
      engagement.authFailed({ method: "google", stage: "oauth", reason: search.get("error") ?? "unknown" });
      failed();
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const supabase = await loadSupabase();
        const { data } = await supabase.auth.getSession();
        if (!alive) return;
        if (!data.session) return failed();
        const created = Date.parse(data.session.user.created_at);
        engagement.signedIn({ method: "google", isNewUser: Date.now() - created < 120_000 });
        router.replace(next);
        router.refresh();
      } catch {
        if (alive) failed();
      }
    })();
    return () => {
      alive = false;
    };
  }, [router, search]);

  return (
    <p role="status" className="flex items-center justify-center gap-3 py-12 sm:py-24 text-forest-900">
      <Loader2 aria-hidden className="size-5 animate-spin text-gold-700 motion-reduce:animate-none" />
      Signing you in…
    </p>
  );
}
