"use client";

import type { ComponentProps } from "react";
import { CtaLink } from "@/components/ui/cta-link";
import { openEnquiry, type EnquiryTag } from "@/lib/enquiry-popup";
import { BOOKINGS_ENABLED } from "@/lib/store";

/**
 * A button that opens the enquiry popup with its message filled in (`about`). It is a real link to `href` (a
 * WhatsApp chat), which is where it goes when website bookings are off or the script has not loaded.
 */
export function EnquiryButton({
  about,
  tag,
  href,
  children,
  ...rest
}: { about: string; tag?: EnquiryTag; href: string } & Omit<ComponentProps<typeof CtaLink>, "href" | "external" | "onClick">) {
  return (
    <CtaLink
      href={href}
      external
      onClick={(e) => {
        if (!BOOKINGS_ENABLED) return;
        e.preventDefault();
        openEnquiry(about, tag);
      }}
      {...rest}
    >
      {children}
    </CtaLink>
  );
}
