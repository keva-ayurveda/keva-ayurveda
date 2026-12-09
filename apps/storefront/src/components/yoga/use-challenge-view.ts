"use client";

import { useCallback, useEffect, useState } from "react";
import type { YogaChallengeView } from "@store/storefront-kit";
import { useAuth } from "@store/storefront-kit/react";
import { storeApi } from "@/lib/store";

export type ChallengeLoad = { state: "loading" } | { state: "ready"; view: YogaChallengeView } | { state: "error" };

/**
 * The signed-in customer's challenge, read from the API on mount and kept in component state only (no query cache,
 * no storage), so it is gone when the page is. `set` replaces it with a view the API just returned.
 */
export function useChallengeView() {
  const { signedIn, accessToken } = useAuth();
  const [load, setLoad] = useState<ChallengeLoad>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    storeApi.yoga
      .challenge(accessToken)
      .then((view) => !cancelled && setLoad({ state: "ready", view }))
      .catch(() => !cancelled && setLoad({ state: "error" }));
    return () => {
      cancelled = true;
    };
  }, [accessToken, attempt]);

  const set = useCallback((view: YogaChallengeView) => setLoad({ state: "ready", view }), []);
  const retry = useCallback(() => {
    setLoad({ state: "loading" });
    setAttempt((n) => n + 1);
  }, []);
  return { load: signedIn ? load : ({ state: "loading" } as ChallengeLoad), set, retry };
}
