"use client";

import { useEffect, useRef, useState } from "react";
import { engagement } from "@store/analytics";
import { useAuth } from "@store/storefront-kit/react";
import { useChat } from "@/components/chat/chat-provider";
import { Dialog } from "@/components/ui/dialog";
import {
  ENQUIRY_OPEN_EVENT,
  ENQUIRY_RETRY_MS,
  ENQUIRY_SEEN_KEY,
  ENQUIRY_START_KEY,
  type EnquiryTag,
  quietPath,
  remainingDelay,
} from "@/lib/enquiry-popup";
import { BOOKINGS_ENABLED } from "@/lib/store";
import { EnquiryDialog } from "./enquiry-dialog";

/** The popup's name in the analytics events. */
const FORM = "enquiry_popup";

/** The visitor is in the middle of something the popup must not interrupt: typing, or another dialog or sheet. */
function busy(): boolean {
  if (document.hidden) return true;
  if (document.activeElement?.matches("input, textarea, select, [contenteditable='true']")) return true;
  return !!document.querySelector("[data-slot='dialog-content'], [data-slot='sheet-content']");
}

/**
 * The timed enquiry popup. It opens by itself once per browser session, ENQUIRY_DELAY_MS after the visitor's
 * first page, for visitors who are not signed in. It waits its turn (lib/enquiry-popup.ts) when the visitor is
 * typing, has the chat open, or is on a booking, payment, cart or account page. Inside is the short enquiry form
 * (enquiry-dialog.tsx), saved through POST /v1/appointments as an enquiry. A page button can also open it at once
 * (openEnquiry in lib/enquiry-popup.ts, used by EnquiryButton), with the message filled in.
 */
export function EnquiryPopup() {
  const { signedIn, ready } = useAuth();
  const { isOpen: chatOpen } = useChat();
  const [open, setOpen] = useState(false);
  /** What a button's enquiry is about; empty for the timed popup. */
  const [about, setAbout] = useState("");
  /** The hidden tag a button's enquiry carries (swarnabindu dates enquiry; see SWARNABINDU.md); none for the timed popup. */
  const [tag, setTag] = useState<EnquiryTag | undefined>();
  /** The clinic a button's enquiry starts on (a branch page's own branch); none for the timed popup. */
  const [clinic, setClinic] = useState("");

  // A button asked for the popup: open it now, and count it as this session's popup so the timer stays quiet.
  useEffect(() => {
    if (!BOOKINGS_ENABLED) return;
    const onAsk = (e: Event) => {
      const detail = (e as CustomEvent<{ message?: string; tag?: EnquiryTag; clinic?: string }>).detail;
      setAbout(detail?.message ?? "");
      setTag(detail?.tag);
      setClinic(detail?.clinic ?? "");
      setOpen(true);
      try {
        window.sessionStorage.setItem(ENQUIRY_SEEN_KEY, "1");
      } catch {
        // storage blocked: nothing to remember
      }
      engagement.appointmentFormOpened({ placement: "page_button", form: FORM });
    };
    window.addEventListener(ENQUIRY_OPEN_EVENT, onAsk);
    return () => window.removeEventListener(ENQUIRY_OPEN_EVENT, onAsk);
  }, []);

  // What the timer reads when it fires, kept current without restarting the wait. The page is read from
  // window.location at that moment, not with usePathname(): that hook in the root layout stops Next from
  // prerendering pages with a dynamic address (the build fails on them).
  const live = useRef({ signedIn, ready, chatOpen });
  useEffect(() => {
    live.current = { signedIn, ready, chatOpen };
  }, [signedIn, ready, chatOpen]);

  useEffect(() => {
    if (!BOOKINGS_ENABLED) return;
    let store: Storage;
    try {
      store = window.sessionStorage;
      if (store.getItem(ENQUIRY_SEEN_KEY)) return;
    } catch {
      return; // storage blocked: without it "once per session" can't be kept, so stay quiet
    }
    let start = Number(store.getItem(ENQUIRY_START_KEY));
    if (!start) {
      start = Date.now();
      store.setItem(ENQUIRY_START_KEY, String(start));
    }
    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      const now = live.current;
      if (store.getItem(ENQUIRY_SEEN_KEY)) return;
      if (now.ready && now.signedIn) {
        store.setItem(ENQUIRY_SEEN_KEY, "1"); // a signed-in customer is not a new visitor
        return;
      }
      if (!now.ready || quietPath(window.location.pathname) || now.chatOpen || busy()) {
        timer = setTimeout(attempt, ENQUIRY_RETRY_MS);
        return;
      }
      store.setItem(ENQUIRY_SEEN_KEY, "1");
      setAbout("");
      setTag(undefined);
      setClinic("");
      setOpen(true);
      engagement.appointmentFormOpened({ placement: "auto_popup", form: FORM });
    };
    timer = setTimeout(attempt, remainingDelay(start, Date.now()));
    return () => clearTimeout(timer);
  }, []);

  if (!BOOKINGS_ENABLED) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {open && <EnquiryDialog message={about} tag={tag} clinic={clinic} onDone={() => setOpen(false)} />}
    </Dialog>
  );
}
