"use client";

import { useChat } from "@/components/chat/chat-provider";
import { useBooking } from "@/components/layout/booking-popup";
import { ctaHref } from "@/content/site";
import { cn } from "@/lib/cn";

/** WhatsApp's glyph, in the current text colour. Also used by the header's WhatsApp link on phones and tablets. */
export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </svg>
  );
}

/**
 * Floating WhatsApp button, desktop only: opens Keva's WhatsApp chat in a new tab, stacked above the chat button.
 * Phones and tablets have it in the header instead, left of the menu button (components/layout/header.tsx). It steps aside while the chat or the booking
 * sheet is open (both rise from that corner), and on cart and checkout through data-floating-action.
 * `data-chat` keeps the booking popup from catching the click (it opens for every other link to this URL).
 */
export function WhatsAppFab() {
  const chatOpen = useChat().isOpen;
  const bookingOpen = useBooking().isOpen;
  const hidden = chatOpen || bookingOpen;
  return (
    <a
      href={ctaHref}
      target="_blank"
      rel="noopener noreferrer"
      data-chat
      data-floating-action
      data-analytics-placement="floating-whatsapp"
      aria-label="Chat with Keva Ayurveda on WhatsApp"
      title="Chat on WhatsApp"
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      className={cn(
        "fixed bottom-[calc(var(--tabbar-h,0px)+1rem)] right-4 z-30 grid size-14 max-lg:hidden place-items-center rounded-full bg-[#25d366] text-white",
        "shadow-[0_12px_28px_-10px_rgb(13_31_23/0.55)] ring-2 ring-white transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        "hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-950 active:scale-95",
        // desktop: centred over the 4rem chat button (bottom-6 right-6), with a 0.75rem gap
        "lg:bottom-[6.25rem] lg:right-7",
        hidden && "pointer-events-none scale-75 opacity-0",
      )}
    >
      <WhatsAppIcon className="size-7" />
    </a>
  );
}
