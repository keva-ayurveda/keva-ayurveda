"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUp,
  BadgePercent,
  ChevronRight,
  CirclePlay,
  MessageCircle,
  Phone,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ChatOffer } from "@store/storefront-kit";
import { formatInr } from "@/components/store/cart/money";
import { Button, buttonVariants } from "@/components/ui/button";
import { chatbot, type ChatDoneAction } from "@/content/chatbot";
import { consultationCopy } from "@/content/consultation";
import { ctaHref, site, tel } from "@/content/site";
import {
  MENU_ID,
  normalisePhone,
  offerView,
  payLinkHref,
  shortDate,
  validateEmail,
  validateName,
  validatePhone,
  type ChatOption,
  type ChatState,
  type ContactDetails,
} from "@/lib/chatbot";
import { cn } from "@/lib/cn";

/*
 * The controls under the conversation for what the menu is waiting for: its options, a typed answer, the
 * visitor's details before a booking is saved, the choice of how to pay for a consultation just booked, or the
 * buttons that end the chat. Shown only once the bot's messages have finished. The first control carries
 * `data-chat-focus`; the panel moves focus there.
 */

const { options: labels, errors, fields } = chatbot;

// Every target is at least 44px high; the ring is the design system's focus colour at full strength.
// Built on the Button primitive's default variant: its "outline" variant carries `dark:` colours, which
// would show for visitors whose device is in dark mode, and this site is light only.
const focusRing = "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring";
const chip = cn(
  "h-auto min-h-11 cursor-pointer rounded-full border border-forest-900/30 bg-white px-4 py-2 text-sm font-medium whitespace-normal text-forest-900",
  "transition-colors duration-200 hover:border-forest-900/50 hover:bg-sage-100 hover:text-forest-950",
  focusRing,
);
const row = cn(
  "flex h-auto min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-none border-0 bg-white px-4 py-2.5 text-left text-sm font-medium whitespace-normal text-forest-900",
  "transition-colors duration-200 hover:bg-sage-100 hover:text-forest-950 focus-visible:relative focus-visible:z-10",
  focusRing,
);
const primary = cn(
  "h-auto min-h-11 cursor-pointer rounded-full bg-sage px-5 py-2 text-sm font-semibold text-forest-950 transition-colors duration-200 hover:bg-mint",
  focusRing,
);
const actionLink = (className: string) => cn(buttonVariants(), className, "gap-2");
const errorText = "text-sm leading-snug text-destructive";
// 16px text, so phones do not zoom the page when the field takes focus.
const textInput = cn(
  "h-12 w-full min-w-0 rounded-full border border-forest-900/50 bg-white px-4 text-base text-forest-950 outline-none placeholder:text-ink-soft/80",
  "transition-colors duration-200 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring aria-invalid:border-destructive",
);
const fieldLabel = "mb-1.5 block text-sm font-medium text-forest-900";

/** Up to this many short options sit side by side as chips; anything else is a list of rows, like WhatsApp's. */
const CHIP_MAX = 3;
const CHIP_TITLE_MAX = 22;

interface StepProps {
  state: ChatState;
  onChoose: (option: ChatOption) => void;
  onType: (text: string) => void;
  onContact: (contact: ContactDetails, label: string) => void;
  onRetry: () => void;
  /** "Pay at centre" on the offer card; false when it did not go through. */
  onPayAtCentre: () => Promise<boolean>;
  /** An answer to "How did you hear about us?", asked after Pay at centre. */
  onHeard: (choice: string) => void;
  onClose: () => void;
}

