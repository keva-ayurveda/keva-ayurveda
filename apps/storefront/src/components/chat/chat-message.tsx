"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { chatbot } from "@/content/chatbot";
import { ctaHref, site } from "@/content/site";
import { formatWhatsappText, typingDelayMs, type ChatEntry } from "@/lib/chatbot";
import { cn } from "@/lib/cn";

const bubble = "max-w-[85%] rounded-2xl px-4 py-2.5 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line";
const botBubble = cn(bubble, "self-start rounded-bl-md border border-forest-900/10 bg-white text-forest-900");
const userBubble = cn(bubble, "self-end rounded-br-md bg-forest-900 text-ivory");
const linkText = "font-medium text-forest-700 underline decoration-forest-700/40 underline-offset-2 hover:decoration-forest-700";

/** The store's own addresses: links to them in the menu's text open as paths on whichever address is in use. */
const SITE_HOSTS = (() => {
  const host = new URL(site.url).hostname.replace(/^www\./, "");
  return [host, `www.${host}`];
})();

/** WhatsApp's *bold* / _italic_ / ~strike~ and links, drawn as elements (never as HTML). Also the booking page's. */
export function RichText({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
  return (
    <>
      {formatWhatsappText(text, SITE_HOSTS).map((part, i) => {
        switch (part.kind) {
          case "bold":
            return <strong key={i}>{part.text}</strong>;
          case "italic":
            return <em key={i}>{part.text}</em>;
          case "strike":
            return <s key={i}>{part.text}</s>;
          case "link":
            return part.href.startsWith("/") ? (
              <Link key={i} href={part.href} onClick={onNavigate} className={linkText}>
                {part.text}
              </Link>
            ) : (
              <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className={linkText}>
                {part.text}
                <span className="sr-only"> {chatbot.options.newTab}</span>
              </a>
            );
          default:
            return <span key={i}>{part.text}</span>;
        }
      })}
    </>
  );
}

/** A picture or clip the menu sends. One that fails to load is hidden rather than shown broken. */
function Media({ entry }: { entry: Extract<ChatEntry, { type: "image" | "video" }> }) {
  const [broken, setBroken] = useState(false);
  if (broken && !entry.caption) return null;
  return (
    <div className={cn(botBubble, "overflow-hidden p-1.5")}>
      {!broken &&
        (entry.type === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element -- media hosts come from the menu, not next.config
          <img
            src={entry.url}
            alt={entry.caption ?? ""}
            loading="lazy"
            onError={() => setBroken(true)}
            className="max-h-72 w-full rounded-xl object-cover"
          />
        ) : (
          <video
            src={entry.url}
            controls
            playsInline
            preload="metadata"
            onError={() => setBroken(true)}
            className="max-h-72 w-full rounded-xl bg-forest-950"
          />
        ))}
      {entry.caption && (
        <p className="px-2.5 pb-1 pt-2">
          <RichText text={entry.caption} />
        </p>
      )}
    </div>
  );
}

/** A message shown in full. Screen readers hear who said it. */
export function ChatBubble({ entry, onNavigate }: { entry: ChatEntry; onNavigate?: () => void }) {
  if (entry.from === "user") {
    return (
      <div className={userBubble}>
        <span className="sr-only">{chatbot.speaker.user} </span>
        {entry.text}
      </div>
    );
  }
  if (entry.type === "link") {
    const href = entry.url ?? ctaHref;
    return (
      <div className={cn(botBubble, "flex flex-col gap-3")}>
        <p>
          <span className="sr-only">{chatbot.speaker.bot} </span>
          <RichText text={entry.text} onNavigate={onNavigate} />
        </p>
        {/* data-chat: the booking popup takes over every other link to the WhatsApp address */}
        <a
          href={href}
          data-chat
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            buttonVariants(),
            "h-auto min-h-11 cursor-pointer gap-2 rounded-full bg-sage px-5 py-2 text-sm font-semibold text-forest-950 hover:bg-mint",
          )}
        >
          <MessageCircle aria-hidden className="size-4" />
          {entry.url ? entry.label : chatbot.messages.whatsappLabel}
          <span className="sr-only"> {chatbot.options.newTab}</span>
        </a>
      </div>
    );
  }
  if (entry.type !== "text") return <Media entry={entry} />;
  return (
    <div className={botBubble}>
      <span className="sr-only">{chatbot.speaker.bot} </span>
      <RichText text={entry.text} onNavigate={onNavigate} />
    </div>
  );
}

/** Three dots: "Keva is writing". `label` is read out instead of the dots, when given. */
export function TypingDots({ label }: { label?: string }) {
  return (
    <div className={cn(botBubble, "flex items-center gap-1.5 py-4")}>
      {label && <span className="sr-only">{label}</span>}
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          aria-hidden
          style={{ animationDelay: `${delay}ms` }}
          className="size-1.5 animate-bounce rounded-full bg-forest-900/55 motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

/**
 * A bot message on its way in: dots for a moment (longer for longer text), then `onDone` swaps in the full
 * bubble, which fades in. With reduced motion there is no wait.
 */
export function BotTyping({ entry, onDone }: { entry: Extract<ChatEntry, { from: "bot" }>; onDone: (id: number) => void }) {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const text = entry.type === "text" || entry.type === "link" ? entry.text : (entry.caption ?? "");
    const timer = setTimeout(() => onDone(entry.id), reduced ? 0 : typingDelayMs(text));
    return () => clearTimeout(timer);
  }, [entry, onDone]);

  return <TypingDots />;
}

/** The full bubble once its dots are done, faded in (no animation with reduced motion). */
export function ArrivedBubble({ entry, animate, onNavigate }: { entry: ChatEntry; animate: boolean; onNavigate?: () => void }) {
  return (
    <div
      className={cn(
        "flex flex-col",
        animate && "animate-in fade-in slide-in-from-bottom-1 duration-300 motion-reduce:animate-none",
      )}
    >
      <ChatBubble entry={entry} onNavigate={onNavigate} />
    </div>
  );
}
