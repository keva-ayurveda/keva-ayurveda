"use client";

import { useCallback, useEffect, useRef } from "react";
import Image from "next/image";
import { RotateCcw, X } from "lucide-react";
import { chatbot } from "@/content/chatbot";
import { isSettled, type ChatOption, type ChatState, type ContactDetails } from "@/lib/chatbot";
import { cn } from "@/lib/cn";
import { ArrivedBubble, BotTyping, TypingDots } from "./chat-message";
import { ChatStepControls } from "./chat-step";

const headerButton =
  "grid size-11 cursor-pointer place-items-center rounded-full text-ivory/90 transition-colors duration-200 hover:bg-white/10 hover:text-ivory focus-visible:outline-2 focus-visible:outline-sage";

/**
 * The chat window. Desktop: a panel above the floating chat button, where the booking popup also
 * opens (the two close each other, see lib/panel-events.ts). Phones: a full-height bottom sheet over a
 * dim backdrop (a thin strip of page shows above it) that stays above the on-screen keyboard. It only draws `state`; ChatProvider owns it.
 */
export function ChatPanel({
  state,
  isOpen,
  onClose,
  onRestart,
  onSettle,
  onChoose,
  onType,
  onContact,
  onRetry,
  onPayAtCentre,
  onHeard,
}: {
  state: ChatState;
  isOpen: boolean;
  onClose: () => void;
  onRestart: () => void;
  onSettle: (id: number) => void;
  onChoose: (option: ChatOption) => void;
  onType: (text: string) => void;
  onContact: (contact: ContactDetails, label: string) => void;
  onRetry: () => void;
  onPayAtCentre: () => Promise<boolean>;
  onHeard: (choice: string) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const ready = isSettled(state);
  const settle = useCallback((id: number) => onSettle(id), [onSettle]);

  // Bot messages play one at a time: everything up to the first one still on its way in.
  const firstPending = state.messages.findIndex((m) => m.from === "bot" && !m.settled);
  const visible =
    firstPending === -1
      ? state.messages
      : state.messages.slice(0, firstPending + 1);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  // Keep the newest part of the conversation in view, whatever made it taller. With a field to type
  // in, that is the very end; with a list of options, the question stays visible above them.
  useEffect(() => {
    const box = scroller.current;
    const inner = content.current;
    if (!box || !inner) return;
    const toNewest = () => {
      const end = box.scrollHeight - box.clientHeight;
      const question = inner.querySelector<HTMLElement>(
        "[role=log] > :last-child",
      );
      const options = inner.querySelector("[data-chat-focus]:not(input)");
      if (!question || !options) {
        box.scrollTop = end;
        return;
      }
      const top =
        question.getBoundingClientRect().top -
        box.getBoundingClientRect().top +
        box.scrollTop;
      box.scrollTop = Math.min(end, Math.max(0, top - 12));
    };
    toNewest();
    const observer = new ResizeObserver(toNewest);
    observer.observe(inner);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // Focus follows the conversation: the new field or first option once the message is out; the
  // panel itself while a message is on its way and the control that had focus has gone.
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      const root = panel.current;
      if (!root) return;
      const target = ready
        ? root.querySelector<HTMLElement>("[data-chat-focus]")
        : null;
      if (target) target.focus({ preventScroll: true });
      else if (!root.contains(document.activeElement))
        root.focus({ preventScroll: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [isOpen, ready, state.status, state.reply]);

  // Phones: sit on top of the on-screen keyboard and never grow taller than what is left above it.
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = panel.current;
    if (!isOpen || !viewport || !root) return;
    const sync = () => {
      // A pinch-zoomed page also has a small visual viewport; that is not a keyboard.
      const zoomed = Math.abs(viewport.scale - 1) > 0.01;
      const keyboard = zoomed
        ? 0
        : Math.max(
            0,
            window.innerHeight - viewport.height - viewport.offsetTop,
          );
      root.style.setProperty("--chat-keyboard", `${Math.round(keyboard)}px`);
      if (zoomed) root.style.removeProperty("--chat-viewport");
      else
        root.style.setProperty(
          "--chat-viewport",
          `${Math.round(viewport.height)}px`,
        );
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      root.style.removeProperty("--chat-keyboard");
      root.style.removeProperty("--chat-viewport");
    };
  }, [isOpen]);

  // Phones: while the sheet is open the page behind it stays still. A swipe on the backdrop, on the sheet's header or
  // past the end of the conversation would otherwise scroll the page underneath. Set on <html>, so it doesn't fight the
  // mobile menu's lock on <body>. Desktop keeps the page scrollable beside the small panel.
  useEffect(() => {
    if (!isOpen || !window.matchMedia("(max-width: 639.98px)").matches) return;
    const html = document.documentElement;
    const before = { overflow: html.style.overflow, overscroll: html.style.overscrollBehavior };
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    return () => {
      html.style.overflow = before.overflow;
      html.style.overscrollBehavior = before.overscroll;
    };
  }, [isOpen]);

  return (
    <>
      {/* phones: dim backdrop behind the bottom sheet */}
      <div
        aria-hidden
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-50 touch-none bg-forest-950/45 transition-opacity duration-500 sm:hidden",
          isOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <div
        ref={panel}
        role="dialog"
        aria-label={chatbot.header.dialogLabel}
        aria-hidden={!isOpen}
        inert={!isOpen}
        tabIndex={-1}
        className={cn(
          "fixed inset-x-0 bottom-[var(--chat-keyboard,0px)] z-50 flex h-[calc(var(--chat-viewport,100dvh)_-_max(0.75rem,env(safe-area-inset-top)))] w-full origin-bottom-right flex-col overflow-hidden rounded-t-[1.75rem] bg-[#f5f0e6] text-forest-900 shadow-[0_30px_70px_-20px_rgb(13_31_23/0.55)] outline-none",
          "sm:inset-x-auto sm:bottom-[7.75rem] sm:right-6 sm:h-[min(38rem,calc(100dvh_-_9rem))] sm:w-[24rem] sm:rounded-[1.75rem]",
          "transition-[opacity,transform,visibility] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:duration-0",
          isOpen
            ? "visible translate-y-0 scale-100 opacity-100"
            : "invisible translate-y-full opacity-100 sm:translate-y-6 sm:scale-95 sm:opacity-0",
        )}
      >
        {/* A messaging-app look, deliberately unlike the site around it: a dark header with the Keva mark over a
            warm parchment conversation area with a faint dot texture. */}
        <div className="shrink-0 touch-none bg-forest-950 text-ivory">
          <span
            aria-hidden
            className="mx-auto mt-2.5 block h-1 w-10 rounded-full bg-white/25 sm:hidden"
          />
          <div className="flex items-center gap-3 py-2 pl-4 pr-3 sm:py-3">
            <span className="relative size-10 shrink-0">
              {/* the mark has a margin around its green disc: scale it up inside the round clip so the disc fills it */}
              <span className="block size-10 overflow-hidden rounded-full ring-1 ring-white/20">
                <Image
                  src="/brand/keva-mark.png"
                  alt=""
                  width={40}
                  height={40}
                  className="size-10 scale-[1.1]"
                />
              </span>
              {/* online dot: outside the clip so it sits whole on the edge of the disc */}
              <span
                aria-hidden
                className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full bg-sage ring-2 ring-forest-950"
              />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="font-sans text-base font-semibold text-ivory">
                {chatbot.header.title}
              </p>
              <p className="truncate text-xs text-sage-100/75">
                {chatbot.header.subtitle}
              </p>
            </div>
            <button
              type="button"
              aria-label={chatbot.header.restart}
              title={chatbot.header.restart}
              onClick={onRestart}
              className={headerButton}
            >
              <RotateCcw aria-hidden className="size-5" />
            </button>
            <button
              type="button"
              aria-label={chatbot.header.close}
              title={chatbot.header.close}
              onClick={onClose}
              className={headerButton}
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
        </div>

        <div
          ref={scroller}
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[radial-gradient(rgb(13_31_23/0.06)_1px,transparent_1px)] bg-[size:16px_16px]"
        >
          <div
            ref={content}
            className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4"
          >
            <div
              role="log"
              aria-live="polite"
              aria-label={chatbot.options.conversation}
              className="flex flex-col gap-2.5"
            >
              {visible.map((message) =>
                message.from === "bot" && !message.settled ? (
                  <BotTyping
                    key={message.id}
                    entry={message}
                    onDone={settle}
                  />
                ) : (
                  <ArrivedBubble
                    key={message.id}
                    entry={message}
                    animate
                    onNavigate={onClose}
                  />
                ),
              )}
              {(state.status === "sending" || state.status === "idle") &&
                ready && <TypingDots label={chatbot.waiting} />}
              {state.status === "failed" && ready && (
                <ArrivedBubble
                  entry={{
                    id: 0,
                    from: "bot",
                    settled: true,
                    type: "text",
                    text: chatbot.messages.failed,
                  }}
                  animate
                />
              )}
            </div>
            {ready && (
              <ChatStepControls
                state={state}
                onChoose={onChoose}
                onType={onType}
                onContact={onContact}
                onRetry={onRetry}
                onPayAtCentre={onPayAtCentre}
                onHeard={onHeard}
                onClose={onClose}
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}
