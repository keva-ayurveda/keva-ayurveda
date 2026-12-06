import { Phone } from "lucide-react";
import { ChatLauncher } from "@/components/chat/chat-launcher";
import { site, tel } from "@/content/site";

/**
 * Persistent chat button (all sizes) and call button (mobile), as on the original site. The chat button is a
 * WhatsApp link until the store switches the chat widget on (see components/chat/chat-launcher.tsx).
 */
export function FloatingActions() {
  return (
    <>
      <a
        href={tel(site.phone.consult)}
        aria-label="Call now"
        data-floating-action
        data-analytics-placement="floating"
        className="glass-ios fixed bottom-4 left-8 z-40 grid size-16 cursor-pointer place-items-center rounded-full text-forest-950 transition-transform hover:scale-105 lg:hidden"
      >
        <Phone aria-hidden className="size-7" />
      </a>
      <ChatLauncher />
    </>
  );
}
