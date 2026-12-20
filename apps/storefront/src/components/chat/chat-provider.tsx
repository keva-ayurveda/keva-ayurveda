"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { engagement } from "@store/analytics";
import { chatbot } from "@/content/chatbot";
import { consultationCopy } from "@/content/consultation";
import {
  ChatRequestError,
  chatReducer,
  initialChatState,
  MENU_ID,
  payAtCentreReply,
  postChat,
  type ChatAction,
  type ChatOption,
  type ChatRequest,
  type ChatState,
  type ContactDetails,
} from "@/lib/chatbot";
import { announcePanelOpen, onOtherPanelOpen } from "@/lib/panel-events";
import { API_URL, storeApi } from "@/lib/store";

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

/**
 * Site-wide chat widget. The conversation is Keva's WhatsApp menu, run by the API (POST /v1/chat), so the
 * website and WhatsApp ask the same questions. Lives in the root layout, so the conversation survives moving
 * between pages and closing the panel. It is kept in memory only: nothing the visitor types is written to
 * storage, the URL, analytics or the console. A finished booking or enquiry lands in the admin's Appointments
 * page (source "chatbot") with every answer.
 */
export function ChatProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabled] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const [state, setState] = useState<ChatState>(initialChatState);
  // The newest state, readable inside event handlers before React has re-rendered.
  const latest = useRef<ChatState>(state);
  // Counts requests and restarts, so the answer to an abandoned request is dropped.
  const seq = useRef(0);
  const started = useRef(false);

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

  const commit = useCallback((action: ChatAction) => {
    const prev = latest.current;
    const next = chatReducer(prev, action);
    if (next !== prev) {
      latest.current = next;
      setState(next);
    }
    return { prev, next };
  }, []);

  /** Send the request the state holds as pending, and record the answer. */
  const flush = useCallback(async () => {
    const request = latest.current.pending;
    if (!request) return;
    const mine = ++seq.current;
    try {
      const turn = await postChat(API_URL, request);
      if (mine !== seq.current) return;
      commit({ type: "received", turn, contactPrompt: chatbot.messages.contact, heardQuestion: chatbot.offer.heard });
      if (request.contact) engagement.appointmentRequested({ via: "website", form: FORM });
    } catch (err) {
      if (mine !== seq.current) return;
      const fields = err instanceof ChatRequestError ? err.fields : null;
      if (request.contact) engagement.appointmentRequestFailed({ reason: fields ? "invalid" : "unavailable", form: FORM });
      commit({ type: "failed", fields });
    }
  }, [commit]);

  const send = useCallback(
    (input: Omit<ChatRequest, "state">, label?: string, choice?: string) => {
      const token = latest.current.token;
      const request: ChatRequest = { ...(token ? { state: token } : {}), ...input };
      const { prev, next } = commit({ type: "send", request, label, choice });
      if (next === prev) return;
      // The first answer of a conversation counts as starting the form, as the booking form does.
      if (label && !prev.messages.some((m) => m.from === "user")) engagement.appointmentFormStarted({ form: FORM });
      void flush();
    },
    [commit, flush],
  );

  // The first open fetches the menu's welcome; a page view alone never calls the API.
  const start = useCallback(() => {
    if (started.current) return;
    started.current = true;
    send({});
  }, [send]);

  const open = useCallback(() => {
    setOpen(true);
    announcePanelOpen("chat");
    start();
  }, [start]);

  const close = useCallback(() => {
    setOpen(false);
    document.querySelector<HTMLElement>("[data-chat-launcher]")?.focus({ preventScroll: true });
  }, []);

  // The booking popup opens in the same corner: make way for it.
  useEffect(() => onOtherPanelOpen("chat", () => setOpen(false)), []);

  const onChoose = useCallback(
    (option: ChatOption) => send({ input: { replyId: option.id } }, option.title, option.id === MENU_ID ? undefined : option.id),
    [send],
  );
  const onType = useCallback((text: string) => send({ input: { text } }, text), [send]);
  const onContact = useCallback((contact: ContactDetails, label: string) => send({ contact }, label), [send]);
  const onSettle = useCallback((id: number) => void commit({ type: "settle", id }), [commit]);
  const onRetry = useCallback(() => {
    const { prev, next } = commit({ type: "retry" });
    if (next !== prev) void flush();
  }, [commit, flush]);

  /**
   * "Pay at centre" on a booking's offer card: the API marks it so (and sends the usual "booking received"), then
   * the chat says so itself. False when the call failed, so the card keeps its buttons and shows why.
   */
  const onPayAtCentre = useCallback(async () => {
    const offer = latest.current.offer;
    if (!offer) return true;
    let result;
    try {
      ({ result } = await storeApi.consultation.linkClinic({ appointmentId: offer.appointmentId, token: offer.token }));
    } catch {
      return false;
    }
    // Restarted (or another booking offered) while the call was out: that card is gone, nothing to add.
    if (latest.current.offer?.appointmentId !== offer.appointmentId) return true;
    // Booked to pay at the centre: "How did you hear about us?" comes last (a booking paid already was asked on the page).
    commit({
      type: "offerChosen",
      text: payAtCentreReply(offer, result),
      ...(result === "paid" ? {} : { question: chatbot.offer.heard }),
    });
    return true;
  }, [commit]);

  // Optional, so the chat moves on at once; a failed save is not worth an error line.
  const onHeard = useCallback(
    (choice: string) => {
      const ref = latest.current.heardFor;
      if (!ref) return;
      commit({ type: "heardChosen", choice, text: consultationCopy.heard.thanks });
      storeApi.consultation.heard({ ...ref, heard: choice }).catch(() => {});
    },
    [commit],
  );

  const restart = useCallback(() => {
    seq.current += 1;
    commit({ type: "restart" });
    send({});
  }, [commit, send]);

  const value = useMemo(() => ({ enabled, isOpen, open, close }), [enabled, isOpen, open, close]);

  return (
    <ChatContext.Provider value={value}>
      {children}
      {enabled && (
        <ChatPanel
          state={state}
          isOpen={isOpen}
          onClose={close}
          onRestart={restart}
          onSettle={onSettle}
          onChoose={onChoose}
          onType={onType}
          onContact={onContact}
          onRetry={onRetry}
          onPayAtCentre={onPayAtCentre}
          onHeard={onHeard}
        />
      )}
    </ChatContext.Provider>
  );
}
