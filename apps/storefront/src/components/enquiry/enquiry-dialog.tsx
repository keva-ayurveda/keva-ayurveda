"use client";

import { useEffect, useRef, useState } from "react";
import { CircleCheck } from "lucide-react";
import {
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { enquiryCopy as copy } from "@/content/enquiry";
import type { EnquiryTag } from "@/lib/enquiry-popup";
import { EnquiryForm } from "./enquiry-form";

/** The popup's name in the analytics events. */
const FORM = "enquiry_popup";
/** How long the thank-you stays before the popup closes itself. */
const DONE_CLOSE_MS = 2500;

/**
 * The enquiry popup's contents: the heading, the short enquiry form (enquiry-form.tsx) and, once it is sent, a
 * thank-you that closes the popup by itself.
 */
export function EnquiryDialog({
  message,
  tag,
  clinic,
  onDone,
}: {
  message: string;
  /** The clinic chosen to begin with, when a branch page opened the popup. */
  clinic?: string;
  /** Hidden label sent with the enquiry (swarnabindu dates enquiry; see SWARNABINDU.md). */
  tag?: EnquiryTag;
  onDone: () => void;
}) {
  const [done, setDone] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(onDone, DONE_CLOSE_MS);
    return () => clearTimeout(t);
  }, [done, onDone]);

  return (
    <DialogContent
      // Focus the heading, not the first field: an unasked-for popup must not throw the phone keyboard up.
      initialFocus={title}
      closeClassName="top-3 right-3 sm:top-4 sm:right-4 [&_svg:not([class*='size-'])]:size-6"
      className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-2xl bg-ivory p-6 text-forest-950 sm:max-w-2xl sm:p-8"
    >
      {done ? (
        <div
          role="status"
          className="flex flex-col items-center py-6 text-center"
        >
          <CircleCheck aria-hidden className="size-14 text-forest-700" />
          <DialogTitle
            ref={title}
            tabIndex={-1}
            className="mt-4 font-display text-2xl font-semibold outline-none"
          >
            {copy.done.title}
          </DialogTitle>
          <DialogDescription className="mt-2 text-base text-ink-soft">
            {copy.done.text}
          </DialogDescription>
        </div>
      ) : (
        <>
          <DialogTitle
            ref={title}
            tabIndex={-1}
            className="pr-10 font-display text-2xl font-semibold leading-tight outline-none sm:text-3xl"
          >
            {copy.title}
          </DialogTitle>
          <DialogDescription className="mt-2 text-base text-ink-soft">
            {copy.intro}
          </DialogDescription>
          <EnquiryForm message={message} tag={tag} clinic={clinic} formName={FORM} onSent={() => setDone(true)} />
        </>
      )}
    </DialogContent>
  );
}
