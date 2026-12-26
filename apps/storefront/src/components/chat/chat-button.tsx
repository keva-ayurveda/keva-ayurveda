"use client";

import type { ComponentProps } from "react";
import { CtaLink } from "@/components/ui/cta-link";
import { ctaHref } from "@/content/site";
import { useChat } from "./chat-provider";

/**
 * A button that opens the site's chat (Keva's WhatsApp menu, run on the website). It is a real link to Keva's
 * WhatsApp chat, which is where it goes while the store has the chat switched off or the script has not loaded:
 * the same fallback as the floating chat button (chat-launcher.tsx).
 */
export function ChatButton({ children, ...rest }: Omit<ComponentProps<typeof CtaLink>, "href" | "external" | "onClick">) {
  const { enabled, open } = useChat();
  return (
    <CtaLink
      href={ctaHref}
      external
      onClick={(e) => {
        if (!enabled) return;
        e.preventDefault();
        open();
      }}
      {...rest}
    >
      {children}
    </CtaLink>
  );
}
