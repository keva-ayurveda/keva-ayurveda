"use client";

import { useState } from "react";

/** A review longer than this is cut to six lines with a "Read more". */
const LONG = 320;

/** A review's words, line breaks kept. A long one shows six lines until the visitor asks for the rest. */
export function ReviewText({ text, more, less }: { text: string; more: string; less: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG;
  return (
    <>
      <blockquote className={`mt-4 whitespace-pre-line text-base leading-relaxed text-ink-soft ${long && !open ? "line-clamp-6" : ""}`}>
        {text}
      </blockquote>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="mt-1 inline-flex min-h-11 cursor-pointer items-center self-start text-sm font-semibold text-gold-700 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
        >
          {open ? less : more}
        </button>
      )}
    </>
  );
}
