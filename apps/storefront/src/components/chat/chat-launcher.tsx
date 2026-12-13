"use client";

import { CalendarCheck } from "lucide-react";
import { chatbot } from "@/content/chatbot";
import { ctaHref } from "@/content/site";
import { AssistantAvatar } from "./assistant-avatar";
import { useChat } from "./chat-provider";

const launcherClass =
  "glass-ios fixed bottom-3 right-3 sm:bottom-4 sm:right-4 z-40 max-lg:hidden flex min-h-16 cursor-pointer items-center gap-3 rounded-full p-2 text-forest-950 transition-transform hover:scale-[1.03] min-[1700px]:pl-5 sm:bottom-6 sm:right-6";

/**
 * The floating chat button (desktop only; phones and tablets use the Book tab in the bottom tab bar). While the store has the chat switched off (or the switch cannot be
 * read) it is the WhatsApp link it has always been; with the chat on, it opens the chat widget.
 */
export function ChatLauncher() {
  const { enabled, isOpen, open, close } = useChat();

  const body = (
    <>
      <span className="hidden max-w-52 text-left text-xs leading-snug min-[1700px]:block">
        <b className="block text-sm">{chatbot.launcher.title}</b>
        {chatbot.launcher.text}
      </span>
      {/* the booking assistant (a friendly woman with a headset), with a calendar badge: this is where visits get booked */}
      <span className="relative size-12 shrink-0">
        <AssistantAvatar className="size-12 ring-2 ring-white" />
        <span
          aria-hidden
          className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-sage text-forest-950 ring-2 ring-white"
        >
          <CalendarCheck className="size-3" strokeWidth={2.2} />
        </span>
      </span>
    </>
  );

  if (!enabled) {
    return (
      <a
        href={ctaHref}
        data-chat
        data-analytics-placement="floating"
        data-floating-action
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Book an appointment with Keva Ayurveda on WhatsApp"
        className={launcherClass}
      >
        {body}
      </a>
    );
  }

  return (
    <button
      type="button"
      data-chat-launcher
      data-floating-action
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      aria-label={chatbot.launcher.label}
      onClick={isOpen ? close : open}
      className={launcherClass}
    >
      {body}
    </button>
  );
}
