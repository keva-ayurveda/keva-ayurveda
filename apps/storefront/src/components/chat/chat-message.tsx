"use client";

import { useEffect, useMemo, useState } from "react";
import { chatbot } from "@/content/chatbot";
import { splitWords, typingDelayMs, wordRevealMs, type ChatMessage } from "@/lib/chatbot";
import { cn } from "@/lib/cn";

const bubble = "max-w-[85%] rounded-2xl px-4 py-2.5 text-[0.9375rem] leading-relaxed break-words";
const botBubble = cn(bubble, "self-start rounded-bl-md border border-forest-900/10 bg-white text-forest-900");
const userBubble = cn(bubble, "self-end rounded-br-md bg-forest-900 text-ivory");

/** A message shown in full. Screen readers hear who said it. */
export function ChatBubble({ message }: { message: Pick<ChatMessage, "from" | "text"> }) {
  return (
    <div className={message.from === "bot" ? botBubble : userBubble}>
      <span className="sr-only">{chatbot.speaker[message.from]} </span>
      {message.text}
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
 * A bot message on its way in: dots for a moment, then the text one word at a time. All of it is
 * hidden from screen readers; they get the whole message once, from the `ChatBubble` that replaces
 * this when `onDone` is called. With reduced motion there is no wait and no animation.
 */
export function BotTyping({ message, onDone }: { message: ChatMessage; onDone: (id: number) => void }) {
  const words = useMemo(() => splitWords(message.text), [message.text]);
  /** How many words are visible; null while the dots are showing. */
  const [shown, setShown] = useState<number | null>(null);

  useEffect(() => {
    const done = () => onDone(message.id);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const now = setTimeout(done, 0);
      return () => clearTimeout(now);
    }
    let interval: ReturnType<typeof setInterval> | undefined;
    let finish: ReturnType<typeof setTimeout> | undefined;
    const start = setTimeout(() => {
      let count = 1;
      setShown(count);
      interval = setInterval(() => {
        count += 1;
        setShown(count);
        if (count >= words.length) {
          clearInterval(interval);
          // let the last word finish fading in
          finish = setTimeout(done, 160);
        }
      }, wordRevealMs(words.length));
    }, typingDelayMs(message.text));
    return () => {
      clearTimeout(start);
      clearInterval(interval);
      clearTimeout(finish);
    };
  }, [message.id, message.text, words.length, onDone]);

  if (shown === null) return <TypingDots />;

  return (
    <div className={botBubble} aria-hidden>
      {/* every word is laid out from the start, so the bubble keeps its size while the text appears */}
      {words.map((word, i) => (
        <span key={i} className={cn("transition-opacity duration-150", i < shown ? "opacity-100" : "opacity-0")}>
          {word}{" "}
        </span>
      ))}
    </div>
  );
}
