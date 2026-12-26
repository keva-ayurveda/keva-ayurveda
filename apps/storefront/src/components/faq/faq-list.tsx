import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import type { Faq } from "@/types";
import { cn } from "@/lib/cn";

/**
 * Shutter animation for the answers: ::details-content grows from 0 height (interpolate-size).
 * Kept inline because the site's CSS build strips this newer syntax. Older browsers simply open instantly.
 */
const SHUTTER_CSS = `
:root { interpolate-size: allow-keywords; }
.faq-item::details-content {
  block-size: 0;
  overflow: clip;
  transition-property: block-size, content-visibility;
  transition-duration: 0.6s;
  transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
  transition-behavior: allow-discrete;
}
.faq-item[open]::details-content { block-size: auto; }
@media (prefers-reduced-motion: reduce) {
  .faq-item::details-content { transition-duration: 0.01ms; }
}
`;

/** Turns any http(s) URL in an answer into a link (opens in a new tab). */
function linkify(text: string) {
  return text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className="cursor-pointer break-all text-gold-700 underline underline-offset-4 hover:text-forest-900"
      >
        {part}
      </a>
    ) : (
      part
    ),
  );
}

/** The shutter CSS, once per list of `FaqItem`s. */
export function FaqShutterStyle() {
  return <style>{SHUTTER_CSS}</style>;
}

/**
 * One question card. Items sharing a `name` close each other (native <details>).
 * `question` may carry its own heading tag; `number` is the running number used on the FAQ page.
 */
export function FaqItem({ name, question, number, children }: { name: string; question: ReactNode; number?: number; children: ReactNode }) {
  return (
    <details
      name={name}
      className="faq-item group rounded-2xl border border-forest-900/12 bg-white/85 px-5 backdrop-blur-sm transition-[border-color,box-shadow] duration-300 open:border-forest-900/30 open:shadow-soft sm:px-6"
    >
      <summary className="flex min-h-14 cursor-pointer select-none list-none items-center gap-4 py-4 font-display text-base font-medium leading-snug text-forest-900 sm:text-lg [&::-webkit-details-marker]:hidden">
        {number !== undefined && <span aria-hidden className="w-7 shrink-0 text-sm font-semibold tabular-nums text-gold-700">{String(number).padStart(2, "0")}</span>}
        <span className="flex-1">{question}</span>
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sage-100 text-forest-900 transition-colors duration-300 group-open:bg-forest-900 group-open:text-ivory">
          <Plus aria-hidden className="size-4 transition-transform duration-300 group-open:rotate-45" />
        </span>
      </summary>
      {children}
    </details>
  );
}

/**
 * Questions in one column, one answer open at a time (native <details> sharing a `name`).
 * `numbered` adds the running number used on the FAQ page.
 */
export function FaqList({ faqs, name = "faq", numbered = false, className }: { faqs: Faq[]; name?: string; numbered?: boolean; className?: string }) {
  return (
    <div className={cn("space-y-3", className)}>
      <FaqShutterStyle />
      {faqs.map((f, i) => (
        <FaqItem key={f.q} name={name} question={f.q} number={numbered ? i + 1 : undefined}>
          <div className={cn("space-y-3 pb-5 text-[0.9375rem] leading-relaxed text-ink-soft", numbered && "sm:pl-11")}>
            {f.a.map((block, bi) =>
              Array.isArray(block) ? (
                <ul key={bi} className="list-disc space-y-1.5 pl-5 marker:text-gold-500">
                  {block.map((li) => (
                    <li key={li}>{li}</li>
                  ))}
                </ul>
              ) : (
                <p key={bi}>{linkify(block)}</p>
              ),
            )}
          </div>
        </FaqItem>
      ))}
    </div>
  );
}
