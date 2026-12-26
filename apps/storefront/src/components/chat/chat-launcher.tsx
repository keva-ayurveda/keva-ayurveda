"use client";

import { CalendarCheck } from "lucide-react";
import { chatbot } from "@/content/chatbot";
import { ctaHref } from "@/content/site";
import { cn } from "@/lib/cn";
import { AssistantAvatar } from "./assistant-avatar";
import { useChat } from "./chat-provider";

/* Dark forest pill (the chat window's header colour) with a soft sage halo: it has to stand out over white sections as
   well as photos, which the earlier frosted-white glass did not. */
const launcherClass =
  "fixed right-3 z-30 flex min-h-16 max-lg:bottom-[calc(var(--tabbar-h,0px)+0.75rem)] sm:right-4 lg:z-40 cursor-pointer items-center gap-3 rounded-full bg-forest-950 p-2 text-ivory ring-1 ring-white/10 shadow-[0_0_0_5px_rgb(147_218_151/0.28),0_18px_40px_-12px_rgb(13_31_23/0.6)] transition-[transform,background-color] hover:scale-[1.03] hover:bg-forest-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest-950 min-[1700px]:pl-5 lg:bottom-6 lg:right-6";

/**
 * The floating chat button, in the bottom-right corner: above the bottom tab bar on phones and tablets, where it
 * steps aside while the chat is open (its sheet rises from that edge). While the store has the chat switched off (or the switch cannot be
 * read) it is the WhatsApp link it has always been; with the chat on, it opens the chat widget.
 */
export function ChatLauncher() {
  const { enabled, isOpen, open, close } = useChat();

  const body = (
    <>
      <span className="hidden max-w-52 text-left text-xs leading-snug min-[1700px]:block">
        <b className="block text-sm text-ivory">{chatbot.launcher.title}</b>
        <span className="text-sage-100/80">{chatbot.launcher.text}</span>
      </span>
      {/* the booking assistant (a friendly woman with a headset), with a calendar badge: this is where visits get booked */}
      <span className="relative size-12 shrink-0">
        <AssistantAvatar className="size-12 ring-2 ring-white" />
        <span
          aria-hidden
          className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-sage text-forest-950 ring-2 ring-forest-950"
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
      className={cn(launcherClass, isOpen && "max-lg:hidden")}
    >
      {body}
    </button>
  );
}
