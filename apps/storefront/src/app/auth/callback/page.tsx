import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { STORE_ENABLED } from "@/lib/store";
import { AuthCallback } from "@/components/store/account/auth-callback";

export const metadata: Metadata = { title: "Signing in", robots: { index: false, follow: false } };

export default function AuthCallbackPage() {
  if (!STORE_ENABLED) notFound();
  return (
    <Suspense fallback={null}>
      <AuthCallback />
    </Suspense>
  );
}