export function ChatStepControls({ state, onChoose, onType, onContact, onRetry, onPayAtCentre, onHeard, onClose }: StepProps) {
  const menuButton = (focus: boolean) => (
    <Button
      data-chat-focus={focus ? "" : undefined}
      onClick={() => onChoose({ id: MENU_ID, title: labels.backToMenu })}
      className={cn(chip, "gap-2")}
    >
      <RotateCcw aria-hidden className="size-4" />
      {labels.backToMenu}
    </Button>
  );
  const backToMenu = menuButton(true);

  if (state.status === "failed") {
    return (
      <OptionGroup label={labels.actionsGroup}>
        <Button data-chat-focus="" onClick={onRetry} className={cn(primary, "gap-2")}>
          <RotateCcw aria-hidden className="size-4" />
          {chatbot.failedActions.retry}
        </Button>
        <a href={tel(site.phone.consult)} className={actionLink(chip)}>
          <Phone aria-hidden className="size-4" />
          {chatbot.failedActions.call}
        </a>
        {/* data-chat: the booking popup takes over every other link to this address */}
        <a href={ctaHref} data-chat target="_blank" rel="noopener noreferrer" className={actionLink(chip)}>
          <MessageCircle aria-hidden className="size-4" />
          {chatbot.failedActions.whatsapp}
        </a>
      </OptionGroup>
    );
  }

  const reply = state.reply;
  if (state.status !== "ready" || !reply) return null;

  switch (reply.kind) {
    case "options": {
      const shortcut = chatbot.shortcuts.find((s) => s.afterChoice === state.lastChoice);
      return (
        <>
          <Options options={reply.options} onChoose={onChoose} />
          {shortcut && (
            <Link href={shortcut.href} onClick={onClose} className={actionLink(cn(chip, "mt-2"))}>
              <ShoppingBag aria-hidden className="size-4" />
              {shortcut.label}
            </Link>
          )}
        </>
      );
    }

    case "text":
      return <TypedAnswer maxLength={reply.maxLength} onSend={onType} />;

    case "contact":
      return <ContactForm refused={state.refused} onSend={onContact} />;

    case "none":
      // A consultation just booked, with online payment on: how to pay comes before anything else.
      if (state.offer)
        return (
          <>
            <PayOffer key={state.offer.appointmentId} offer={state.offer} onPayAtCentre={onPayAtCentre} />
            <div className="mt-2 flex">{menuButton(false)}</div>
          </>
        );
      // After Pay at centre: one optional last question; the usual end buttons stay below it.
      if (state.heardFor)
        return (
          <>
            <OptionGroup label={chatbot.offer.heardGroup}>
              {consultationCopy.heard.options.map((title, i) => (
                <Button
                  key={title}
                  data-chat-focus={i === 0 ? "" : undefined}
                  onClick={() => onHeard(title)}
                  className={chip}
                >
                  {title}
                </Button>
              ))}
            </OptionGroup>
            <DoneActions onClose={onClose} />
            <div className="mt-2 flex">{menuButton(false)}</div>
          </>
        );
      return state.saved ? (
        <>
          <DoneActions onClose={onClose} />
          <div className="mt-2 flex">{backToMenu}</div>
        </>
      ) : (
        <OptionGroup label={labels.actionsGroup}>{backToMenu}</OptionGroup>
      );
  }
}

function OptionGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="mt-3 flex flex-wrap gap-2">
      {children}
    </div>
  );
}

/** WhatsApp shortens long titles and keeps the full wording as the description; skip it when it says the same. */
const sameWords = (a: string, b: string) => a.replace(/\s+/g, "").toLowerCase() === b.replace(/\s+/g, "").toLowerCase();

