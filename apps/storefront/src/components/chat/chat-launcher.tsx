"use client";

import { MessageCircle } from "lucide-react";
import { chatbot } from "@/content/chatbot";
import { ctaHref } from "@/content/site";
import { useBooking } from "@/components/layout/booking-popup";
import { useChat } from "./chat-provider";

const pill =
  "glass-ios flex min-h-16 cursor-pointer items-center gap-3 rounded-full p-2 text-forest-950 transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900";
const disc = "grid size-12 place-items-center rounded-full";

/** The WhatsApp mark (Simple Icons). lucide has no brand icons. */
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

/**
 * The floating pair in the bottom-right corner: a WhatsApp link and a chat button. With the store's
 * chat switched on, the chat button opens the chat widget; while it is off (or the switch cannot be
 * read) it opens the booking form instead, so the button always does something.
 */
export function ChatLauncher() {
  const { enabled, isOpen, open, close } = useChat();
  const booking = useBooking();

  return (
    <div data-floating-action className="fixed bottom-3 right-3 z-40 flex items-center gap-2 sm:bottom-6 sm:right-6 sm:gap-3">
      {/* data-chat: the booking popup takes over every other link to this address */}
      <a
        href={ctaHref}
        data-chat
        data-analytics-placement="floating"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with Keva Ayurveda on WhatsApp"
        className={pill}
      >
        <span className={`${disc} bg-[#25D366] text-white`}>
          <WhatsAppIcon className="size-6" />
        </span>
      </a>
      <button
        type="button"
        data-chat-launcher
        aria-haspopup="dialog"
        aria-expanded={enabled ? isOpen : undefined}
        aria-label={enabled ? chatbot.launcher.label : "Book an appointment"}
        onClick={enabled ? (isOpen ? close : open) : () => booking.open("floating")}
        className={`${pill} min-[1700px]:pl-5`}
      >
        <span className="hidden max-w-52 text-left text-xs leading-snug min-[1700px]:block">
          <b className="block text-sm">{chatbot.launcher.title}</b>
          {chatbot.launcher.text}
        </span>
        <span className={`${disc} bg-white/60 text-forest-900`}>
          <MessageCircle aria-hidden className="size-6" />
        </span>
      </button>
    </div>
  );
}
