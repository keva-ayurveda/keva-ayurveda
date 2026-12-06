"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, ChevronDown, CirclePlay, MessageCircle, Phone, RotateCcw, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { chatBranches, chatbot, chatEnquiryOptions, type ChatAction as DoneAction } from "@/content/chatbot";
import { ctaHref, site, tel } from "@/content/site";
import {
  dateBounds,
  dateLabel,
  normalisePhone,
  validateDate,
  validateEmail,
  validateName,
  validatePhone,
  type AnswerStep,
  type ChatAction,
  type ChatState,
} from "@/lib/chatbot";
import { cn } from "@/lib/cn";

/*
 * The controls under the conversation for the step the visitor is on: option buttons, a dropdown,
 * the date picker, one text field, or the buttons that end the chat. Shown only once the bot's message has finished.
 * The first control carries `data-chat-focus`; the panel moves focus there.
 */

const { options, errors, fields } = chatbot;

// Every target is at least 44px high; the ring is the design system's focus colour at full strength.
// Built on the Button primitive's default variant: its "outline" variant carries `dark:` colours, which
// would show for visitors whose device is in dark mode, and this site is light only.
const focusRing = "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring";
const chip = cn(
  "h-auto min-h-11 cursor-pointer rounded-full border border-forest-900/30 bg-white px-4 py-2 text-sm font-medium whitespace-normal text-forest-900",
  "transition-colors duration-200 hover:border-forest-900/50 hover:bg-sage-100 hover:text-forest-950",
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
// The browser's own <select>, not a custom listbox: on phones it opens the system picker, which
// the bottom sheet cannot clip, and the keyboard and screen-reader behaviour comes for free.
const selectInput = cn(textInput, "cursor-pointer appearance-none truncate pr-11");
const fieldLabel = "mb-1.5 block text-sm font-medium text-forest-900";

interface StepProps {
  state: ChatState;
  onAct: (action: ChatAction) => void;
  onClose: () => void;
  onRestart: () => void;
}

export function ChatStepControls({ state, onAct, onClose, onRestart }: StepProps) {
  const answer = (step: AnswerStep, value: string, label: string) => onAct({ type: "answer", step, value, label });
  const serverError = (step: AnswerStep) => (state.fieldErrors[step] ? chatbot.refused[step] : undefined);

  switch (state.step) {
    case "enquiry":
      return (
        <OptionGroup label={options.enquiryGroup} error={serverError("enquiry")}>
          {chatEnquiryOptions.map((option, i) => (
            <Button
              key={option.value}
              data-chat-focus={i === 0 ? "" : undefined}
              onClick={() => answer("enquiry", option.value, option.label)}
              className={chip}
            >
              {option.label}
            </Button>
          ))}
        </OptionGroup>
      );

    case "branch":
      return (
        <BranchStep
          defaultValue={state.answers.branch}
          error={serverError("branch")}
          onPick={(branch) => answer("branch", branch, branch)}
        />
      );

    case "date":
      return (
        <DateStep
          defaultValue={state.answers.date}
          error={serverError("date")}
          onPick={(date, label) => answer("date", date, label)}
        />
      );

    case "name":
      return (
        <TextStep
          key="name"
          field={fields.name}
          autoComplete="name"
          autoCapitalize="words"
          defaultValue={state.answers.name}
          serverError={serverError("name")}
          check={(raw) => {
            const code = validateName(raw);
            return code ? { error: errors.name[code] } : { value: raw.trim(), label: raw.trim() };
          }}
          onDone={(value, label) => answer("name", value, label)}
        />
      );

    case "phone":
      return (
        <TextStep
          key="phone"
          field={fields.phone}
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          note={chatbot.consent}
          defaultValue={state.answers.phone}
          serverError={serverError("phone")}
          check={(raw) => {
            const code = validatePhone(raw);
            const digits = normalisePhone(raw);
            if (code || !digits) return { error: errors.phone[code ?? "invalid"] };
            return { value: digits, label: `${digits.slice(0, 5)} ${digits.slice(5)}` };
          }}
          onDone={(value, label) => answer("phone", value, label)}
        />
      );

    case "email":
      return (
        <TextStep
          key="email"
          field={fields.email}
          type="email"
          inputMode="email"
          autoComplete="email"
          defaultValue={state.answers.email}
          serverError={serverError("email")}
          check={(raw) => {
            const code = validateEmail(raw);
            return code ? { error: errors.email[code] } : { value: raw.trim(), label: raw.trim() };
          }}
          onDone={(value, label) => answer("email", value, label)}
          skip={{ label: options.skipEmail, onSkip: () => answer("email", "", options.skippedEmail) }}
        />
      );

    case "shop":
      return (
        <OptionGroup label={options.actionsGroup}>
          <Button data-chat-focus="" onClick={onRestart} className={cn(chip, "gap-2")}>
            <RotateCcw aria-hidden className="size-4" />
            {options.startAgain}
          </Button>
        </OptionGroup>
      );

    case "done":
      return <DoneActions onClose={onClose} />;

    case "failed":
      return (
        <OptionGroup label={options.actionsGroup}>
          <Button data-chat-focus="" onClick={() => onAct({ type: "retry" })} className={cn(primary, "gap-2")}>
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

    case "submitting":
      return null;
  }
}

function OptionGroup({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="mt-3">
      {error && (
        <p role="alert" className={cn(errorText, "mb-2")}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** A <select> with the design system's field look and a chevron. */
function SelectField({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select {...props} className={cn(selectInput, className)}>
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-4 top-1/2 size-5 -translate-y-1/2 text-forest-900" />
    </div>
  );
}

/** The centre, from a dropdown; Confirm stays off until one is chosen. */
function BranchStep({ defaultValue, error, onPick }: { defaultValue?: string; error?: string; onPick: (branch: string) => void }) {
  const [value, setValue] = useState(defaultValue && chatBranches.includes(defaultValue) ? defaultValue : "");
  const id = useId();

  return (
    <form
      noValidate
      className="mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (value) onPick(value);
      }}
    >
      <label htmlFor={`${id}-branch`} className={fieldLabel}>
        {fields.branch.label}
      </label>
      <SelectField
        id={`${id}-branch`}
        data-chat-focus=""
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      >
        <option value="" disabled>
          {fields.branch.placeholder}
        </option>
        {chatBranches.map((branch) => (
          <option key={branch} value={branch}>
            {branch}
          </option>
        ))}
      </SelectField>
      {error && (
        <p id={`${id}-error`} role="alert" className={cn(errorText, "mt-2")}>
          {error}
        </p>
      )}
      <Button type="submit" disabled={!value} className={cn(primary, "mt-3")}>
        {options.confirm}
      </Button>
    </form>
  );
}

/** The day, from the browser's own date picker: 7 to 60 days ahead, confirmed with a button. */
function DateStep({
  defaultValue,
  error: serverError,
  onPick,
}: {
  defaultValue?: string;
  /** What the API said about the date the last time it was sent. */
  error?: string;
  onPick: (date: string, label: string) => void;
}) {
  // Asked for once per showing of the step, so the limits do not move while the visitor chooses.
  const [bounds] = useState(() => dateBounds(new Date()));
  const [value, setValue] = useState(defaultValue ?? "");
  const [error, setError] = useState<string | null>(serverError ?? null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  return (
    <form
      noValidate
      className="mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        const code = validateDate(value, new Date());
        if (code) {
          setError(errors.date[code]);
          input.current?.focus({ preventScroll: true });
          return;
        }
        onPick(value, dateLabel(value));
      }}
    >
      <label htmlFor={`${id}-date`} className={fieldLabel}>
        {fields.date.label}
      </label>
      <input
        ref={input}
        id={`${id}-date`}
        type="date"
        data-chat-focus=""
        min={bounds.min}
        max={bounds.max}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setError(null);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(textInput, "cursor-pointer")}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className={cn(errorText, "mt-2")}>
          {error}
        </p>
      )}
      <Button type="submit" className={cn(primary, "mt-3")}>
        {options.confirm}
      </Button>
    </form>
  );
}

