import Link from "next/link";
import { challengePage as copy } from "@/content/yoga-challenge";
import { site } from "@/content/site";

/** One safety line: the challenge's poses are the same for everyone. The link goes to the catalogue's women's health group; no claim. */
export function PregnancyNote() {
  return (
    <p className="mt-3 text-[15px] text-forest-900">
      {copy.pregnancy}{" "}
      <Link
        href={`${site.yogaPath}/courses#${copy.pregnancyLinkHash}`}
        className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
      >
        {copy.pregnancyLink}
      </Link>
    </p>
  );
}
