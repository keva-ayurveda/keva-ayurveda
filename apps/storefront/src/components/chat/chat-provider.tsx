"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { ApiError } from "@store/storefront-kit";
import { chatbot, chatEnquiryOptions } from "@/content/chatbot";
import { chatReducer, initialChatState, isSettled, type ChatAction, type ChatAnswers, type ChatState } from "@/lib/chatbot";
import { loadFeatures } from "@/lib/features";
import { announcePanelOpen, onOtherPanelOpen } from "@/lib/panel-events";
import { BOOKINGS_ENABLED, storeApi } from "@/lib/store";

// The panel is only fetched once the store takes bookings on the website.
const ChatPanel = dynamic(() => import("./chat-panel").then((m) => m.ChatPanel), { ssr: false });

interface ChatContextValue {
  /**
   * True when website bookings are on: `NEXT_PUBLIC_BOOKINGS_ENABLED` here and the `appointments` feature in
   * the API, the same two switches as the booking form. Until then the launcher is a WhatsApp link.
   */
  enabled: boolean;
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

const ChatContext = createContext<ChatContextValue>({ enabled: false, isOpen: false, open: () => {}, close: () => {} });
export const useChat = () => useContext(ChatContext);

const script = chatbot.messages;

/** The booking's topic in Admin → Appointments: what the visitor picked, and that it came from the chat. */
function chatTopic(enquiry: string | undefined): string {
  const label = chatEnquiryOptions.find((o) => o.value === enquiry)?.label ?? "Enquiry";
  return `${label} (${chatbot.topicSuffix})`;
}

/** The fields a 400 `invalid` answer names; null for anything the visitor cannot correct (network, 404, 5xx). */
function refusedFields(err: unknown): string[] | null {
  const e = err as Partial<ApiError> | null;
  const fields = e?.status === 400 ? (e.body as { fields?: unknown } | null)?.fields : null;
  return Array.isArray(fields) ? fields.filter((f): f is string => typeof f === "string") : null;
}

/**
 * Site-wide chat widget (a fixed script, not AI). Lives in the root layout, so the conversation
 * survives moving between pages and closing the panel. It is kept in memory only: nothing the
 * visitor types is written to storage, the URL, analytics or the console.
 */
export function ChatProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const [state, setState] = useState<ChatState>(() => initialChatState(script));
  // The newest state, readable inside event handlers before React has re-rendered.
  const latest = useRef<ChatState | null>(null);
  if (latest.current === null) latest.current = state;
  // Counts saves and restarts, so the answer to an abandoned save is dropped.
  const saveSeq = useRef(0);

  useEffect(() => {
    if (!BOOKINGS_ENABLED) return;
    let live = true;
    void loadFeatures().then((features) => {
      if (live && features.appointments === true) setEnabled(true);
    });
    return () => {
      live = false;
    };
  }, []);

  const open = useCallback(() => {
    setOpen(true);
    announcePanelOpen("chat");
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    document.querySelector<HTMLElement>("[data-chat-launcher]")?.focus({ preventScroll: true });
  }, []);

  // The booking popup opens in the same corner: make way for it.
  useEffect(() => onOtherPanelOpen("chat", () => setOpen(false)), []);

  const commit = useCallback((action: ChatAction) => {
    const prev = latest.current!;
    const next = chatReducer(script, prev, action);
    if (next !== prev) {
      latest.current = next;
      setState(next);
    }
    return { prev, next };
  }, []);

  const save = useCallback(
    async (answers: ChatAnswers) => {
      const seq = ++saveSeq.current;
      let result: ChatAction;
      try {
        // Saved as an ordinary website booking: it lands in Admin → Appointments with the form's
        // bookings, where staff confirm it and the WhatsApp confirmation and reminder go out.
        const email = answers.email?.trim();
        await storeApi.appointments.create({
          name: (answers.name ?? "").trim(),
          phone: answers.phone ?? "",
          ...(email ? { email } : {}),
          topic: chatTopic(answers.enquiry),
          location: answers.branch ?? "",
          preferredDate: answers.date ?? "",
        });
        result = { type: "saved" };
      } catch (err) {
        result = { type: "save_failed", fields: refusedFields(err) };
      }
      if (seq === saveSeq.current) commit(result);
    },
    [commit],
  );

  const act = useCallback(
    (action: ChatAction) => {
      const { prev, next } = commit(action);
      if (next === prev) return;
      if (next.step === "submitting" && prev.step !== "submitting") void save(next.answers);
      // "Order Medicine Online": once the reply has been shown, go to the store.
      if (action.type === "settle" && next.step === "shop" && isSettled(next)) {
        router.push(chatbot.shopHref);
        close();
      }
    },
    [commit, save, router, close],
  );

  const restart = useCallback(() => {
    saveSeq.current += 1;
    commit({ type: "restart" });
  }, [commit]);

  const value = useMemo(() => ({ enabled, isOpen, open, close }), [enabled, isOpen, open, close]);

  return (
    <ChatContext.Provider value={value}>
      {children}
      {enabled && <ChatPanel state={state} isOpen={isOpen} onClose={close} onRestart={restart} onAct={act} />}
    </ChatContext.Provider>
  );
}