type Checked = { error: string } | { value: string; label: string };

/** One typed answer: a labelled field, a send button, and the reason right under it when it is refused. */
function TextStep({
  field,
  note,
  defaultValue,
  serverError,
  check,
  onDone,
  skip,
  ...inputProps
}: {
  field: { label: string; placeholder: string };
  /** Small print above the field (the consent line on the mobile step). */
  note?: string;
  defaultValue?: string;
  /** What the API said about this answer the last time it was sent. */
  serverError?: string;
  check: (raw: string) => Checked;
  onDone: (value: string, label: string) => void;
  skip?: { label: string; onSkip: () => void };
} & Pick<React.ComponentProps<"input">, "type" | "inputMode" | "autoComplete" | "autoCapitalize">) {
  const [value, setValue] = useState(defaultValue ?? "");
  const [error, setError] = useState<string | null>(serverError ?? null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  return (
    <form
      noValidate
      className="mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        const result = check(value);
        if ("error" in result) {
          setError(result.error);
          input.current?.focus({ preventScroll: true });
          return;
        }
        onDone(result.value, result.label);
      }}
    >
      {note && (
        <p id={`${id}-note`} className="mb-2.5 text-xs leading-relaxed text-ink-soft">
          {note}
        </p>
      )}
      <label htmlFor={`${id}-input`} className="mb-1.5 block text-sm font-medium text-forest-900">
        {field.label}
      </label>
      <div className="flex items-center gap-2">
        <input
          {...inputProps}
          ref={input}
          id={`${id}-input`}
          data-chat-focus=""
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          placeholder={field.placeholder}
          enterKeyHint="send"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={[error && `${id}-error`, note && `${id}-note`].filter(Boolean).join(" ") || undefined}
          className={textInput}
        />
        <Button type="submit" aria-label={options.send} className={cn(primary, "size-12 shrink-0 px-0")}>
          <ArrowUp aria-hidden className="size-5" />
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className={cn(errorText, "mt-2")}>
          {error}
        </p>
      )}
      {skip && (
        <Button type="button" onClick={skip.onSkip} className={cn(chip, "mt-3")}>
          {skip.label}
        </Button>
      )}
    </form>
  );
}

const ACTION_ICON: Record<DoneAction["id"], LucideIcon> = {
  call: Phone,
  stories: CirclePlay,
  insurance: ShieldCheck,
  community: Users,
};

/** Buttons under the thank-you message. A button whose address is empty is left out. */
function DoneActions({ onClose }: { onClose: () => void }) {
  const href: Record<DoneAction["id"], string> = {
    call: tel(site.phone.consult),
    stories: site.youtubeVideos,
    insurance: chatbot.insuranceHref,
    community: chatbot.communityUrl,
  };
  const actions = chatbot.doneActions.filter((action) => href[action.id]);

  return (
    <div role="group" aria-label={options.actionsGroup} className="mt-3 grid grid-cols-2 gap-2">
      {actions.map((action, i) => {
        const Icon = ACTION_ICON[action.id];
        const focus = i === 0 ? { "data-chat-focus": "" } : {};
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
            <Link key={action.id} href={to} onClick={onClose} className={className} {...focus}>
              {body}
            </Link>
          );
        return (
          <a
            key={action.id}
            href={to}
            className={className}
            {...focus}
            {...(to.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {body}
            {to.startsWith("http") && <span className="sr-only"> {options.newTab}</span>}
          </a>
        );
      })}
    </div>
  );
}