/** The menu's options: chips when there are a few short ones, otherwise a list of rows with descriptions. */
function Options({ options, onChoose }: { options: ChatOption[]; onChoose: (option: ChatOption) => void }) {
  const asChips =
    options.length <= CHIP_MAX && options.every((o) => !o.description && o.title.length <= CHIP_TITLE_MAX);

  if (asChips) {
    return (
      <OptionGroup label={labels.group}>
        {options.map((option, i) => (
          <Button
            key={option.id}
            data-chat-focus={i === 0 ? "" : undefined}
            onClick={() => onChoose(option)}
            className={chip}
          >
            {option.title}
          </Button>
        ))}
      </OptionGroup>
    );
  }

  return (
    <div
      role="group"
      aria-label={labels.group}
      className="mt-3 overflow-hidden rounded-2xl border border-forest-900/15 bg-white shadow-[0_1px_2px_rgb(13_31_23/0.05)]"
    >
      <ul className="divide-y divide-forest-900/10">
        {options.map((option, i) => (
          <li key={option.id}>
            <Button data-chat-focus={i === 0 ? "" : undefined} onClick={() => onChoose(option)} className={row}>
              <span className="min-w-0">
                <span className="block">{option.title}</span>
                {option.description && !sameWords(option.description, option.title) && (
                  <span className="mt-0.5 block text-xs font-normal leading-snug text-ink-soft">{option.description}</span>
                )}
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-forest-900/45" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A typed answer (a question, an insurer's name, a policy number). */
function TypedAnswer({ maxLength, onSend }: { maxLength: number; onSend: (text: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  return (
    <form
      noValidate
      className="mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        const text = value.trim();
        if (!text) {
          setError(errors.typed);
          input.current?.focus({ preventScroll: true });
          return;
        }
        onSend(text);
      }}
    >
      <label htmlFor={`${id}-input`} className="sr-only">
        {chatbot.typed.label}
      </label>
      <div className="flex items-center gap-2">
        <input
          ref={input}
          id={`${id}-input`}
          data-chat-focus=""
          value={value}
          maxLength={maxLength}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          placeholder={chatbot.typed.placeholder}
          enterKeyHint="send"
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={textInput}
        />
        <Button type="submit" aria-label={labels.send} className={cn(primary, "size-12 shrink-0 px-0")}>
          <ArrowUp aria-hidden className="size-5" />
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className={cn(errorText, "mt-2")}>
          {error}
        </p>
      )}
    </form>
  );
}

type FieldName = "name" | "phone" | "email";

/** Name, mobile and an optional email, asked once per chat before the first booking or enquiry is saved. */
function ContactForm({
  refused,
  onSend,
}: {
  refused: string[];
  onSend: (contact: ContactDetails, label: string) => void;
}) {
  const [values, setValues] = useState<Record<FieldName, string>>({ name: "", phone: "", email: "" });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>(() =>
    Object.fromEntries(refused.filter((f) => f in chatbot.refused).map((f) => [f, chatbot.refused[f]])),
  );
  const refs = { name: useRef<HTMLInputElement>(null), phone: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null) };
  const id = useId();

  const set = (field: FieldName) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [field]: event.target.value }));
    setFieldErrors((e) => ({ ...e, [field]: undefined }));
  };

  const field = (name: FieldName, props: React.ComponentProps<"input">) => {
    const error = fieldErrors[name];
    return (
      <div>
        <label htmlFor={`${id}-${name}`} className={fieldLabel}>
          {fields[name].label}
        </label>
        <input
          {...props}
          ref={refs[name]}
          id={`${id}-${name}`}
          value={values[name]}
          onChange={set(name)}
          placeholder={fields[name].placeholder}
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={[error && `${id}-${name}-error`, name === "phone" && `${id}-consent`].filter(Boolean).join(" ") || undefined}
          className={textInput}
        />
        {error && (
          <p id={`${id}-${name}-error`} role="alert" className={cn(errorText, "mt-1.5")}>
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <form
      noValidate
      className="mt-3 flex flex-col gap-3 rounded-2xl border border-forest-900/15 bg-white/70 p-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        const nameCode = validateName(values.name);
        const phoneCode = validatePhone(values.phone);
        const emailCode = validateEmail(values.email);
        const next: Partial<Record<FieldName, string>> = {
          ...(nameCode ? { name: errors.name[nameCode] } : {}),
          ...(phoneCode ? { phone: errors.phone[phoneCode] } : {}),
          ...(emailCode ? { email: errors.email[emailCode] } : {}),
        };
        setFieldErrors(next);
        const first = (["name", "phone", "email"] as const).find((f) => next[f]);
        if (first) {
          refs[first].current?.focus({ preventScroll: true });
          return;
        }
        const digits = normalisePhone(values.phone)!;
        const name = values.name.trim();
        const email = values.email.trim();
        onSend({ name, phone: digits, ...(email ? { email } : {}) }, `${name} · ${digits.slice(0, 5)} ${digits.slice(5)}`);
      }}
    >
      {field("name", { autoComplete: "name", autoCapitalize: "words", "data-chat-focus": "" } as React.ComponentProps<"input">)}
      {field("phone", { type: "tel", inputMode: "numeric", autoComplete: "tel" })}
      {field("email", { type: "email", inputMode: "email", autoComplete: "email" })}
      <p id={`${id}-consent`} className="text-xs leading-relaxed text-ink-soft">
        {chatbot.consent}
      </p>
      <Button type="submit" className={cn(primary, "self-start")}>
        {fields.submit}
      </Button>
    </form>
  );
}

/**
 * A full page load, so the booking page starts fresh and reads the link. On that page already, changing only the
 * part after `#` would not reload it, so it is swapped in place and the page reloaded.
 */
function openPayLink(href: string) {
  const path = href.slice(0, href.indexOf("#"));
  if (window.location.pathname !== path) return window.location.assign(href);
  window.history.replaceState(window.history.state, "", href);
  window.location.reload();
}

