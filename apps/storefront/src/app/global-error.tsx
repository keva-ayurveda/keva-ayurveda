"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { failures } from "@store/analytics";
import "./globals.css";

/**
 * The root layout itself failed, so nothing of the site's chrome is available: a bare page with its own <html>.
 * Reported as `page_crashed` with boundary "global" (it reaches PostHog only if the SDK had already loaded).
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
    failures.pageCrashed({ boundary: "global", message: error.message, digest: error.digest });
  }, [error]);

  return (
    <html lang="en">
      <body className="bg-ivory text-forest-950">
        <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center px-6 text-center">
          <h1 className="text-3xl font-semibold text-forest-900">Something went wrong</h1>
          <p className="mt-4 text-base leading-relaxed">The page could not be shown. Please try again in a moment.</p>
          <button
            type="button"
            onClick={reset}
            className="mt-8 inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold text-forest-950"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
