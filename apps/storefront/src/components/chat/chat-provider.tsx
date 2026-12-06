"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { engagement } from "@store/analytics";
import { chatbot, chatEnquiryOptions } from "@/content/chatbot";
import {
  appointmentRequest,
  chatReducer,
  initialChatState,
  isSettled,
  refusedFields,
  type ChatAction,
  type ChatAnswers,
  type ChatState,
} from "@/lib/chatbot";
import { announcePanelOpen, onOtherPanelOpen } from "@/lib/panel-events";
import { storeApi } from "@/lib/store";

/** The store-wide switch for website bookings (admin, Settings, Features): the booking form's and the chat's. */
const FLAG = "appointments";
/** Which form a request came from, in analytics. */
const FORM = "chat";
const API_CONFIGURED = !!process.env.NEXT_PUBLIC_API_URL?.trim();

// The panel is only fetched once the store has the chat switched on.
const ChatPanel = dynamic(() => import("./chat-panel").then((m) => m.ChatPanel), { ssr: false });

interface ChatContextValue {
  /** True once the API reports the `appointments` feature on. Until then the launcher is a WhatsApp link. */
  enabled: boolean;
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

const ChatContext = createContext<ChatContextValue>({ enabled: false, isOpen: false, open: () => {}, close: () => {} });
export const useChat = () => useContext(ChatContext);

const script = chatbot.messages;

/**
 * Site-wide chat widget (a fixed script, not AI). Lives in the root layout, so the conversation
 * survives moving between pages and closing the panel. It is kept in memory only: nothing the
 * visitor types is written to storage, the URL, analytics or the console. A finished chat is saved
 * as a request in the admin's Appointments page, like the booking form's.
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
    // No API address (the clinic site before launch) or no answer: the launcher stays a WhatsApp link.
    if (!API_CONFIGURED) return;
    let live = true;
    storeApi.features().then(
      (features) => {
        if (live && features?.[FLAG] === true) setEnabled(true);
      },
      () => {},
    );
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
      // Analytics get the centre (picked from our own list) and nothing the visitor typed.
      try {
        const topic = chatEnquiryOptions.find((option) => option.value === answers.enquiry)?.label ?? "";
        await storeApi.appointments.create(appointmentRequest(answers, topic));
        engagement.appointmentRequested({ via: "website", form: FORM, location: answers.branch });
        result = { type: "saved" };
      } catch (err) {
        const fields = refusedFields(err);
        engagement.appointmentRequestFailed({ reason: fields ? "invalid" : "unavailable", form: FORM });
        result = { type: "save_failed", fields };
      }
      if (seq === saveSeq.current) commit(result);
    },
    [commit],
  );

  const act = useCallback(
    (action: ChatAction) => {
      const { prev, next } = commit(action);
      if (next === prev) return;
      if (prev.step === "enquiry" && next.step === "branch") engagement.appointmentFormStarted({ form: FORM });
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