/**
 * The end of a consultation booking when online payment is on, in place of the usual end buttons: what was booked,
 * the saving when the online fee is lower, "Pay now" (the booking page, filled in, with the payment window opening)
 * and "Pay at centre" (booked as it is). Buttons stay focusable while busy (`aria-disabled`), so focus is not lost.
 */
function PayOffer({ offer, onPayAtCentre }: { offer: ChatOffer; onPayAtCentre: () => Promise<boolean> }) {
  const [busy, setBusy] = useState<"pay" | "centre" | null>(null);
  const [failed, setFailed] = useState(false);
  const id = useId();
  const view = offerView(offer);
  const c = chatbot.offer;

  // Back from the booking page restores this page as it was left: "Opening payment…" must not stay.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(null);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const payNow = () => {
    if (busy) return;
    setBusy("pay");
    setFailed(false);
    openPayLink(payLinkHref(offer));
  };
  const payAtCentre = async () => {
    if (busy) return;
    setBusy("centre");
    setFailed(false);
    if (await onPayAtCentre()) return; // the card goes away with the offer
    setFailed(true);
    setBusy(null);
  };
  const waiting = busy !== null || undefined;

  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      className="mt-3 rounded-2xl border border-forest-900/15 bg-white/70 p-3.5"
    >
      <p id={`${id}-title`} className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-700">
        {c.title}
      </p>
      <p className="mt-1.5 text-sm font-medium text-forest-950">
        {[offer.concern, offer.location].filter(Boolean).join(" · ")}
      </p>
      <p className="text-sm text-ink-soft">{shortDate(offer.preferredDate)}</p>
      {view.saving > 0 && (
        <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-forest-900 px-3 py-1 text-xs font-semibold text-sage-100">
          <BadgePercent aria-hidden className="size-3.5 shrink-0" />
          {c.save(formatInr(view.saving))}
        </p>
      )}
      <div role="group" aria-label={c.groupLabel} className="mt-3 flex flex-col gap-2">
        <Button
          data-chat-focus=""
          aria-disabled={waiting}
          onClick={payNow}
          className={cn(primary, "w-full gap-2 aria-disabled:cursor-wait aria-disabled:opacity-80")}
        >
          {busy === "pay" ? (
            c.opening
          ) : (
            <>
              <span>
                {c.payNow} {formatInr(view.online)}
              </span>
              {view.saving > 0 && (
                <span className="font-normal text-forest-950/70">
                  <span className="sr-only">{c.insteadOf} </span>
                  <s>{formatInr(view.clinic)}</s>
                </span>
              )}
            </>
          )}
        </Button>
        <Button
          aria-disabled={waiting}
          onClick={payAtCentre}
          className={cn(chip, "w-full aria-disabled:cursor-wait aria-disabled:opacity-80")}
        >
          {busy === "centre" ? c.sending : `${c.payAtCentre} ${formatInr(view.clinic)}`}
        </Button>
      </div>
      {failed && (
        <p role="alert" className={cn(errorText, "mt-2")}>
          {c.failed}
        </p>
      )}
    </div>
  );
}

const ACTION_ICON: Record<ChatDoneAction["id"], LucideIcon> = {
  call: Phone,
  stories: CirclePlay,
  insurance: ShieldCheck,
  community: Users,
};

/** Buttons under the thank-you message. A button whose address is empty is left out. */
function DoneActions({ onClose }: { onClose: () => void }) {
  const href: Record<ChatDoneAction["id"], string> = {
    call: tel(site.phone.consult),
    stories: site.youtubeVideos,
    insurance: chatbot.insuranceHref,
    community: chatbot.communityUrl,
  };
  const actions = chatbot.doneActions.filter((action) => href[action.id]);

  return (
    <div role="group" aria-label={labels.actionsGroup} className="mt-3 grid grid-cols-2 gap-2">
      {actions.map((action) => {
        const Icon = ACTION_ICON[action.id];
        const className = actionLink(cn(chip, "justify-start rounded-2xl"));
        const body = (
          <>
            <Icon aria-hidden className="size-4 shrink-0" />
            {action.label}
          </>
        );
        const to = href[action.id];
        if (to.startsWith("/"))
          return (
            <Link key={action.id} href={to} onClick={onClose} className={className}>
              {body}
            </Link>
          );
        return (
          <a
            key={action.id}
            href={to}
            className={className}
            {...(to.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {body}
            {to.startsWith("http") && <span className="sr-only"> {labels.newTab}</span>}
          </a>
        );
      })}
    </div>
  );
}
